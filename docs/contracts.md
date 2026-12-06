# CineSeat database and API contract

This contract describes the next implementation milestone. The foundation implements the readiness API and registers the two domain apps.

## Database ownership

| App | Table | Fields and invariants |
|---|---|---|
| `theatres` | `Theatre` | Integer ID, unique slug and display name. One fixed hall per theatre. |
| `theatres` | `Seat` | Integer ID, theatre FK, label, and positive row and column positions. Labels and coordinates are unique within a theatre. |
| `theatres` | `Show` | Integer ID, theatre FK, movie title, and timezone-aware start. Unique theatre and start time. |
| `bookings` | `ShowSeat` | Integer ID, show FK, physical seat FK, and nullable `current_booking_id`. Unique show and physical seat. Show creation takes an inventory snapshot from the fixed theatre layout in the same transaction. |
| `bookings` | `Booking` | Server-generated UUID reference, show FK, client request UUID, persisted status, creation and expiry times, confirmation and cancellation times, and nullable customer name and canonical phone. Unique show and client request UUID. Index for phone lookup. Contact fields are required on confirmation. |
| `bookings` | `BookingSeat` | Integer ID, booking FK and show-seat FK. Unique booking and show-seat pair. The relationship is retained for expired and cancelled bookings. |

Use protected catalogue references and preserve published shows and their inventory. The booking service validates that allocated inventory belongs to the same show as the booking, and that a current booking has a corresponding historical allocation. The service is the sole writer for booking state. Show creation validates theatre membership and builds inventory atomically. Demo seeding will use the same path for two theatres with different layouts and seeded shows.

## Booking transactions

Use PostgreSQL's default Read Committed isolation. In each write, materialize a query equivalent to `ShowSeat.objects.filter(...).order_by("pk").select_for_update(of=("self",))` inside `transaction.atomic()`. Ascending **ShowSeat primary-key** order applies to all actions, regardless of click order. Lock the whole requested or original seat set before locking or changing an existing Booking row. Read and validate current state after acquiring locks. Treat the show schedule and original BookingSeat set as immutable after creation. Keep external work and response construction outside the lock.

- **Hold.** Validate the complete set. Evaluate expiry against one database wall-clock sample taken after acquiring the seat locks. Create the booking and its history rows, then set the current pointer on each selected seat within the transaction. A conflicting seat rejects the entire set. A due hold can be replaced on the requested seats without writing to the old booking or locking its other seats.
- **Read.** A confirmed current booking makes a seat booked. A held current booking makes it held while `expires_at > now`. Everything else is available. An expired request reads as `expired` even if the stored status is still `held`. Availability requires neither a sweep nor a background service.
- **Confirm.** Lock the original seats in ascending order, then lock and reread the booking. Require a live hold and matching current pointers for every seat. Confirm all seats together. At equality with `expires_at`, the hold has expired.
- **Cancel.** Use the same lock order. Save cancellation and clear the current pointers still owned by that booking. Keep all `BookingSeat` rows. An expired booking cannot release seats a new hold already owns.
- **Retry.** Recheck the request key after acquiring the seat locks so a waiting repeat request can return the committed hold. The unique `(show_id, client_request_id)` constraint also arbitrates same-key calls involving disjoint seat sets. After a uniqueness race, roll back before reading the winner. Replay the original booking for the same set and return a conflict for a different set. Confirmation can be replayed with the same details. Cancellation can be repeated with the original phone proof when applicable.

The single current pointer on a unique inventory row is the live allocation. Historical rows can overlap after reuse by design. The main failure cases are out-of-order locks, writes that bypass the service, and requests that check expiry before waiting for a lock. Test two independent PostgreSQL connections with overlapping seats, reversed input order, disjoint seats in the same show, confirm versus cancel/reclaim, same-key retries, and rollback after a partial write.

## HTTP contract

