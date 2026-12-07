# CineSeat Code Walkthrough

A beginner-friendly tour of the CineSeat codebase for interview preparation. Paths are relative to the repository root.

## 1. The two-minute user demo

Before reading any code, run the app and feel the product:

1. `docker compose up --build` from the repository root, then open http://127.0.0.1:5173/.
2. The home page lists two demo theatres (Lotus Cinema, Marigold Screens) from `backend/theatres/management/commands/seed_demo.py` lines 10–13. Pick a theatre, then a show.
3. Use the seat map to distinguish available, held, booked, and selected seats. Select up to eight and continue to place the hold.
4. On the checkout page, check the selected seats and the remaining time. Enter your name and phone number, then review and confirm.
5. See the full booking reference and its QR on the confirmed ticket. Cancel a confirmed booking with the same phone number before showtime.
6. Visit http://127.0.0.1:5173/lookup, type the phone, and see the booking history, newest first.
7. Open **Admin / Operator** in the navigation. Schedule a new show with a theatre, title, date and time. Preview and save an optional poster, banner or theatre image. Add a second showtime for that movie to see the two entries share the artwork.

The routes are registered in `backend/config/urls.py`.

## 2. Repository layout

```
backend/    Django 5.2 + Django REST Framework + PostgreSQL
  config/   settings, URL routing, all HTTP views
  theatres/ Theatre, Movie, Seat, Show models + demo seed
  bookings/ Booking, ShowSeat, BookingSeat models + transaction service
frontend/   React 19 + Vite; pages, API client, hooks
docs/      contracts.md (the design contract), walkthrough and practice guides
tests/e2e/ live QA script (Node) against a running Compose stack
```

The `theatres` app owns halls, seats, movies and showtimes. The `bookings` app owns per-show inventory, holds, confirmations and cancellations.

## 3. The request path: React → DRF → PostgreSQL

Take "place a hold on seats 10 and 11" end to end:

1. **React.** `holdSeats()` in `frontend/src/pages/SeatMapPage.jsx` sorts the selected IDs, attaches a request UUID from `createRequestId()` and calls `api.createHold(showId, { seatIds, requestId })`.
2. **API client.** `frontend/src/api/client.js` turns that into `POST /api/shows/{showId}/holds/` with JSON body `{ seat_ids, request_id }`. The Vite configuration proxies `/api/` and `/media/` to Django, so reads, writes and uploaded images use the same browser origin.
3. **URL routing.** `backend/config/urls.py` maps that path to `api.holds`.
4. **DRF view.** `holds()` in `backend/config/api.py` validates the body (one to eight distinct positive integer IDs) and calls `create_hold()`. The `@endpoint` wrapper maps `BookingError` to a JSON body `{ code, message, seat_ids? }` and database trouble to `503`.
5. **Service.** `backend/bookings/services.py` `create_hold()` lines 63–104 runs one PostgreSQL transaction that locks the seats, checks availability, and writes three tables.
6. **PostgreSQL.** The row locks, uniqueness constraints, and `SELECT clock_timestamp()` all happen inside the database — the single source of truth for who owns a seat and what time it is.

The service returns a `Booking`, the view serializes it with `booking_json()`, and React navigates to `/bookings/{reference}`.

## 4. The catalogue and show inventory

The catalogue models live in `backend/theatres/models.py`.

- `Theatre` holds a slug, name and optional image.
- `Movie` stores the shared title identity, poster and banner.
- `Seat` holds a label and positive row and column coordinates. Labels and positions are unique within each theatre.
- `Show` connects a movie and theatre at a particular `starts_at`. It keeps the display title and has a uniqueness constraint on theatre and start time.

`Show.create_with_inventory()` creates the show and one `ShowSeat` row per physical seat in the same transaction. `ShowSeat` in `backend/bookings/models.py` is the seat inventory for that show, with a unique `(show, seat)` constraint and a nullable `current_booking` pointer. Booking a seat at Friday's 6:30 pm show leaves Saturday's inventory available.

