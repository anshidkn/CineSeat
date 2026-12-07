# CineSeat Decision Record

What the assignment required, what we deliberately chose, what we rejected, and why. Every fact cited here comes from the current code at the approved base; paths are relative to the repository root.

## 1. Requirements versus deliberate choices

The owner brief required: a local cinema booking app (Django REST Framework, React, PostgreSQL) with a theatre/show catalogue of one fixed hall per theatre, per-show seat availability, a five-minute hold, confirmation with name and phone, cancellation, phone-based lookup, a demo seed of at least two theatres with different layouts, exactly three Docker Compose services, automatic migrations and seed data at startup, a readiness signal, an easy default startup (works with no environment file), and authentication explicitly out of scope — with correct behaviour under concurrent booking attempts.

The table below identifies the key requirements and the key choices; it is not an exhaustive ledger of every detail:

| Required by the brief | Chosen deliberately (not demanded) |
|---|---|
| Theatre + show catalogue | Snapshot inventory model: `ShowSeat` rows copied per show |
| One fixed hall per theatre, layout fixed after creation | No seat-editing path exists in the app; `PROTECT` guards referenced rows against deletes |
| At least two seeded theatres with different layouts | The specific demo theatres ("lotus" 3×5, "marigold" 4×6) and their films |
| Exactly three Compose services (db, backend, frontend) | Loopback-only publishing; dev servers inside the containers |
| Automatic migrations and seed at startup; a readiness signal; easy default startup | The implementation-specific healthcheck chain (`pg_isready` → `/api/health/` `SELECT 1` → frontend `id="root"` probe) and the `backend/Dockerfile` CMD order |
| Per-show seat availability | Status computed from effective state on read |
| Five-minute hold | Lazy expiry — no background job to release seats |
| Confirm with name and phone | Replayable confirm; conflict on different details |
| Cancel a booking | Phone proof for confirmed bookings; history rows retained |
| Phone lookup | Coverage is confirmations and cancellations of confirmed bookings |
| Concurrency-safe booking | Ascending primary-key row locks; database clock; idempotency key; 1–8 seat cap |
| Authentication out of scope | Open operator panel; phone-as-credential; loopback binding as the practical boundary |

The sections below give the reasoning and the alternatives for each major choice.

## 2. Five-minute release without background jobs

**Decision.** Holds expire by computation, not by mutation. `effective_status()` (`backend/bookings/services.py` lines 39–42) treats a `held` booking past `expires_at` as `expired`, and the availability check in `create_hold()` (lines 81–87) treats a seat whose holder is expired/cancelled as free. No cron, no Celery, no sweeper.

**Alternatives and tradeoffs.**
- *A periodic sweeper* (`release_expired` style job flipping rows every N seconds) would make the database state visually self-consistent, but adds a second process to deploy, a second clock to reason about, and a window (up to N seconds) where the sweeper and a live request race anyway. It also fails silently if the job dies.
- *PostgreSQL TTL / scheduled cleanup inside the database* keeps state tidy but couples the schema to operational machinery for no correctness gain.
- The lazy design has one cost: rows with stale `current_booking` pointers linger until the seat is rebooked. We have not measured that cost and make no claim about its size; in a real system it would be measured, and a periodic vacuum of expired pointers would be a hygiene job, not a correctness one.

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

**Consequence.** Confirmed and cancelled bookings keep their seats in phone lookup for as long as the data lives (`lookup` in `backend/config/api.py`). Confirmation records the phone. Expired holds remain reachable only by reference and read as `expired`. Booking tests verify that a stale cancellation cannot clear a newer allocation's pointer.

## 5. Three services (required) — and what about them is a choice

**Requirement.** The assignment specified exactly three services: `db` (PostgreSQL with a named volume), `backend` (Django), and `frontend` (Vite dev server proxying `/api/`), as in `docker-compose.yml` lines 1–57.

