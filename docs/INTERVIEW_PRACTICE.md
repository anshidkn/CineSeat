# CineSeat Interview Practice

A hands-on practice guide for the CineSeat codebase, with an honest record of how the project was built, fifteen progressive exercises that each involve writing code or tests, a safe way to run a practice stack, and a final submission checklist. Companion reading: [CODE_WALKTHROUGH.md](CODE_WALKTHROUGH.md) (the code tour) and the [decision record](../DECISIONS.md).

## Honest AI-use record

This project was built with AI assistance, and the canonical disclosure — who did what, and the dated commit evidence for the corrections made along the way — lives in section 11 of the [decision record](../DECISIONS.md). In short: Codex helped lead the work, implement and refine the UI, and coordinated review and integration; OpenCode Go GLM-5.3 (Default) authored this documentation; AGY Gemini 4 Hydrogen (High) patched the frontend; OpenCode Go GLM-5.3-Flash independently checked the release; the owner supplied the requirements, references, and approvals.

Two corrections from that record are worth knowing before you practise, because they are good interview material:

- **The five-minute cutoff was first documented backwards.** An early documentation draft taught that a hold placed with *exactly* five minutes of lead before showtime was rejected. The actual comparison — `show.starts_at - now < HOLD_DURATION` at [services.py](../backend/bookings/services.py) line 76, a strict less-than — allows exactly five minutes; only less is refused. The corrected explanation and a deterministic, controlled-time exercise landed in a follow-up commit, and QA checked the revised docs.
- **`getShow` once crashed on a failed theatre list.** The early failure mode was a raw `TypeError` — `shows.find` called on a substitute for a list that failed to load — not a returned `show_not_found`. The released walk uses `Promise.allSettled`, returns a match from any successful list, and when no match is found but part of the catalogue could not be loaded, it preserves the underlying error and prefers retryable failures; only a fully loaded catalogue with no match produces `show_not_found`. The behaviour is pinned by tests in [client.test.js](../frontend/src/api/client.test.js) ("returns a matching show even when another theatre list fails with 503 or 404", "propagates theatre catalogue failure without masking the ApiError").

## Setting up a practice environment (safe PowerShell)

Practice must never touch your main checkout or its data. Run this setup in a **separate PowerShell window** so the port environment variables you set here cannot leak into your routine Desktop commands. These commands create a **sibling worktree** from your local Desktop main, put the practice stack on separate ports under a separate Compose project name, and stop it without removing data. The exit-code guards stop the sequence when a command itself fails; the *content* of the `git status` output is a check you make yourself before proceeding.

```powershell
# 1. Check the Desktop checkout state before anything else.
#    Reading the output is a manual check: only a command failure is caught by the guard.
git -C <YOUR-CINESEAT-CHECKOUT> status --porcelain=v1 --branch
if ($LASTEXITCODE -ne 0) { throw "git status failed; nothing was changed." }
# If the output reports changes, stop and reconcile them first; practice is built on a known state,
# and the commands below do not proceed on the assumption that the tree is clean.

# 2. Create the practice worktree on its own branch, from the explicit starting ref (main).
#    Replace <YOUR-CINESEAT-CHECKOUT> with your repository folder and pick a sibling folder.
git -C <YOUR-CINESEAT-CHECKOUT> worktree add -b interview-practice <YOUR-PRACTICE-FOLDER> main
if ($LASTEXITCODE -ne 0) { throw "Worktree creation failed; staying where you are." }

# 3. Only now switch directories.
Set-Location <YOUR-PRACTICE-FOLDER>

# 4. Give the practice stack its own loopback ports.
$env:BACKEND_PORT = "8018"
$env:FRONTEND_PORT = "5188"

# 5. Start the stack from THIS worktree's compose file, under its own project name.
#    --wait blocks until the healthchecks pass, so the health GETs below are reliable immediately.
docker compose -f .\docker-compose.yml -p cineseat-practice up --build -d --wait
if ($LASTEXITCODE -ne 0) { throw "compose up failed; check that Docker Engine is running." }

# 6. Verify readiness on the practice ports.
Invoke-RestMethod http://127.0.0.1:8018/api/health/     # direct to the backend
Invoke-RestMethod http://127.0.0.1:5188/api/health/     # through the frontend proxy
Invoke-RestMethod http://127.0.0.1:5188/                # the React site itself

# 7. Confirm the practice project has its own volume, isolated from your Desktop data.
docker volume inspect cineseat-practice_postgres-data

# 8. Run the backend and frontend tests inside the practice containers.
docker compose -f .\docker-compose.yml -p cineseat-practice exec backend python manage.py test
docker compose -f .\docker-compose.yml -p cineseat-practice exec frontend npm test

# 9. Stop the practice stack WITHOUT removing its data.
docker compose -f .\docker-compose.yml -p cineseat-practice stop

# 10. To start again for the next exercise session (rebuild only needed after source edits):
docker compose -f .\docker-compose.yml -p cineseat-practice up -d --wait
```