The catalogue is read through `theatres`, `theatre_shows`, `seat_map`, and the operator's upcoming list. Rerunning the seed for the same day is idempotent. Starting the stack on a later day can add demo shows for the new target date, which is always tomorrow.

## 5. Placing a hold: ordered seat locks in one short transaction

`create_hold()` (`backend/bookings/services.py` lines 63–104) is the heart of the system. Walk through it:

1. **Fast replay check** (line 64): if this `(show, request_id)` was already processed, return the existing booking without taking any locks.
2. **Lock the seats in ascending primary-key order** — `_locked_seats()` lines 49–54 runs `ShowSeat.objects.filter(...).order_by("pk").select_for_update(of=("self",))`. A single fixed order means two concurrent requests for seats {10, 11} and {11, 10} queue on the same lock in the same order, avoiding a circular wait between these booking paths. `of=("self",)` locks only the `ShowSeat` rows, not the joined bookings — so reclaiming an expired seat never waits on an unrelated booking row (tested in `backend/bookings/tests.py` lines 199–223).
3. **Re-check the request key** (line 72): a racing identical request may have committed while this one waited for locks.
4. **Sample the database clock** (line 75, `database_now()` lines 18–21 — `SELECT clock_timestamp()`), and reject holds with less than five minutes of lead before showtime (line 76 — the strict `<` means a lead of *exactly* five minutes is still allowed).
5. **Check availability** (lines 78–89): a seat is free only if its `current_booking` is absent, expired, or cancelled. Any conflict rejects the whole set — no partial holds.
6. **Write everything** (lines 90–97): create the `Booking` (status `held`, `expires_at = now + 5 minutes`), `bulk_create` a `BookingSeat` history row per seat, and set the `current_booking` pointer on every locked seat.

The whole thing is one `transaction.atomic()` block (line 68): either all seats flip to held or none do. A simulated crash between the two writes rolls everything back — `test_partial_write_rollback` (`backend/bookings/tests.py` lines 225–232) proves zero rows survive. The transaction is deliberately *short*: no network calls, no sleeps, nothing between lock and commit, so it holds its locks only for the small amount of work inside the block.

The race tests in `BookingConcurrencyTests` (lines 148–332) run real threads against real PostgreSQL: overlapping reversed-ID sets yield exactly one winner (lines 179–184), and confirm-versus-cancel on the same booking always ends in one consistent state (lines 304–332).

## 6. One clock: database time, expiry, and the cutoff

Every timestamp decision uses the PostgreSQL server clock via `database_now()` (`backend/bookings/services.py` lines 18–21), never the Python process clock, and never the browser clock. Three consequences:

- **Expiry is computed, not swept.** `effective_status()` (lines 39–42) says a `held` booking is really `expired` once `expires_at <= now`. There is **no background job** that flips rows or releases seats. A seat held by an expired hold is simply treated as available by the next `create_hold()` (the availability check at lines 81–87).
- **Expiry is sampled *after* acquiring locks.** `create_hold()` samples `now` at line 75, after `_locked_seats()`. `confirm_booking()` re-reads expiry at line 124, after locking both seats and the booking row. If a hold's last second ticks away while a request waits for a lock, the request still sees the truth — tested by `test_expiry_is_sampled_after_waiting_for_seat_lock` and `test_confirm_rereads_expiry_after_waiting_for_seat_lock` (`backend/bookings/tests.py` lines 250–302).
- **Booking deadlines align with showtime rules.** New holds need at least five minutes before `starts_at` (services.py line 76); confirmation of a live hold must beat both expiry (line 124) and showtime (line 128).

The API echoes the server's clock to clients. `booking_json()` includes `server_time` and `expires_at`. `show_json()` uses the same `now` to compute `is_bookable`.

## 7. Retries and idempotency

Networks drop responses after requests succeed, so the booking endpoints are built to be retried safely. One deliberate exception: the operator's show creation is *not* replayable — repeating it with the same theatre and start time returns `show_conflict` by design:

