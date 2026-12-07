# CineSeat Interview Practice

A hands-on practice guide for the CineSeat codebase, with an honest record of how the project was built, fifteen progressive exercises, a safe way to run a practice stack, and a final submission checklist. Companion reading: [CODE_WALKTHROUGH.md](CODE_WALKTHROUGH.md) (the code tour) and the [decision record](../DECISIONS.md).

## Honest AI-use record

This project was built with AI assistance, and the record is stated plainly:

- **Codex** helped lead the work, implement and refine the UI, and coordinated review and integration.
- **OpenCode Go GLM-5.3 (Default)** authored the documentation: [CODE_WALKTHROUGH.md](CODE_WALKTHROUGH.md), the [decision record](../DECISIONS.md), and this practice guide.
- **AGY Gemini 4 Hydrogen (High)** patched the frontend.
- **OpenCode Go GLM-5.3-Flash** independently checked the release.
- The **owner** supplied the requirements, references, and approvals throughout.

No claim in this guide is invented; every file, test, and line reference was checked against the repository.

## Genuine mistakes, caught and corrected

Two real corrections happened during the work, recorded here because they are good interview material.

**The five-minute cutoff was first documented backwards.** An early documentation draft taught that a hold placed with *exactly* five minutes of lead before showtime was rejected. Reading the actual comparison — `show.starts_at - now < HOLD_DURATION` at [services.py](../backend/bookings/services.py) line 76, a strict less-than — shows the opposite: exactly five minutes of lead **is allowed**; only less than five minutes is refused. The corrected explanation and a deterministic, controlled-time exercise landed in a follow-up commit, and QA checked the revised docs.

**`getShow` once masked catalogue failures.** An early version of the client's `getShow` walked the per-theatre show lists in a way that could falsely report `show_not_found` when another theatre's list failed (for example with a 503 or a network `TypeError`). The released version uses `Promise.allSettled`, returns a match from any successful list, and when no match is found but part of the catalogue could not be loaded, it preserves the underlying error and prefers retryable failures. Only a fully loaded catalogue with no match produces `show_not_found`. The behaviour is pinned by tests in [client.test.js](../frontend/src/api/client.test.js) ("returns a matching show even when another theatre list fails with 503 or 404", "propagates theatre catalogue failure without masking the ApiError"). A documentation bullet written from the pre-fix tree was corrected against the released code.

## Setting up a practice environment (safe PowerShell)

Practice must never touch your main checkout or its data. These commands create a **sibling worktree** from your local Desktop main, put the practice stack on separate ports under a separate Compose project name, and stop it without removing data. Each `git` command is checked before the next step runs, so a failure never leaves you in a half-changed state.

```powershell
# 1. From your local Desktop main checkout, confirm it is clean before anything else.
git -C C:\Users\hp\Desktop\CineSeat status --porcelain=v1 --branch
if ($LASTEXITCODE -ne 0) { throw "git failed before any change; nothing was modified." }

# 2. Create the practice worktree on its own branch, as a sibling of the main checkout.
git -C C:\Users\hp\Desktop\CineSeat worktree add C:\Users\hp\Desktop\CineSeat-Practice -b interview-practice
if ($LASTEXITCODE -ne 0) { throw "Worktree creation failed; staying where you are." }

# 3. Only now switch directories.
Set-Location C:\Users\hp\Desktop\CineSeat-Practice

# 4. Give the practice stack its own loopback ports.
$env:BACKEND_PORT = "8018"
$env:FRONTEND_PORT = "5188"

# 5. Start the stack from THIS worktree's compose file, under its own project name.
docker compose -f .\docker-compose.yml -p cineseat-practice up --build -d
if ($LASTEXITCODE -ne 0) { throw "compose up failed; check Docker Engine is running." }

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
```

Because the project name is `cineseat-practice`, Compose creates `cineseat-practice_postgres-data` — a different volume from your main checkout's, so practice bookings never mix with the owner's data, and `stop` (never `down -v`) keeps the practice volume for next time. When you are finished with the worktree entirely, `docker compose -f .\docker-compose.yml -p cineseat-practice down` removes the containers (without `-v`, the volume survives) and `git worktree remove C:\Users\hp\Desktop\CineSeat-Practice` from the Desktop checkout removes the worktree — your call, done only when you no longer need it.