Use JSON under `/api/`. Times are ISO 8601 with an offset. The UI presents show times in `Asia/Kolkata`. A show summary has `id`, `theatre_id`, `theatre_name`, `movie_title`, `starts_at`, and `is_bookable`. Booking responses have `reference`, `status`, `show` (a show summary), `seats` (objects with `id` and `label`), `expires_at`, `server_time`, `confirmed_at`, and `cancelled_at`. The two transition timestamps are nullable. Seat IDs submitted by the customer refer to **ShowSeat IDs**. Customer names and phone numbers are omitted from public booking responses.

| Method and path | Request | Success |
|---|---|---|
| `GET /api/health/` | Empty | Implemented. `200` with `{"status":"ok","database":"ok"}` or `503` with both fields set to `"unavailable"`. |
| `GET /api/theatres/` | Empty | `200` with `theatres`, each with `id`, `slug`, and `name`. |
| `GET /api/theatres/{id}/shows/` | Empty | `200` with `shows` containing show summaries. |
| `GET /api/shows/{id}/seats/` | Empty | `200` with `show_id`, `server_time`, `is_bookable`, and `seats`. Each seat has `id`, `label`, `row`, `column`, and `status` of `available`, `held`, or `booked`. |
| `POST /api/shows/{id}/holds/` | `{"seat_ids":[10,11],"request_id":"<client UUID>"}` | `201` with a held booking and `expires_at` and `server_time`, or `200` for a replay. |
| `GET /api/bookings/{reference}/` | Empty | `200` with the current booking, including effective expiry. |
| `POST /api/bookings/{reference}/confirm/` | `{"name":"Asha Rao","phone":"+919876543210"}` | `200` with the confirmed booking. |
| `POST /api/bookings/lookup/` | `{"phone":"+919876543210"}` | `200` with `bookings`, including an empty list for an unmatched number. |
| `POST /api/bookings/{reference}/cancel/` | Empty object for a live hold. `{"phone":"+919876543210"}` for confirmed booking cancellation. | `200` with the cancelled booking. |
| `GET /api/operator/shows/` | Empty | `200` with `shows` containing upcoming show summaries for the React operator panel. |
| `POST /api/operator/shows/` | `{"theatre_id":1,"movie_title":"Example Film","starts_at":"2026-12-06T18:30:00+05:30"}` | `201` with the show summary after its inventory commits. |

Use `400` for invalid fields or seat IDs, `404` for missing resources, `409` for allocation or state conflicts, `410` when the action requires a live hold and it has expired, and `503` for transient database or lock failures. Return a machine-readable `code` and readable `message`, plus `seat_ids` on allocation conflicts. Never return a partial success for a multi-seat write.

The React operator panel at `/admin/` and its GET and POST API endpoints are intentionally open for the local assignment. Keep the published services on loopback. Anyone with access to those endpoints can schedule shows. Phone lookup reports confirmed bookings and cancelled booking history, newest first. Anyone who knows the phone number can look up those bookings and cancel eligible ones.

The implementation accepts 1–8 distinct seats, including non-adjacent seats, and cancels the whole booking at once. A new five-minute hold requires at least five minutes until showtime. Confirmation must arrive before expiry and confirmed bookings can be cancelled before showtime. A fresh hold uses a new request ID. The server normalizes plain ten-digit India phone numbers with `+91` and also accepts explicit international numbers. The schedule rejects duplicate start times in the same theatre. Show durations and overlapping intervals are outside the current schema.

## Parallel implementation

- **Codex backend** can own both Django apps' models, migrations, seeding, transaction service, serializers and PostgreSQL race tests.
- **OpenCode frontend** can own the customer routes, seat map, checkout, lookup and the separate operator panel against fixtures that match the contract.
- **Integration and QA** can own browser journeys and Compose verification as the API becomes available. Route, field and error changes should be agreed before either side changes the contract. Keep one owner for Django migrations and lock ordering.