- The client sends a `request_id` UUID with every hold (`frontend/src/lib/id.js`). The database enforces uniqueness per show: `Booking.Meta.constraints` in `backend/bookings/models.py` line 24 — `unique (show, client_request_id)`.
- Same key, same seat set → replay. `create_hold()` checks for a replay both before and after locking and returns the original booking with a `200` response. `_check_replay()` compares the `BookingSeat` IDs as an unordered set.
- Same key, different seats → `request_conflict` 409 (services.py line 59).
- Two same-key requests racing on *disjoint* seats: the unique constraint makes one win, and the loser reads the winner after rollback (the `IntegrityError` handler, services.py lines 99–104). Tested at `backend/bookings/tests.py` lines 193–197.
- **Confirm** is replayable with the same name and phone (`confirm_booking()` lines 120–123) but conflicts if the details differ (line 123). **Cancel** is replayable with the original phone proof (lines 141–146).

On the React side, `SeatMapPage.holdSeats()` holds the same request ID across transient retries of the same seat signature (lines 94–99, with the transient retry path at lines 126–132) and clears it when seat interaction changes (line 76) or a non-retryable failure occurs (lines 124–138). This is UX polish, not the safety mechanism: the double-booking guard is the database's row locks and uniqueness constraints, not client retry behaviour.

## 8. Cancellation that preserves history

Two tables, two roles, both in `backend/bookings/models.py`:

- `BookingSeat` (lines 36–41) is immutable history: which seats this booking ever owned. It is *never* deleted.
- `ShowSeat.current_booking` (line 30) is the live pointer: who owns the seat *right now*.

`cancel_booking()` (services.py lines 136–159) locks the original seats, locks the booking, applies the rules — a live hold cancels freely; a confirmed one needs the matching phone and must happen before showtime (lines 149–155) — then flips status, stamps `cancelled_at`, and clears only the pointers still owned by this booking (line 158).

Because history rows survive, a booking that was confirmed and later cancelled keeps its seats in phone-lookup results for as long as the data lives — the phone is recorded at confirmation (`confirm_booking()` writes it, `backend/bookings/services.py` lines 130–132) — while the seat itself becomes reusable the moment the pointer clears. Expired holds never had a phone, so they never appear in lookup; they stay reachable by reference and read as `expired`. The subtle bug this design avoids: cancelling an *expired* booking that already lost its seats to a new hold must not clear the newcomer's pointer. The `current_booking=locked` filter on line 158 plus the 410 at line 148 guarantee that — tested by `test_cancelled_hold_does_not_clear_replacement` and `test_cancelled_confirmed_retry_preserves_later_allocation` (`backend/bookings/tests.py` lines 107–124).

## 9. The React side: availability, status, and countdown

- **Availability.** `frontend/src/components/ShowAvailability.jsx` lines 10–31 loads the seat map through `useResource()` (`frontend/src/app/useResource.js` lines 8–53), a tiny loader that keeps stale data on screen during a refresh and offers an explicit retry. The seat map page drops any selected seat that stopped being `available` when the map reloads (`SeatMapPage.jsx` lines 45–59).
- **One source of truth for status.** `frontend/src/lib/booking.js` `effectiveBookingStatus()` (lines 15–23) mirrors the server's rule: a `held` booking reads as `expired` once the server-now estimate passes `expires_at`. The same module derives `canConfirmBooking` (lines 33–35) and `canCancelBooking` (lines 38–45).
- **The countdown cannot be cheated.** `useServerCountdown()` (`frontend/src/app/useServerCountdown.js` lines 18–51) anchors `server_time` from the API response to `performance.now()` and counts down monotonically. `performance.now()` is a monotonic clock, so changing the system's wall clock in *either* direction leaves the displayed countdown untouched. The display is only an estimate of the server's deadline; the server re-validates every action regardless of what the browser shows.
- **Deep links.** The API provides lists of shows per theatre. `getShow()` in `frontend/src/api/client.js` at line 139 searches the successful lists and returns a match even if another theatre list failed. If no match is found and part of the catalogue could not be loaded, it preserves the underlying error and prefers retryable failures. Only a fully loaded catalogue with no match produces `show_not_found`. `frontend/src/api/client.test.js` exercises partial failure with a successful match, service-error propagation, and the definitive 404.
- **Conflict copy.** When a hold fails with `seats_unavailable`, the API client surfaces the conflicting `seat_ids` (`frontend/src/api/client.js` lines 9–41), and `SeatMapPage` (lines 107–125) tells the user exactly which labels were taken and which selections survive.