**Do not run the checked-in end-to-end script against the practice stack or the Desktop checkout.** It belongs to the assembled main stack; see [tests/e2e/README.md](../tests/e2e/README.md) for what it covers and how it is meant to be used.

All exercises below assume this practice environment (or a Django/Vitest run against practice data) and **use only practice data** — never the owner's database.

## Fifteen practical exercises

Fifteen numbered, distinct, progressive exercises. Each has a goal, the real source you work against (relative links from this file), a hint, verification commands, and the observation you should expect. No solutions are provided, and none of these are needed for the release: they are practice for you. **Existing tests** are named tests already in the repository — they must keep passing unless an exercise explicitly says otherwise; **owner-added tests** are tests you will write. Several exercises require you to change code *in the practice worktree only* and restore it afterwards.

### React, CSS, and accessibility

1. **Give the lookup page a document title.**
   **Goal:** every page should announce itself in the browser tab; the lookup page does not yet.
   **Source:** the `useDocumentTitle` hook in [useDocumentTitle.js](../frontend/src/app/useDocumentTitle.js), and the page that needs it, [LookupPage.jsx](../frontend/src/pages/LookupPage.jsx).
   **Hint:** other pages already call the hook — find one and copy the pattern; a title like "Find your booking" fits the page's purpose.
   **Verify:** `docker compose -f .\docker-compose.yml -p cineseat-practice exec frontend npm test`, then open http://127.0.0.1:5188/lookup in a browser.
   **Expected:** the tab shows your title; all existing tests (for example "validates the phone, lists confirmed and cancelled history newest first, and hides contact details" in [lookup.test.jsx](../frontend/src/pages/lookup.test.jsx)) still pass; your own owner-added assertion covers the new behaviour.

2. **Write a sold-out state for the availability panel.**
   **Goal:** the availability line in the operator panel should say something better than "0 of 40 seats available" when a show sells out.
   **Source:** the availability copy computed inside `ShowSeats` in [ShowAvailability.jsx](../frontend/src/components/ShowAvailability.jsx).
   **Hint:** keep the `role="status"` element so screen readers still announce the change, and keep the count copy for the non-zero case.
   **Verify:** browser observation on the practice stack, plus `npm test`.
   **Expected:** a clear sold-out message appears only at zero available seats; existing tests (including the availability checks in [admin.test.jsx](../frontend/src/pages/admin.test.jsx), such as "links to operator sections at /admin/ and reads availability for the chosen show") stay green; add an owner-added test for the new copy.

3. **Restyle the primary button using only design tokens.**
   **Goal:** change the site's primary action look without touching any component.
   **Source:** the tokens in [tokens.css](../frontend/src/styles/tokens.css), consumed by [global.css](../frontend/src/styles/global.css).
   **Hint:** the README's "Try a small change" section recommends exactly this file; edit a token value, not a component's inline style.
   **Verify:** `docker compose -f .\docker-compose.yml -p cineseat-practice exec frontend npm run build`, then refresh the browser.
   **Expected:** the build succeeds, the button's appearance changes site-wide, and `npm test` still passes (Vitest is configured with `css: true` in [vite.config.js](../frontend/vite.config.js) so component snapshots aren't broken by token changes).

4. **Audit the seat map's keyboard experience.**
   **Goal:** understand and verify every keyboard interaction on the seat map before an interview demo.
   **Source:** [SeatMap.jsx](../frontend/src/components/SeatMap.jsx), plus the live-region status in [SeatMapPage.jsx](../frontend/src/pages/SeatMapPage.jsx).
   **Hint:** the existing tests already pin the behaviour — "moves focus with arrow keys and Home/End, with one seat in the tab order" and "reports selected seats with aria-pressed" in [SeatMap.test.jsx](../frontend/src/components/SeatMap.test.jsx) — so your audit should confirm what they claim and look for anything they miss, such as whether the seat-limit notice (raised near line 81 of SeatMapPage) is announced by the `aria-live` region further down the page.
   **Verify:** keyboard-only walkthrough in the browser (Tab, arrows, Home/End, Enter/Space), then `npm test`.
   **Expected:** every available seat is reachable, unavailable seats are skipped or inert, selection is announced, and the existing SeatMap tests pass without edits.