**Decisions within that requirement.** Which image and version (`postgres:17.12-bookworm`, line 3), the named `postgres-data` volume (line 59), loopback-only port publishing (lines 30 and 47), the healthcheck chain with dependent start ordering, and running the development servers (`runserver`, Vite dev) inside the containers.

**Alternatives for the deployment shape, had it been open.**
- *A single container running everything:* fewer moving parts, and a named volume could still preserve the database across rebuilds — so data survival is not the differentiator. What the split buys is independent lifecycle: one crash or rebuild takes only one service, the frontend can be rebuilt alone (the README's "try a small change" flow depends on that), and each service's health is observed separately.
- *Two services (db + combined app):* loses the independent frontend healthcheck and the single-service rebuild story.
- *Production-style nginx + built React bundle:* closer to production but slower to iterate and more moving parts than a local assignment warrants. The Vite proxy keeps one origin for the browser (no CORS) while preserving the split.

**Tradeoff accepted.** The dev servers are not production servers; this is stated in the README and is the right call for the local scope.

## 6. Local access (authentication out of scope)

**Requirement.** The assignment placed authentication out of scope: no authentication or permission classes anywhere (`backend/config/settings.py` lines 44–48); the React operator panel at `/admin/` and `POST /api/operator/shows/` are open; phone lookup trusts the phone number as the credential.

**Decisions within that requirement.** Binding every published port to `127.0.0.1` (`docker-compose.yml` lines 30 and 47), and the phone-as-credential mechanics of lookup and cancellation.

**Alternatives and tradeoffs.**
- *Django admin with a superuser:* would add accounts, secrets, and a migration to manage, none of which the booking flow needs locally — and it would exceed the assignment's scope.
- *A shared operator token:* marginally safer, but adds secrets to manage for no assignment value.
- *Binding to all interfaces for LAN demos:* rejected deliberately; the README's "Local assignment access" section says to keep the ports on loopback. Loopback is a practical boundary, not a guarantee: other processes on the same machine can still reach the endpoints, and anyone who does can schedule shows, and anyone who knows a phone number can look up and cancel that number's bookings.

**Consequence.** The system is a demo by design. Hardening (auth, rate limits, real identity proof) is outside the assignment's scope, not an oversight.

## 7. Fixed one-hall layouts (required) — inventory snapshots as the choice

**Requirement.** A `Theatre` is one fixed hall, and its layout is fixed after creation: `Seat` rows are written once (by the seed's `get_or_create` loop, `backend/theatres/management/commands/seed_demo.py` lines 24–29) and the application offers no path that edits or deletes them afterwards.

**Decision.** Every `Show` copies the current layout into `ShowSeat` inventory at creation in `Show.create_with_inventory()`. Django's `PROTECT` prevents deletion of referenced rows. The only theatre update in the operator panel replaces the image, so the layout stays fixed.

**Alternatives and tradeoffs.**
- *Multiple screens per theatre with per-screen layouts:* more realistic for a cinema chain, but doubles the model graph (Screen, per-screen seats, per-show-per-screen inventory) for zero teaching value in the booking transactions, which are the actual hard part — and it would depart from the required one-hall model.
- *Editing a theatre's seats after shows exist:* would force a policy decision per existing show (re-snapshot? leave stale?). Having no editing path at all, and building inventory only at show creation, sidesteps the whole class of bugs.

**Consequence.** Adding a "third theatre" means adding a seed row, not a schema change (see the walkthrough exercises). The seed itself is repeatable for the same target date (`get_or_create` plus an exists-check on shows, `seed_demo.py` lines 30–32); across days, startup adds the new day's "tomorrow" shows while everything already stored — seats, shows, bookings — stays.

## 8. The seat cap: why 1–8

**Decision.** One booking holds between one and eight distinct seats. The API enforces this in `holds` in `backend/config/api.py`. `SeatMapPage` uses `MAX_SEATS_PER_BOOKING` in `frontend/src/config.js` for the selection limit.

**Origin and tradeoffs.** The assignment text did not demand eight — it demanded a booking flow with holds. The cap is a deliberate product rule, chosen because: it is large enough for a family, small enough that one transaction's row-lock set stays tiny; it bounds the blast radius of any single conflict (at most eight seats roll back); and it keeps the "distinct seats" check (no double-clicking the same seat into one hold) trivial to validate in one expression.

**Alternatives.**
- *No cap:* one request could lock thousands of rows and turn the seat map into a scalper's tool; the demo would also have no visible "limit" behaviour to show in an interview.
- *A smaller cap (4):* arbitrary and restrictive for families.
- *Per-theatre configurable caps:* more flexible, but adds policy plumbing through the API contract, the React config, and the seed for no scenario the brief asks for.

Note the rule's exact shape: **1–8, distinct, non-adjacent allowed** (`docs/contracts.md` line 52). Adjacency is explicitly *not* required — the map lets users pick scattered seats, and the backend never inspects coordinates, only membership in the show's inventory.

## 9. Date and time zone behaviour

**Decision.** `USE_TZ = True` with `TIME_ZONE = "Asia/Kolkata"`. PostgreSQL stores UTC. `Show.clean()` and the operator endpoint require an explicit offset, and the operator POST requires a future start. The frontend groups dates and displays times in `Asia/Kolkata` using `frontend/src/config.js`. The seed builds tomorrow's shows with `timezone.make_aware(...)` in the local zone.

**Alternatives and tradeoffs.**
- *Naive local datetimes everywhere:* simplest to read, but breaks the moment a show is created from a different zone, and "which midnight?" becomes unanswerable.
- *Accepting offset-less input and assuming the server zone:* convenient for API callers, but silently records a wrong instant when a caller means another zone; the explicit-offset requirement makes the caller's intent unambiguous at the boundary (the operator panel's datetime input adds the offset client-side).
- *Presenting times in the browser's zone:* surprising for a cinema — showtimes are advertised in the theatre's local zone, so the UI pins `Asia/Kolkata` regardless of the visitor.

**Consequence.** Two clocks, one truth: PostgreSQL's `clock_timestamp()` decides every booking question (services.py lines 18–21); the ISO strings with offsets travel untouched to React, which displays them in the theatre's zone.

## 10. Where the policy numbers live

All demo policy constants are collected in `frontend/src/config.js` (hold length line 8, lead time line 12, seat cap line 16, display zone lines 4–5) with backend counterparts in `backend/bookings/services.py` line 9 (`HOLD_DURATION = timedelta(minutes=5)`) and the hold cutoff at services.py line 76. The comment at `frontend/src/config.js` lines 1–2 states the intent: one-line, reversible policy edits. They are duplicated across the stack by design (each side must enforce independently), which is the accepted cost of not sharing code between two independently deployable apps.

## 11. AI use and dated evidence

This project was built with AI assistance, disclosed plainly:

- **Codex** helped lead the work, implement and refine the UI, and coordinated review and integration.
- **OpenCode Go GLM-5.3 (Default)** authored this documentation set (the code walkthrough, this decision record, and the interview practice guide).
- **AGY Gemini 4 Hydrogen (High)** patched the frontend.
- **OpenCode Go GLM-5.3-Flash** independently checked the release.
- The **owner** supplied the requirements, references, and approvals. The original brief requires a complete README with commands and URLs but did not explicitly specify even README placement; the brief likewise does not name this record or its location. Root placement for both meets the currently requested layout, not a claimed original requirement.

Corrections made along the way, with evidence in the local commit history:

- **`fce663d`** (Dec 7, 2026) — the first documentation draft taught that a hold placed with *exactly* five minutes of lead before showtime was rejected. The actual comparison, `show.starts_at - now < HOLD_DURATION` at `backend/bookings/services.py` line 76, is a strict less-than: exactly five minutes of lead **is allowed**.
- **`d0ab19c`** — the corrected explanation, plus a deterministic controlled-time exercise replacing the earlier wall-clock timing advice. The lead's review and QA checked the revised docs.
- **`3b16bf2`** and **`f357eee`** — the frontend `getShow` fix and its tests. The early failure mode was a raw `TypeError` (`shows.find` called on a substitute for a failed theatre list), not a returned `show_not_found`. The released walk uses `Promise.allSettled`, returns a match from any successful list, and when no match is found but part of the catalogue could not be loaded, it preserves the underlying error and prefers retryable failures; only a fully loaded catalogue with no match produces `show_not_found`.
- **`1da0f02`** — a documentation bullet originally written from the pre-fix tree, corrected against the released code after verification of the fix commits.
- **`b92abe9`** — the interview practice guide and the move of this record to the repository root, reviewed again before integration.

## 12. Share movie artwork across showtimes

The December 7 redesign request adds optional movie posters, movie banners and theatre images. `Movie` owns both movie images, and `Theatre` owns its image. A data migration associates existing shows with a movie by a normalized title key. Each show keeps its display title, and booking APIs add artwork URLs alongside existing fields. The key intentionally treats case and whitespace variants as one title. Two distinct releases with identical titles would need a separate identity field in a future catalogue.

Storing files on every show would simplify the first upload but would require multiple writes for a replacement and allow different showtimes to drift. A full movie catalogue with editing, release years and a dedicated management page would support remakes, but the current operator workflow needs only show creation and artwork changes. The shared record adds that capability with one relation and no new screen.

The operator creates the show and its seat inventory via the existing JSON endpoint, then saves or replaces artwork via multipart requests. A failed upload can be corrected using the existing movie ID. The browser previews a local file and Django validates the actual image bytes, bounds the input, and stores the result under a generated filename. Check both failure recovery and shared identity with two same-title shows and a rejected replacement.

PostgreSQL keeps the association and the media volume keeps the files. Compose can recreate Django independently of those volumes. Use a same-origin media URL through Vite so browsers can show the same artwork on the theatre list, schedule, and ticket. Check persistence by fetching the uploaded file again after recreating the backend container.

## 13. Ticket and redesign scope

The owner supplied the new visual reference. The homepage, schedule, operator and checkout use its warmer palette, larger imagery and compact panels. The seat map preserves a three-column workspace at desktop widths and stacks its controls on narrow screens. The interface groups shows by date in the cinema's timezone and only displays movie information supplied by the API.

The confirmed ticket QR encodes the exact full booking UUID as text. An independent decoder can compare the rendered QR payload with the booking response and visible reference. The QR helps copy the reference. Admission verification would require a separate authorization and redemption workflow and is outside this assignment. Lookup and cancellation still use the original phone number.

The redesign was coordinated in Codex with separate Orchestrator workers for the frontend, backend and browser QA. The owner makes the final visual acceptance decision.

## 14. Upload controls and the final freeze

The first artwork implementation used the browser's default file inputs. The owner judged the functionality correct but the presentation unfinished, so the operator panel now uses custom upload slots in `frontend/src/components/ArtworkEditor.jsx`: drag-and-drop with keyboard and click fallbacks, a preview frame at the slot's real aspect ratio, the selected filename and size, Replace and Remove actions, a spinner while the PATCH upload runs, and inline validation per slot. The native file input remains in the DOM, visually hidden, because the browser's picker is still the most accessible way to browse files.

The preview aspect ratios follow where each image is actually rendered: 2:3 for posters because the ticket clips them that way, a wide 16:7 band for banners, and 3:2 for theatre images to match venue cards. Validation and the multipart contract are unchanged from section 12; only the operator-facing controls were restyled. The favicon reuses the ticket glyph from the header brand as an SVG on the cream canvas token, so the browser tab and the app share one mark.

These were the last interface changes. Features and UI are frozen from this point; the remaining work is documentation, integration into the owner's Desktop checkout, and final regression.