## 10. Local admin and open access

The operator panel at `/admin/` and its API are intentionally unauthenticated. Anyone who can reach the loopback ports can schedule a show and replace artwork. Phone lookup uses the phone as the credential and returns confirmed and cancelled bookings newest first. Booking responses omit the name and phone.

Show creation commits the show and inventory before the operator sends its separate multipart artwork update. The show response provides `movie_id`, so poster or banner replacement targets one shared record. A theatre update targets the theatre ID. Django validates the decoded image, generates the storage filename, and returns a same-origin `/media/` URL. The API includes that URL in later reads, including the nested show on a confirmed ticket. When no artwork exists, React shows a bundled fallback image.

The operator never touches a raw file input: `frontend/src/components/ArtworkEditor.jsx` renders one custom slot per image — a click- and keyboard-focusable dropzone with drag-and-drop, a preview at the slot's real aspect ratio, the selected filename and size, and Replace or Remove actions. Validation runs per slot before anything is sent, and the upload spinner and success or error feedback sit inside the same card. Six tests in `frontend/src/components/artwork-editor.test.jsx` cover the drop, the rejection, the replace and remove actions, the keyboard path, and the theatre variant.

The ticket encodes the same UUID displayed as the full reference. A browser test can take an image of the QR, decode it independently, and compare that text to the response. The code carries the booking reference without contact details or admission-verification logic.

Show creation requires a positive integer theatre ID, a non-empty title and a future ISO 8601 start time with an offset. `operator_shows()` maps a duplicate start at the same theatre to `show_conflict`. The API and seed use `create_with_inventory()` to build the inventory atomically.

## 11. Startup with Docker Compose

`docker-compose.yml` defines three services:

- **db** (lines 2–16): `postgres:17.12-bookworm` with a `pg_isready` healthcheck and a named volume `postgres-data` (line 59) so bookings survive restarts.
- **backend** (lines 18–40): builds from `backend/Dockerfile`, whose single CMD (line 10) runs migrations, then `seed_demo`, then `runserver --noreload`. It waits for the db healthcheck (`condition: service_healthy`, line 33) and publishes `8000` **on loopback only** (line 30).
- **frontend** (lines 42–57): builds the Vite dev server with `API_PROXY_TARGET=http://backend:8000`, waits for the backend healthcheck, and publishes `5173` on loopback (line 47).

Each service carries an `ao.session` label (lines 15–16, 39–40, 56–57) for workspace tooling. Settings come from environment variables with local defaults (`backend/config/settings.py` lines 4–41; `.env.example` lists every knob, including `BACKEND_PORT`/`FRONTEND_PORT`). The readiness chain is: `pg_isready` → Django answers `/api/health/` (`backend/config/views.py` lines 7–18, a plain `SELECT 1`) → the frontend healthcheck fetches `/` and checks for `id="root"`.

## 12. How the tests work

- **Backend.** `docker compose exec backend python manage.py test` covers health, the theatre catalogue and artwork, booking APIs and booking races. `BookingConcurrencyTests` uses `TransactionTestCase` and real PostgreSQL threads. It reads `pg_stat_activity` to prove a request waited for a row lock before sampling expiry.
- **Frontend.** `docker compose exec frontend npm test` runs Vitest in jsdom. The suite covers countdowns, seat selection, dialogs, the customer journey, lookup, and the operator panel.
- **End to end:** `tests/e2e/live-qa.cjs` is a plain Node script that drives the running Compose stack through the same customer journey (see `tests/e2e/README.md`).