5. **Pin the expired-booking UI with a test.**
   **Goal:** prove with an owner-added test that the booking page shows an expired hold as expired (no Confirm available) once the server's own timeline passes `expires_at`.
   **Source:** `effectiveBookingStatus` in [booking.js](../frontend/src/lib/booking.js), the `useServerCountdown` hook in [useServerCountdown.js](../frontend/src/app/useServerCountdown.js), and [BookingPage.jsx](../frontend/src/pages/BookingPage.jsx).
   **Hint:** the countdown is anchored to `server_time` and `performance.now()`, so a test can simply supply a `server_time` already past `expires_at` rather than waiting.
   **Verify:** `docker compose -f .\docker-compose.yml -p cineseat-practice exec frontend npm test`.
   **Expected:** your new test fails before the behaviour is confirmed and passes once the page correctly renders the expired state; the existing tests "anchors to server time and announces the final minute and expiry" and "does not go negative and marks the element expired" ([Countdown.test.jsx](../frontend/src/components/Countdown.test.jsx)) and "shows an expired hold with a link to choose seats again" ([customer-flow.test.jsx](../frontend/src/pages/customer-flow.test.jsx)) keep passing untouched.

### Django and REST

6. **Take the API error-code tour.**
   **Goal:** know every failure shape the API can return, by heart.
   **Source:** the `@endpoint` decorator and `error()` builder in [api.py](../backend/config/api.py), and the routing table in [urls.py](../backend/config/urls.py).
   **Hint:** the contract in [contracts.md](contracts.md) lists the status-code policy (`400` invalid, `404` missing, `409` conflict, `410` expired, `503` transient); produce each one against the practice stack with `Invoke-RestMethod` — for example an empty `seat_ids` list for `invalid_seats`, a bogus show id for `show_not_found`, and a `GET` against the holds path for `method_not_allowed`.
   **Verify:** each request from PowerShell against http://127.0.0.1:8018, plus the existing test `test_seat_map_states_and_transient_error` in [bookings/tests.py](../backend/bookings/tests.py) (run: `docker compose -f .\docker-compose.yml -p cineseat-practice exec backend python manage.py test bookings.tests.BookingApiTests.test_seat_map_states_and_transient_error`) to see the `503` path exercised with a patched database error.
   **Expected:** every error body is JSON with a `code` and `message`; `seat_ids` appears only on allocation conflicts; no code changes needed — this is observation.

7. **Extend the health endpoint, updating the test that pins it.**
   **Goal:** add `"time_zone"` to the `/api/health/` success response — and learn what happens when an existing test asserts an exact response body.
   **Source:** `HealthView` in [views.py](../backend/config/views.py) and the timezone setting in [settings.py](../backend/config/settings.py).
   **Hint:** the existing tests in [config/tests.py](../backend/config/tests.py) assert exact bodies: `HealthDatabaseTests.test_ready_when_postgresql_responds` expects `{"status": "ok", "database": "ok"}` and **must be updated by you**; `HealthUnavailableTests.test_unavailable_when_database_cannot_be_reached` should keep passing unchanged.
   **Verify:** `docker compose -f .\docker-compose.yml -p cineseat-practice exec backend python manage.py test config`, then `Invoke-RestMethod http://127.0.0.1:8018/api/health/`.
   **Expected:** the updated existing test and the untouched unavailable test both pass; the curl output includes the new field. This is practice data only — the practice stack's database.

8. **Add `created_at` to booking responses — against a pinned contract test.**
   **Goal:** expose when a booking was created in the booking JSON, discovering the contract test that locks the response shape.
   **Source:** `booking_json()` in [api.py](../backend/config/api.py).
   **Hint:** the existing test `test_hold_replay_expiry_confirm_lookup_and_cancel_history` in [bookings/tests.py](../backend/bookings/tests.py) asserts the exact key set of a booking response — find the `set(body)` comparison and update it for the new key.
   **Verify:** `docker compose -f .\docker-compose.yml -p cineseat-practice exec backend python manage.py test bookings`, then hold a practice seat with `Invoke-RestMethod` and inspect the response.
   **Expected:** the updated existing test passes, every other booking test passes unchanged, and the new `created_at` field carries an ISO 8601 timestamp.