Because the project name is `cineseat-practice`, Compose creates `cineseat-practice_postgres-data` — a different volume from your main checkout's, so practice bookings never mix with the owner's data, and `stop` (never `down -v`) keeps the practice volume between sessions.

**Rebuilding after a source edit.** The Dockerfiles COPY the source into the images, and Compose does not bind-mount your working tree — so the containers do not see host edits until the changed service is rebuilt. After any exercise that changes source, run:

```powershell
docker compose -f .\docker-compose.yml -p cineseat-practice up --build -d --wait backend   # after backend edits
docker compose -f .\docker-compose.yml -p cineseat-practice up --build -d --wait frontend   # after frontend edits
```

before running container tests — `docker compose -f .\docker-compose.yml -p cineseat-practice exec backend python manage.py test` or `docker compose -f .\docker-compose.yml -p cineseat-practice exec frontend npm test` — or checking the browser. Never run a bare `npm test` from the repo root in the practice exercises — always through the container exec above.

**The checked-in end-to-end script belongs only to a dedicated, isolated QA stack.** Do not run it against this practice stack or the Desktop checkout; see [tests/e2e/README.md](../tests/e2e/README.md) for what it covers and how it is meant to be used.

All exercises below assume this practice environment and **use only practice data** — never the owner's database. Every exercise involves writing code or tests: **existing tests** are named tests already in the repository and must keep passing unless an exercise explicitly says otherwise; **owner-added tests** are tests you will write.

## Practical exercises

Work through these exercises in the isolated stack. Each includes a goal, a code location or starting point, and a way to verify the result.

### React, CSS, and accessibility

1. **Make the lookup page's title status-dependent.**
   **Goal:** the lookup page already sets a static title, `useDocumentTitle('Find a booking')` at line 13 of [LookupPage.jsx](../frontend/src/pages/LookupPage.jsx) — make the title track the page's state instead: one title while idle, another while searching, and a results-dependent one when the lookup completes (including the empty result).
   **Source:** the `status` and `results` state already in `LookupPage.jsx`, and the `useDocumentTitle` hook in [useDocumentTitle.js](../frontend/src/app/useDocumentTitle.js).
   **Hint:** the hook re-runs on render, so passing it a value derived from `status`/`results` is enough; decide the three titles before coding.
   **Verify:** rebuild the frontend (`docker compose -f .\docker-compose.yml -p cineseat-practice up --build -d --wait frontend`), then `docker compose -f .\docker-compose.yml -p cineseat-practice exec frontend npm test`, then try a lookup in the browser at http://127.0.0.1:5188/lookup.
   **Expected:** the tab title changes with each state; the existing tests "validates the phone, lists confirmed and cancelled history newest first, and hides contact details" and "shows an empty result and offers a retry after a transient failure" ([lookup.test.jsx](../frontend/src/pages/lookup.test.jsx)) keep passing; your owner-added test pins the title transition.