## 13. Practical exercises (unsolved)

Try these yourself; each is small, verifiable, and touches the ideas above. The codebase deliberately does not implement them. Anything that writes to a database belongs in a separate development or test environment — never the owner's data.

1. **See what phone lookup can and cannot find.** Input: in a development environment, hold seats for booking A and confirm it with phone `9876543210`; separately, hold seats for booking B and let that hold expire without ever confirming. Expected: look booking A up by phone *before* cancelling — it appears once, status `confirmed` — then cancel it and look the same phone up *again*: the same single booking appears, now with status `cancelled`, newest first. Booking B never appears in either lookup: a phone is written at confirmation (`backend/bookings/services.py` lines 130–132), and lookup filters on it (`backend/config/api.py` lines 174–176). Booking B is still reachable by its reference, where its status reads `expired`. Judge for yourself: is that the right coverage for a customer who lost an unconfirmed hold's reference?

2. **Count expired holds the honest way.** Input: from `python manage.py shell` against a development database, use the ORM to count `ShowSeat` rows whose `current_booking` points at a `held` booking past `expires_at` (a join over `backend/bookings/models.py` lines 27–33). Expected: the count grows only when holds are abandoned, and no customer-visible behaviour changes while such a pointer lingers — availability already treats the holder as gone (`backend/bookings/services.py` lines 81–87). Note that `pg_stat_activity` shows the queries currently running and what they wait on; it cannot count stale pointers. Then decide whether a cleanup command (say, a `release_expired` management command reusing the lock order from `cancel_booking()`) would be worth writing, and what its test would have to prove to be safe.

3. **Explain the lock order, then defend it.** Input: read `_locked_seats()` (`backend/bookings/services.py` lines 49–54) and the race test `test_overlapping_reversed_ids_all_or_nothing` (`backend/bookings/tests.py` lines 179–184), where two threads submit the same two seats in opposite orders. Expected: both threads still lock in ascending primary-key order, so one queues behind the other and exactly one hold commits. Now reason about what *divergent* per-request orders would do — or write an isolated, test-only helper that locks two seat rows in opposite orders from two connections: each transaction holds one seat and waits for the other, a circular wait between the two hold paths, which PostgreSQL's deadlock detector eventually breaks by aborting one transaction. The production code avoids circular waits among its booking paths by never letting callers choose the order; that is the claim, and no broader one.

4. **Seed a third theatre (in a development environment).** Input: add a row to `DEMO` in `seed_demo.py` line 11 with a new slug, e.g. `("aster", "Aster Hall", 5, 4, "Night Market", time(23, 0))`. Expected: the home page shows three theatres; existing bookings are untouched (`get_or_create`); `test_seed_is_idempotent...` in `theatres/tests.py` must be updated because it hard-codes `(2, 39, 2, 39)`. Note the deliberate constraint: a theatre is one fixed hall, so the new theatre still means one layout.

5. **Pin down the five-minute cutoff boundary.** The check reads the persisted show start against a controlled database now: `show.starts_at - now < HOLD_DURATION` (`backend/bookings/services.py` line 76), with both instants coming from PostgreSQL — so trying to hit exact equality through wall-clock timing is a flaky way to learn the rule; do not attempt it that way. Instead, in a Django test, make it deterministic: patch `bookings.services.database_now` (defined at services.py lines 18–21) to return one fixed instant `T`, and set the show's `starts_at` relative to that same `T`. Expected outcomes: with `starts_at = T + 4:59`, a hold is rejected with `show_closed` (the lead is below five minutes); with `starts_at = T + 5:00`, the hold **is allowed**, because the strict `<` comparison does not trip at exactly five minutes; with `starts_at = T + 5:01`, it is allowed too. The existing `test_expiry_and_cutoff` (`backend/bookings/tests.py` lines 96–105) covers only the rejecting side.

## 14. Compact interview Q&A