9. **Write table-driven tests for phone normalization.**
   **Goal:** pin down exactly which phone inputs `normalize_phone` accepts, with owner-added tests.
   **Source:** `normalize_phone` in [services.py](../backend/bookings/services.py).
   **Hint:** call the function directly in a test with `subTest` over a table of inputs — plain ten-digit Indian numbers, ones with spaces, dots, or parentheses, a leading zero, a leading `91`, an explicit `+91`, and an international number; then decide which of your expectations were wrong.
   **Verify:** `docker compose -f .\docker-compose.yml -p cineseat-practice exec backend python manage.py test bookings`.
   **Expected:** your new tests document the real behaviour; existing tests that lean on normalization (`test_hold_replay_expiry_confirm_lookup_and_cancel_history` uses both `9876543210` and `+919876543210`) keep passing untouched.

### Booking lifecycle and concurrency

10. **Watch each race test run alone.**
    **Goal:** see the concurrency guarantees demonstrated one at a time, so you can speak about them concretely.
    **Source:** `BookingConcurrencyTests` in [bookings/tests.py](../backend/bookings/tests.py).
    **Hint:** run the existing tests individually and predict each outcome before it finishes: `test_overlapping_reversed_ids_all_or_nothing`, `test_identical_key_overlap_replays`, `test_disjoint_same_key_unique_arbitration`, `test_expired_pointer_reclaimed_without_old_booking_lock`, `test_partial_write_rollback`, and `test_simultaneous_confirm_and_cancel`.
    **Verify (example for one; repeat for each):** `docker compose -f .\docker-compose.yml -p cineseat-practice exec backend python manage.py test bookings.tests.BookingConcurrencyTests.test_overlapping_reversed_ids_all_or_nothing`.
    **Expected:** each existing test passes; note which takes longest and connect it to what it waits for (the two that sample expiry after waiting on a real lock are the instructive ones).

11. **Race the same key on the same seat list in the same order.**
    **Goal:** an owner-added test for the one same-key race the suite does not isolate: two threads submitting the identical seat list, in the identical order, with the identical request ID, simultaneously.
    **Source:** the `race` helper in `BookingConcurrencyTests` ([bookings/tests.py](../backend/bookings/tests.py)).
    **Hint:** the existing `test_identical_key_overlap_replays` reverses the order and `test_disjoint_same_key_unique_arbitration` uses disjoint seats — yours differs; expect the replay path in `create_hold` to decide the outcome.
    **Verify:** `docker compose -f .\docker-compose.yml -p cineseat-practice exec backend python manage.py test bookings`.
    **Expected:** your new test passes: both threads return the same booking, exactly one observes `created=True`, and only one `Booking` row exists; the two existing same-key tests keep passing unchanged.

12. **Race a cancellation against a fresh hold.**
    **Goal:** an owner-added test where one thread cancels a live hold while another simultaneously places a new hold on one of the same seats.
    **Source:** `cancel_booking` and `create_hold` in [services.py](../backend/bookings/services.py); the guard that matters is the `current_booking=locked` filter on the pointer-clearing update.
    **Hint:** write down the acceptable end states *before* running: the seat ends up either on the new hold or on nobody, and the cancelled booking must never clear a pointer it no longer owns — the existing `test_cancelled_hold_does_not_clear_replacement` and `test_cancelled_confirmed_retry_preserves_later_allocation` show the sequential versions of this guarantee.
    **Verify:** run your new test ten times in a loop (`1..10 | ForEach-Object { docker compose ... exec backend python manage.py test <your test> }`).
    **Expected:** every run ends in an acceptable state; no run leaves a torn pointer.

13. **Break a guard in the practice worktree and watch which test notices.**
    **Goal:** feel why a defensive recheck exists by temporarily removing it.
    **Source:** the post-lock replay recheck in `create_hold` ([services.py](../backend/bookings/services.py), the second lookup of the request key after `_locked_seats()`).
    **Hint:** delete only that recheck in the **practice worktree**, run `test_identical_key_overlap_replays` repeatedly, and observe flakiness — a race window, not a deterministic failure. This differs from the walkthrough's lock-order exercise: here the lock order is intact; only the replay arbitration is broken.
    **Verify:** `1..10 | ForEach-Object { docker compose -f .\docker-compose.yml -p cineseat-practice exec backend python manage.py test bookings.tests.BookingConcurrencyTests.test_identical_key_overlap_replays }`, then restore with `git checkout -- backend/bookings/services.py` **inside the practice worktree** and rerun to green.
    **Expected:** mixed pass/fail results with the guard removed, consistently green after restoring; your Desktop checkout is never touched.