2. **Write a sold-out state for the availability panel.**
   **Goal:** the availability line in the operator panel should say something better than "0 of 40 seats available" when a show sells out.
   **Source:** the availability copy computed inside `ShowSeats` in [ShowAvailability.jsx](../frontend/src/components/ShowAvailability.jsx).
   **Hint:** keep the `role="status"` element so screen readers still announce the change, and keep the count copy for the non-zero case.
   **Verify:** rebuild the frontend, then `docker compose -f .\docker-compose.yml -p cineseat-practice exec frontend npm test`, then observe the operator panel in the browser.
   **Expected:** a clear sold-out message appears only at zero available seats; existing tests (including "links to operator sections at /admin/ and reads availability for the chosen show" in [admin.test.jsx](../frontend/src/pages/admin.test.jsx)) stay green; an owner-added test covers the new copy.

3. **Restyle the primary button using only design tokens.**
   **Goal:** change the site's primary action look without touching any component.
   **Source:** the tokens in [tokens.css](../frontend/src/styles/tokens.css), consumed by [global.css](../frontend/src/styles/global.css).
   **Hint:** the README's "Try a small change" section recommends exactly this file; edit a token value, not a component's inline style.
   **Verify:** rebuild the frontend first (`docker compose -f .\docker-compose.yml -p cineseat-practice up --build -d --wait frontend`), so the container carries your edit, then `docker compose -f .\docker-compose.yml -p cineseat-practice exec frontend npm run build`, then refresh the browser.
   **Expected:** the build succeeds, the button's appearance changes site-wide, and `docker compose -f .\docker-compose.yml -p cineseat-practice exec frontend npm test` still passes (Vitest runs with `css: true` per [vite.config.js](../frontend/vite.config.js)).

4. **Pin one missing keyboard assertion on the seat map.**
   **Goal:** the seat map's keyboard behaviour is tested but not exhaustively — find one untested guarantee and add an owner-added test for it.
   **Source:** [SeatMap.jsx](../frontend/src/components/SeatMap.jsx) and its existing tests in [SeatMap.test.jsx](../frontend/src/components/SeatMap.test.jsx) ("toggles available seats and ignores unavailable ones", "moves focus with arrow keys and Home/End, with one seat in the tab order", "reports selected seats with aria-pressed").
   **Hint:** walk the seat map in the browser first — Tab, arrows, Home/End, Enter/Space — and look for anything the existing three tests do not assert, for example whether the seat-limit notice raised in [SeatMapPage.jsx](../frontend/src/pages/SeatMapPage.jsx) (near line 81) reaches the `aria-live` status region further down the page.
   **Verify:** `docker compose -f .\docker-compose.yml -p cineseat-practice exec frontend npm test`, plus a keyboard-only pass in the browser.
   **Expected:** your new assertion passes against the real component (if it does not, you have found a genuine accessibility gap — report it, do not force the test green); the three existing SeatMap tests pass unchanged.

5. **Test the held-to-expired transition, not just the expired state.**
   **Goal:** an owner-added test for a booking that first renders as a **live hold** and then crosses `expires_at` while the page is open — do the controls flip to the expired state without a refetch?
   **Source:** `effectiveBookingStatus` in [booking.js](../frontend/src/lib/booking.js), the countdown in [useServerCountdown.js](../frontend/src/app/useServerCountdown.js), and [BookingPage.jsx](../frontend/src/pages/BookingPage.jsx).
   **Hint:** the countdown is anchored to `server_time` plus elapsed monotonic time, so a test can supply a `server_time` just *before* `expires_at` and let the tick (250 ms by default) cross the boundary; note that the existing tests already cover a booking that *starts* expired — "shows an expired hold with a link to choose seats again" in [customer-flow.test.jsx](../frontend/src/pages/customer-flow.test.jsx) — so yours must be a transition, not a restatement.
   **Verify:** `docker compose -f .\docker-compose.yml -p cineseat-practice exec frontend npm test`.
   **Expected (honest):** either the page updates on its own and your assertion passes, or it does not and your test exposes a real gap — both outcomes are valid practice results; report which one you got and what you would do about it.