**Q: How do you prevent two users from booking the same seat?**
A: Every write locks the `ShowSeat` rows with `select_for_update()` in ascending primary-key order inside one transaction (`backend/bookings/services.py` lines 49–54), re-reads state after locking, and rejects the whole set on any conflict. All-or-nothing, never partial.

**Q: Why order by primary key?**
A: One global lock order for every booking path means overlapping requests queue instead of forming a circular wait — the situation that produces deadlocks when two transactions lock overlapping sets in different orders. The concurrency test with reversed ID lists (tests.py lines 179–184) targets exactly this. The claim is limited to these booking paths; it is not a promise about every possible deadlock in every subsystem.

**Q: How do holds expire without a background job?**
A: Expiry is a computation, not a state sweep: `effective_status()` compares `expires_at` to the database clock on every read (services.py lines 39–42), and availability treats an expired holder as gone (lines 81–87). The `current_booking` pointer on an expired hold stays until someone rebooks the seat, which is harmless — the pointer is only consulted together with the holder's effective status.

**Q: What if a request waits for a lock and the hold expires while it waits?**
A: Nothing is sampled before the locks are held. `create_hold` samples `now` at line 75 after `_locked_seats`; `confirm_booking` re-reads expiry at line 124 after locking seats and booking. The tests at tests.py lines 250–302 verify this against real lock waits via `pg_stat_activity`.

**Q: How is the API idempotent?**
A: A client `request_id` plus the database constraint `unique (show, client_request_id)` (models.py line 24). Same key and seats → replay of the original booking (200); same key, different seats → 409 `request_conflict`; racing disjoint same-key calls are arbitrated by the unique index with a post-rollback read (services.py lines 99–104). Confirm and cancel are replayable too. The exception is operator show creation: repeating the same theatre and start time returns `show_conflict`.

**Q: Why keep `BookingSeat` rows after cancellation?**
A: `current_booking` answers "who owns the seat now"; `BookingSeat` answers "who ever owned it". Cancelling clears only the live pointer (services.py line 158), so the history of confirmed bookings — including their cancellations — stays in phone lookup for as long as the data lives, and expired/cancelled holders can never clobber a newer allocation — proven by tests.py lines 107–124.

**Q: Whose clock decides expiry?**
A: PostgreSQL's, via `SELECT clock_timestamp()` (services.py lines 18–21). The frontend countdown in `useServerCountdown` is anchored to the server's `server_time` and `performance.now()`, so a wrong client clock cannot change what the user can actually do — the server re-validates every action.

**Q: Why is there no login?**
A: The assignment placed authentication out of scope: DRF runs with no authentication/permission classes (settings.py lines 44–48), the operator panel is open, and phone lookup trusts the phone number. Publishing is loopback-only (`docker-compose.yml` lines 30 and 47), which keeps other machines out but is not a barrier against other processes on the same machine. Adding accounts would be a scope change, not a bug fix.

**Q: Why does a seat ID in the hold request refer to `ShowSeat`, not the physical `Seat`?**
A: `Show.create_with_inventory()` snapshots the theatre layout into `ShowSeat` rows at creation. Each booking changes the inventory of its own show.

**Q: Why do show times need an explicit UTC offset?**
A: PostgreSQL stores UTC with `USE_TZ = True`. The API requires ISO 8601 with an offset. React groups and displays showtimes in `Asia/Kolkata`, including dates near midnight in UTC.

**Q: Why three containers instead of one?**
A: The three-service split (database, backend, frontend) was an assignment requirement, and it mirrors production reality: the database with its own volume, the Django API behind a healthcheck that proves real connectivity, and the frontend proxying to it. Each can be rebuilt and replaced independently, and `docker compose stop` preserves data.

**Q: How would you know a regression didn't slip in?**
A: `docker compose exec backend python manage.py test` runs the API, seed, and — critically — the thread-based concurrency suites against real PostgreSQL, which mocks cannot fake; `npm test` covers the React rules; `tests/e2e/live-qa.cjs` drives the assembled stack.
