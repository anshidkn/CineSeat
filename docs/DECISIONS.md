# CineSeat Decision Record

What the assignment required, what we deliberately chose, what we rejected, and why. Every fact cited here comes from the current code at the approved base; paths are relative to the repository root.

## 1. Requirements versus deliberate choices

The owner brief required: a local cinema booking app (Django REST Framework, React, PostgreSQL) with a theatre/show catalogue, a seat map with per-show availability, a five-minute hold, confirmation with name and phone, cancellation, phone-based lookup, a demo seed, and Docker Compose startup — with correct behaviour under concurrent booking attempts.

Everything else was a design decision. This table separates the two:

| Required by the brief | Chosen deliberately (not demanded) |
|---|---|
| Theatre + show catalogue | One fixed hall per theatre; seat layout immutable after creation |
| Per-show seat availability | Snapshot inventory model (`ShowSeat` per show) |
| Five-minute hold | Lazy expiry — no background job to release seats |
| Confirm with name and phone | Replayable confirm; conflict on different details |
| Cancel a booking | Phone proof for confirmed bookings; history rows retained |
| Phone lookup | Lookup returns confirmed + cancelled only; no names/phones in responses |
| Concurrency-safe booking | Ascending primary-key row locks; database clock; idempotency key |
| Demo seed + Compose | Two theatres with different layouts; three services; loopback-only ports |
| Local assignment scope | No authentication anywhere; open operator panel |

The sections below give the reasoning and the alternatives for each major choice.

## 2. Five-minute release without background jobs

**Decision.** Holds expire by computation, not by mutation. `effective_status()` (`backend/bookings/services.py` lines 39–42) treats a `held` booking past `expires_at` as `expired`, and the availability check in `create_hold()` (lines 81–87) treats a seat whose holder is expired/cancelled as free. No cron, no Celery, no sweeper.

**Alternatives and tradeoffs.**
- *A periodic sweeper* (`release_expired` style job flipping rows every N seconds) would make the database state visually self-consistent, but adds a second process to deploy, a second clock to reason about, and a window (up to N seconds) where the sweeper and a live request race anyway. It also fails silently if the job dies.
- *PostgreSQL TTL / scheduled cleanup inside the database* keeps state tidy but couples the schema to operational machinery for no correctness gain.
- The lazy design has one cost: rows with stale `current_booking` pointers linger until the seat is rebooked. For a local assignment with two demo theatres that is unmeasurable; in a real system a periodic vacuum of expired pointers would be a hygiene job, not a correctness one.

**Why it is safe.** Every decision point samples the database clock *after* acquiring locks (`create_hold` at services.py line 75; `confirm_booking` at line 124), so a hold that expires mid-wait is still seen as expired. The tests `test_expiry_is_sampled_after_waiting_for_seat_lock` and `test_confirm_rereads_expiry_after_waiting_for_seat_lock` (`backend/bookings/tests.py` lines 250–302) verify this against genuine lock waits.

## 3. Ordered row locks

**Decision.** Every write locks `ShowSeat` rows with `ShowSeat.objects...order_by("pk").select_for_update(of=("self",))` (`backend/bookings/services.py` lines 49–54), always in ascending primary-key order, before locking or re-reading the booking row.

**Alternatives and tradeoffs.**
- *No explicit order:* deadlock risk whenever two transactions lock overlapping seat sets in different orders. The overlapping reversed-ID race test (tests.py lines 179–184) exists precisely for this.
- *Optimistic locking* (version column, retry on conflict) would avoid lock waits but pushes retry logic to every caller, and seat booking is naturally short and contention-heavy — pessimistic row locks match the workload.
- *Lock the booking row first, then seats:* simpler-looking, but `of=("self",)` seat-only locking is what lets a new hold reclaim one expired seat without waiting on the old booking's *other* seat (tested at tests.py lines 199–223). It also means the lock window is as short as possible: sample clock, validate, write, commit — no external I/O under lock.