### Django and REST

6. **Pin the API's remaining error shapes with tests, then tour them live.**
   **Goal:** write owner-added tests for the error cases the suite does not currently pin — a wrong method against the holds endpoint (405 `method_not_allowed`) and the fact that `seat_ids` appears in an error body **only** on allocation conflicts.
   **Source:** the `@endpoint` decorator and `error()` builder in [api.py](../backend/config/api.py), the routing in [urls.py](../backend/config/urls.py), and the error-code policy in [contracts.md](contracts.md).
   **Hint:** add your cases to `BookingApiTests` in [bookings/tests.py](../backend/bookings/tests.py), next to `test_validation_missing_resources_and_conflicts`; a `self.client.get` against the holds path needs no body.
   **Verify:** rebuild the backend, then `docker compose -f .\docker-compose.yml -p cineseat-practice exec backend python manage.py test bookings`, then take the live tour with `Invoke-RestMethod` against http://127.0.0.1:8018 (empty `seat_ids` for `invalid_seats`, a bogus show id for `show_not_found`, a `GET` on the holds path for `method_not_allowed`).
   **Expected:** your new tests pass; every error body you tour is JSON with `code` and `message`, and `seat_ids` shows up only where your conflict test says it should.

7. **Extend the health endpoint, updating the test that pins it.**
   **Goal:** add `"time_zone"` to the `/api/health/` success response — and learn what happens when an existing test asserts an exact response body.
   **Source:** `HealthView` in [views.py](../backend/config/views.py) and the timezone setting in [settings.py](../backend/config/settings.py).
   **Hint:** the existing tests in [config/tests.py](../backend/config/tests.py) assert exact bodies: `HealthDatabaseTests.test_ready_when_postgresql_responds` expects `{"status": "ok", "database": "ok"}` and **must be updated by you**; `HealthUnavailableTests.test_unavailable_when_database_cannot_be_reached` should keep passing unchanged.
   **Verify:** rebuild the backend, then `docker compose -f .\docker-compose.yml -p cineseat-practice exec backend python manage.py test config`, then `Invoke-RestMethod http://127.0.0.1:8018/api/health/`.
   **Expected:** the updated existing test and the untouched unavailable test both pass; the health output includes the new field against the practice database.

8. **Add `created_at` to booking responses — against a pinned contract test.**
   **Goal:** expose when a booking was created in the booking JSON, discovering the contract test that locks the response shape.
   **Source:** `booking_json()` in [api.py](../backend/config/api.py).
   **Hint:** the existing test `test_hold_replay_expiry_confirm_lookup_and_cancel_history` in [bookings/tests.py](../backend/bookings/tests.py) asserts the exact key set of a booking response — find the `set(body)` comparison and update it for the new key.
   **Verify:** rebuild the backend, then `docker compose -f .\docker-compose.yml -p cineseat-practice exec backend python manage.py test bookings`, then hold a practice seat with `Invoke-RestMethod` and inspect the response.
   **Expected:** the updated existing test passes, every other booking test passes unchanged, and the new `created_at` field carries an ISO 8601 timestamp.

9. **Write table-driven tests for phone normalization.**
   **Goal:** pin down exactly which phone inputs `normalize_phone` accepts, with owner-added tests.
   **Source:** `normalize_phone` in [services.py](../backend/bookings/services.py).
   **Hint:** call the function directly in a test with `subTest` over a table of inputs — plain ten-digit Indian numbers, ones with spaces, dots, or parentheses, a leading zero, a leading `91`, an explicit `+91`, and an international number; then decide which of your expectations were wrong.
   **Verify:** rebuild the backend, then `docker compose -f .\docker-compose.yml -p cineseat-practice exec backend python manage.py test bookings`.
   **Expected:** your new tests document the real behaviour; existing tests that lean on normalization (`test_hold_replay_expiry_confirm_lookup_and_cancel_history` uses both `9876543210` and `+919876543210`) keep passing untouched.