### Integration and debugging

14. **Run the whole customer journey on fixture data, backend off.**
    **Goal:** develop and demo the frontend without a live API, using the built-in fixtures mode.
    **Source:** `API_MODE` in [config.js](../frontend/src/config.js) and the fixture API in [fixtures.js](../frontend/src/api/fixtures.js), already pinned by tests such as "builds the demo seed with two theatres, inventory, and a lookup history" and "surfaces transient failures and succeeds on retry" in [fixtures.test.js](../frontend/src/api/fixtures.test.js).
    **Hint:** the config comment explains the opt-in — set `VITE_API_MODE=fixtures` for the practice frontend container and restart it; the practice backend can stay stopped.
    **Verify:** `docker compose -f .\docker-compose.yml -p cineseat-practice exec frontend npm test`, then walk the browser journey: theatre → show → seats → hold → confirm → cancel → lookup, all on http://127.0.0.1:5188.
    **Expected:** the full journey works against fixture data with no backend running; the real API and its database are untouched. Remember: the checked-in E2E script is not run against the practice or Desktop stacks — see [tests/e2e/README.md](../tests/e2e/README.md).

15. **Two browsers fight over one seat.**
    **Goal:** observe the system's flagship behaviour live: two users, one seat, one winner.
    **Source:** `holdSeats` in [SeatMapPage.jsx](../frontend/src/pages/SeatMapPage.jsx) and `isSeatConflict` in [client.js](../frontend/src/api/client.js).
    **Hint:** open the same show's seat map in two browser windows side by side, select the same seat, and click **Hold** in both nearly simultaneously; the losing window should not crash — it should explain.
    **Verify:** browser observation, with `docker compose -f .\docker-compose.yml -p cineseat-practice ps` showing all three services healthy before you start.
    **Expected:** one window proceeds to its booking; the other shows the "Some seats were taken first" warning naming the taken seat's label and keeps any other selections — the same behaviour pinned by the existing test "reports taken seats, keeps the rest selected, and retries with a fresh request key" in [customer-flow.test.jsx](../frontend/src/pages/customer-flow.test.jsx). Finish by stopping the practice stack without removing its data.

## Final submission checklist

Before anything leaves your machine, walk this list:

- [ ] **Original scope intact.** The original brief's requirements are met; the eight-seat cap (1–8 distinct seats per booking), the existing API/model/booking semantics, and the one-hall-per-theatre layouts are unchanged; nothing outside the approved scope crept in.
- [ ] **Docs complete and in place.** `README.md` at the root; the decision record at the canonical root `DECISIONS.md` (with the old `docs/DECISIONS.md` path left as a one-link stub); `docs/CODE_WALKTHROUGH.md`, `docs/contracts.md`, and `docs/INTERVIEW_PRACTICE.md` present and accurate.
- [ ] **Clean local main.** `git -C C:\Users\hp\Desktop\CineSeat status --porcelain=v1` is empty; the practice worktree and its stack are either removed or clearly separated from the submission tree.
- [ ] **Startup and URLs.** From a clean checkout, `docker compose up --build` works with no environment file, and the URLs answer: http://127.0.0.1:5173/ (customer site), http://127.0.0.1:5173/lookup, http://127.0.0.1:5173/admin/, and health at http://127.0.0.1:8000/api/health/ and through the proxy.
- [ ] **PostgreSQL evidence.** `docker compose exec backend python manage.py test` is green, including the concurrency suites; `showmigrations` reports everything applied.
- [ ] **Frontend and browser evidence.** `docker compose exec frontend npm test` and `npm run build` are green; a manual hold → confirm → cancel → lookup journey has been demonstrated or recorded.
- [ ] **Nothing included that should not be.** No secrets (the checked-in `.env.example` is fine; any real-credential `.env` is excluded), no local database volumes or PostgreSQL data files, no `node_modules` or build outputs, no generated assets that were not meant for submission, and no practice-worktree leftovers.
- [ ] **Permission before sharing or publishing.** Nothing from this repository is shared or published without the owner's explicit approval.