**Tradeoff accepted.** `order_by("pk")` is arbitrary but stable; a more human ordering (row, column) would work too, as long as it is one global order. We keep primary-key order because it is index-aligned and needs no extra data.

## 4. History versus a current pointer

**Decision.** Two tables split the roles (`backend/bookings/models.py`): `ShowSeat.current_booking` (line 30) is the single live pointer — who owns the seat now; `BookingSeat` (lines 36–41) is append-only history — which seats a booking ever owned. Cancelling flips status and clears only the pointers still owned (services.py line 158), never deleting history.

**Alternatives and tradeoffs.**
- *One mutable "seat owned by booking" relation:* simplest, but then cancellation either deletes rows (losing lookup history) or keeps them (needing a status flag to distinguish live from dead — effectively rebuilding the two-table split, badly).
- *Current pointer only, history derived from a status audit log:* possible, but `BookingSeat` doubles as the idempotency replay evidence (`_check_replay()` at services.py lines 57–60 compares the historical set), so it earns its place in the primary design.
- *History table plus a "released" flag on the pointer:* rejected; the nullable pointer plus effective-status computation already answers "is this seat free" without a flag to keep in sync.

**Consequence.** Old, cancelled, and expired bookings keep their seats in phone lookup forever (`api.lookup`, `backend/config/api.py` lines 170–176), and a stale cancellation can never clear a newer allocation's pointer — both proven at tests.py lines 107–124.

## 5. Three services

**Decision.** `docker-compose.yml` runs `db` (PostgreSQL 17 with a named volume), `backend` (Django), and `frontend` (Vite dev server proxying `/api/`), each with a real healthcheck and dependent start ordering (lines 1–57).

**Alternatives and tradeoffs.**
- *Single container running everything:* fewer moving parts, but one crash takes the whole stack, the database has no independent lifecycle (bookings would not survive rebuilds), and it teaches nothing about the production topology the assignment mirrors.
- *Two services (db + combined app):* loses the independent frontend healthcheck and the ability to rebuild the UI alone — the README's "try a small change" flow relies on rebuilding just the frontend container.
- *Production-style nginx + built React bundle:* closer to production but slower to iterate and more moving parts than a local assignment warrants. The Vite proxy keeps one origin for the browser (no CORS) while preserving the split.

**Tradeoff accepted.** The dev servers (`runserver`, Vite dev) are not production servers; this is stated in the README and is the right call for the local scope.

## 6. Local access and the open operator panel

**Decision.** No authentication or permission classes anywhere (`backend/config/settings.py` lines 44–48); the React operator panel at `/admin/` and `POST /api/operator/shows/` are open; phone lookup trusts the phone number as the credential. All published ports bind to `127.0.0.1` (`docker-compose.yml` lines 30 and 47).

**Alternatives and tradeoffs.**
- *Django admin with a superuser:* would add accounts, secrets, and a migration to manage, none of which the booking flow needs locally.
- *A shared operator token:* marginally safer, but the only realistic threat on loopback is the person who already controls the machine.
- *Binding to all interfaces for LAN demos:* rejected deliberately; the README's "Local assignment access" section says to keep the ports on loopback. Anyone who can reach the endpoints can schedule shows, and anyone who knows a phone number can look up and cancel that number's bookings.

**Consequence.** The system is a demo by design. Hardening (auth, rate limits, real identity proof) is a documented non-goal, not an oversight.

## 7. Fixed one-hall layouts