### Booking lifecycle and concurrency

10. **Predict each race, then extend the set with your own three-way race.**
    **Goal:** first write down a predicted outcome for each existing race test, run them one by one and compare; then add an owner-added test for a case the suite does not have — three overlapping threads (for example seat sets A+B, B+C, and A+C) submitting simultaneously.
    **Source:** `BookingConcurrencyTests` and its `race` helper in [bookings/tests.py](../backend/bookings/tests.py) — six examples from the class's eight test methods: `test_overlapping_reversed_ids_all_or_nothing`, `test_identical_key_overlap_replays`, `test_disjoint_same_key_unique_arbitration`, `test_expired_pointer_reclaimed_without_old_booking_lock`, `test_partial_write_rollback`, and `test_simultaneous_confirm_and_cancel`.
    **Hint:** for your three-way test, think about which thread can win and what the other two must observe; reuse the `race` helper's barrier pattern with three workers.
    **Verify (example for one existing test; then your new one):** `docker compose -f .\docker-compose.yml -p cineseat-practice exec backend python manage.py test bookings.tests.BookingConcurrencyTests.test_overlapping_reversed_ids_all_or_nothing`, and finally the whole class: `docker compose -f .\docker-compose.yml -p cineseat-practice exec backend python manage.py test bookings.tests.BookingConcurrencyTests`.
    **Expected:** each existing test passes and matches your prediction; your three-way test passes with exactly one committed hold and all-or-nothing rows; no thread leaves a partial write.

11. **Race the same key on the same seat list in the same order.**
    **Goal:** an owner-added test for the one same-key race the suite does not isolate: two threads submitting the identical seat list, in the identical order, with the identical request ID, simultaneously.
    **Source:** the `race` helper in `BookingConcurrencyTests` ([bookings/tests.py](../backend/bookings/tests.py)).
    **Hint:** the existing `test_identical_key_overlap_replays` reverses the order and `test_disjoint_same_key_unique_arbitration` uses disjoint seats — yours differs; expect the replay path in `create_hold` to decide the outcome.
    **Verify:** `docker compose -f .\docker-compose.yml -p cineseat-practice exec backend python manage.py test bookings`.
    **Expected:** both threads return the same booking, exactly one observes `created=True`, and only one `Booking` row exists; the two existing same-key tests keep passing unchanged.

12. **Race a cancellation against a fresh hold.**
    **Goal:** an owner-added test — call it `test_cancel_racing_fresh_hold` — where one thread cancels a live hold while another simultaneously places a new hold on one of the same seats.
    **Source:** `cancel_booking` and `create_hold` in [services.py](../backend/bookings/services.py); the guard that matters is the `current_booking=locked` filter on the pointer-clearing update.
    **Hint:** write down the acceptable end states *before* running: the seat ends up either on the new hold or on nobody, and the cancelled booking must never clear a pointer it no longer owns — the existing `test_cancelled_hold_does_not_clear_replacement` and `test_cancelled_confirmed_retry_preserves_later_allocation` show the sequential versions of this guarantee.
    **Verify:** after writing your test, run it directly — `docker compose -f .\docker-compose.yml -p cineseat-practice exec backend python manage.py test bookings.tests.BookingConcurrencyTests.test_cancel_racing_fresh_hold` — and then the whole existing class: `docker compose -f .\docker-compose.yml -p cineseat-practice exec backend python manage.py test bookings.tests.BookingConcurrencyTests`.
    **Expected:** every run ends in an acceptable state; no run leaves a torn pointer; the existing tests pass unchanged.

13. **Write a deterministic regression test for the post-lock replay recheck.**
    **Goal:** an owner-added test that would catch the removal of the second request-key lookup in `create_hold` — the recheck after `_locked_seats()` — without modifying any production source.
    **Source:** the post-lock replay recheck in [services.py](../backend/bookings/services.py), and the lock-blocking pattern already used by `test_expired_pointer_reclaimed_without_old_booking_lock` in [bookings/tests.py](../backend/bookings/tests.py).
    **Hint:** the test is deterministic only if the worker's *first* replay lookup finds nothing — so start the worker before the booking exists. In the main thread, open an outer `transaction.atomic()`, lock the seats, launch the worker, and create the same-key booking by calling `create_hold` itself from inside that outer block, so the `Booking`, its `BookingSeat` rows, and the seat pointers are created consistently and stay uncommitted; before exiting the outer block, reuse the existing helper that observes blocked PostgreSQL queries (see `wait_for_pg_lock` in the same test class) to confirm the worker is genuinely waiting on the seat lock. Then exit the outer transaction: the commit releases the lock, and the worker must return the committed booking as a replay instead of raising.
    **Verify:** `docker compose -f .\docker-compose.yml -p cineseat-practice exec backend python manage.py test bookings.tests.BookingConcurrencyTests` (your test lives in that class).
    **Expected:** your test passes deterministically against the unmodified practice code — it is a regression guard, not a source change, so there is nothing to restore afterwards.

### Integration and debugging

14. **Run the customer journey on fixture data from a host dev server, and extend the fixtures.**
    **Goal:** develop against fixtures without the backend, and pin one more fixture behaviour with an owner-added test.
    **Source:** `API_MODE` in [config.js](../frontend/src/config.js) (opt-in via `VITE_API_MODE`), the fixture API in [fixtures.js](../frontend/src/api/fixtures.js), and its tests in [fixtures.test.js](../frontend/src/api/fixtures.test.js).
    **Hint:** Compose does **not** forward `VITE_API_MODE` from the host into the frontend container, so run Vite on the host instead: `npm.cmd --prefix frontend ci` once if `frontend\node_modules` is missing, then set `$env:VITE_API_MODE = "fixtures"` and run `npm.cmd --prefix frontend run dev -- --port 5189`, browsing http://127.0.0.1:5189/ — the practice backend can stay stopped. Pick a fixture behaviour not yet covered (browse [fixtures.test.js](../frontend/src/api/fixtures.test.js) first) and add a test for it in the practice worktree.
    **Verify:** with the host dev server running, walk the browser journey at http://127.0.0.1:5189/ — theatre → show → seats → hold → confirm → cancel → lookup. Then run `npm.cmd --prefix frontend test` in another PowerShell window, or stop the dev server with Ctrl+C after the journey and run it in the same window — the tests run on the host checkout, independently of the containers, which can stay stopped.
    **Expected:** the full journey works against fixture data with no backend running; your new fixture test passes; the existing fixture tests ("builds the demo seed with two theatres, inventory, and a lookup history", "surfaces transient failures and succeeds on retry") keep passing. The checked-in E2E script is never run here — it belongs to a dedicated isolated QA stack ([tests/e2e/README.md](../tests/e2e/README.md)).

15. **Pin the transient-hold retry UI, then fight over a seat in two browsers.**
    **Goal:** add an owner-added test that a transient 503 during a hold renders the retryable error notice with its retry action; then observe the flagship conflict behaviour live.
    **Source:** the `isTransient` branch of `holdSeats` in [SeatMapPage.jsx](../frontend/src/pages/SeatMapPage.jsx) (around lines 126–132), `ApiError` in [client.js](../frontend/src/api/client.js), and the seat-conflict branch a few lines above it.
    **Hint:** for the test, mock the API client's `createHold` to reject with a 503-shaped `ApiError` and assert the notice offers the retry button; for the live part, open the same show's seat map in two browser windows, select the same seat, and click **Hold** in both nearly simultaneously.
    **Verify:** `docker compose -f .\docker-compose.yml -p cineseat-practice exec frontend npm test` for the new test; for the live fight, `docker compose -f .\docker-compose.yml -p cineseat-practice ps` (all healthy) plus the two browser windows.
    **Expected:** your transient-retry test passes and the existing tests — "reports taken seats, keeps the rest selected, and retries with a fresh request key" ([customer-flow.test.jsx](../frontend/src/pages/customer-flow.test.jsx)) and the countdown and modal tests — stay green; in the browsers, one window proceeds to its booking and the other shows the "Some seats were taken first" warning naming the taken seat's label. Finish by stopping the practice stack without removing its data.