**Decision.** A `Theatre` is one fixed hall: `Seat` rows are created once (by the seed's `get_or_create` loop, `backend/theatres/management/commands/seed_demo.py` lines 24–29, or by hand) and never change; every `Show` snapshots the current layout into `ShowSeat` inventory at creation (`Show.create_with_inventory()`, `backend/theatres/models.py` lines 40–48). All deletes are `PROTECT` (theatres/models.py line 14; bookings/models.py lines 13, 28–29, 37–38).

**Alternatives and tradeoffs.**
- *Multiple screens per theatre with per-screen layouts:* more realistic for a cinema chain, but doubles the model graph (Screen, per-screen seats, per-show-per-screen inventory) for zero teaching value in the booking transactions, which are the actual hard part.
- *Editing a theatre's seats after shows exist:* would force a policy decision per existing show (re-snapshot? leave stale?). Making seats immutable via `PROTECT` and building inventory only at show creation sidesteps the whole class of bugs.

**Consequence.** Adding a "third theatre" means adding a seed row, not a schema change (see the walkthrough exercises).

## 8. The seat cap: why 1–8

**Decision.** One booking holds between one and eight distinct seats. Enforced in one place on the API (`backend/config/api.py` line 145: `not 1 <= len(ids) <= 8`, plus distinctness and positive-integer checks) and mirrored for the UI in `frontend/src/config.js` line 16 (`MAX_SEATS_PER_BOOKING = 8`), which `SeatMapPage` uses for its selection limit and badge.

**Origin and tradeoffs.** The assignment text did not demand eight — it demanded a booking flow with holds. The cap is a deliberate product rule, chosen because: it is large enough for a family, small enough that one transaction's row-lock set stays tiny; it bounds the blast radius of any single conflict (at most eight seats roll back); and it keeps the "distinct seats" check (no double-clicking the same seat into one hold) trivial to validate in one expression.

**Alternatives.**
- *No cap:* one request could lock thousands of rows and turn the seat map into a scalper's tool; the demo would also have no visible "limit" behaviour to show in an interview.
- *A smaller cap (4):* arbitrary and restrictive for families.
- *Per-theatre configurable caps:* more flexible, but adds policy plumbing through the API contract, the React config, and the seed for no scenario the brief asks for.

Note the rule's exact shape: **1–8, distinct, non-adjacent allowed** (`docs/contracts.md` line 52). Adjacency is explicitly *not* required — the map lets users pick scattered seats, and the backend never inspects coordinates, only membership in the show's inventory.

## 9. Date and time zone behaviour

**Decision.** `USE_TZ = True` with `TIME_ZONE = "Asia/Kolkata"` (`backend/config/settings.py` lines 40–41); PostgreSQL stores UTC. Show start times *must* carry an explicit offset on the way in — `Show.clean()` (`backend/theatres/models.py` lines 36–38) and the operator endpoint (`backend/config/api.py` lines 205–212) both reject offset-less values, and the operator POST also rejects past start times. The frontend renders everything in `Asia/Kolkata` via `frontend/src/config.js` lines 4–5. The seed builds tomorrow's shows with `timezone.make_aware(...)` in the local zone (seed_demo.py line 30).

**Alternatives and tradeoffs.**
- *Naive local datetimes everywhere:* simplest to read, but breaks the moment a show is created from a different zone, and "which midnight?" becomes unanswerable.
- *Accepting offset-less input and assuming the server zone:* convenient for API callers, but silently records a wrong instant when a caller means another zone; the explicit-offset requirement makes the caller's intent unambiguous at the boundary (the operator panel's datetime input adds the offset client-side).
- *Presenting times in the browser's zone:* surprising for a cinema — showtimes are advertised in the theatre's local zone, so the UI pins `Asia/Kolkata` regardless of the visitor.

**Consequence.** Two clocks, one truth: PostgreSQL's `clock_timestamp()` decides every booking question (services.py lines 18–21); the ISO strings with offsets travel untouched to React, which displays them in the theatre's zone.

## 10. Where the policy numbers live

All demo policy constants are collected in `frontend/src/config.js` (hold length line 8, lead time line 12, seat cap line 16, display zone lines 4–5) with backend counterparts in `backend/bookings/services.py` line 9 (`HOLD_DURATION = timedelta(minutes=5)`) and the hold cutoff at services.py line 76. The comment at `frontend/src/config.js` lines 1–2 states the intent: one-line, reversible policy edits. They are duplicated across the stack by design (each side must enforce independently), which is the accepted cost of not sharing code between two independently deployable apps.