16. **Replace shared artwork and verify the QR.**

    **Goal** — prove the catalogue and the ticket carry the correct data through the browser.

    1. In your isolated practice stack, create two future showtimes with the same movie title. Save a poster and a banner for the movie, and save a theatre image. Load the schedule and home page to verify their display.
    2. Replace only the banner. Check that both shows return the new `banner_url`, keep the original `poster_url`, and agree on `movie_id`. Drop a text file renamed to `.png` onto the banner dropzone and check that the slot shows its inline error and the last valid banner remains visible.
    3. Confirm a booking and scan the QR with a reader. Compare the decoded text to the full reference printed next to the QR. Use the original phone to find the booking and cancel it before showtime.
    4. Run `docker compose -f .\docker-compose.yml -p cineseat-practice up -d --force-recreate --no-deps backend`. Wait for `/api/health/`, then retrieve the images through the frontend again. The database stores the file associations, and the media volume stores the image bytes.

    **Discuss** — identify where title normalization, image validation, file storage, and booking confirmation happen. Explain why the QR payload is sufficient to copy the reference and what a separate admission-verification workflow would require.

## Final submission checklist

Before anything leaves your machine, walk this list:

- [ ] **Scope.** Check the eight-seat cap, the one-hall-per-theatre layout, compatible booking endpoints, optional artwork, and the ticket QR. Compare the QR text to the full reference.
- [ ] **Docs complete and in place.** `README.md` at the root; the decision record at the canonical root `DECISIONS.md` (with the old `docs/DECISIONS.md` path left as a one-link stub), including the AI-use disclosure and evidence in its section 11; `docs/CODE_WALKTHROUGH.md`, `docs/contracts.md`, and `docs/INTERVIEW_PRACTICE.md` present and accurate.
- [ ] **Clean local main.** `git -C <YOUR-CINESEAT-CHECKOUT> status --porcelain=v1` is empty; the practice worktree and its stack are clearly separated from the submission tree.
- [ ] **Startup and URLs.** From a clean checkout, `docker compose up --build` works with no environment file, and the URLs answer: http://127.0.0.1:5173/ (customer site), http://127.0.0.1:5173/lookup, http://127.0.0.1:5173/admin/, and health at http://127.0.0.1:8000/api/health/ and through the proxy. The browser tab shows the ticket-mark favicon with no console errors.
- [ ] **PostgreSQL and media evidence.** `docker compose exec backend python manage.py test` includes the concurrency and image tests. `docker compose exec backend python manage.py showmigrations` reports everything applied. Uploaded artwork is still available after recreating the backend container.
- [ ] **Frontend and browser evidence.** `docker compose exec frontend npm test` and `docker compose exec frontend npm run build` are green; a manual hold → confirm → cancel → lookup journey has been demonstrated or recorded.
- [ ] **End-to-end evidence, if included, comes from the dedicated isolated QA stack only** — never from the practice or Desktop stacks; see [tests/e2e/README.md](../tests/e2e/README.md).
- [ ] **Nothing included that should not be.** No secrets (the checked-in `.env.example` is fine; any real-credential `.env` is excluded), no local database volumes or PostgreSQL data files, no `node_modules` or build outputs, no generated assets that were not meant for submission, and no practice-worktree leftovers.
- [ ] **Permission before sharing or publishing.** Nothing from this repository is shared or published without the owner's explicit approval.
