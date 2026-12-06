import json
import threading
import time
import uuid
from datetime import timedelta

from django.db import close_old_connections, connection, transaction
from django.test import TestCase, TransactionTestCase
from django.utils import timezone

from bookings.models import Booking, BookingSeat, ShowSeat
from bookings.services import BookingError, cancel_booking, confirm_booking, create_hold, database_now
from theatres.models import Seat, Show, Theatre


def catalogue():
    theatre = Theatre.objects.create(slug="test", name="Test Hall")
    for column in range(1, 5):
        Seat.objects.create(theatre=theatre, row=1, column=column, label=f"A{column}")
    show = Show.create_with_inventory(
        theatre=theatre, movie_title="Test Film", starts_at=timezone.now() + timedelta(hours=2)
    )
    return show, list(ShowSeat.objects.filter(show=show).order_by("pk"))


class BookingApiTests(TestCase):
    def setUp(self):
        self.show, self.seats = catalogue()

    def post(self, path, body):
        return self.client.post(path, json.dumps(body), content_type="application/json")

    def hold(self, ids=None, key=None):
        return self.post(f"/api/shows/{self.show.pk}/holds/", {
            "seat_ids": ids or [self.seats[0].pk], "request_id": str(key or uuid.uuid4())
        })

    def test_catalogue_map_and_open_operator(self):
        self.assertEqual(self.client.get("/api/theatres/").json()["theatres"][0]["slug"], "test")
        shows = self.client.get(f"/api/theatres/{self.show.theatre_id}/shows/").json()["shows"]
        self.assertEqual(shows[0]["theatre_name"], "Test Hall")
        self.assertTrue(shows[0]["is_bookable"])
        self.assertEqual(len(self.client.get(f"/api/shows/{self.show.pk}/seats/").json()["seats"]), 4)
        self.assertEqual(len(self.client.get("/api/operator/shows/").json()["shows"]), 1)
        response = self.post("/api/operator/shows/", {
            "theatre_id": self.show.theatre_id, "movie_title": "Another",
            "starts_at": (timezone.now() + timedelta(hours=3)).isoformat(),
        })
        self.assertEqual(response.status_code, 201)
        self.assertEqual(ShowSeat.objects.filter(show_id=response.json()["id"]).count(), 4)
        duplicate = self.post("/api/operator/shows/", {
            "theatre_id": self.show.theatre_id, "movie_title": "Duplicate",
            "starts_at": response.json()["starts_at"],
        })
        self.assertEqual(duplicate.status_code, 409)

    def test_hold_replay_expiry_confirm_lookup_and_cancel_history(self):
        key = uuid.uuid4()
        first = self.hold([self.seats[0].pk, self.seats[1].pk], key)
        self.assertEqual(first.status_code, 201)
        body = first.json()
        self.assertEqual(set(body), {"reference", "status", "show", "seats", "expires_at", "server_time", "confirmed_at", "cancelled_at"})
        self.assertEqual(self.hold([self.seats[1].pk, self.seats[0].pk], key).status_code, 200)
        ref = body["reference"]
        path = f"/api/bookings/{ref}/"
        self.assertEqual(self.client.get(path).json()["status"], "held")
        self.assertEqual(self.post(path + "confirm/", {"name": "Asha Rao", "phone": "9876543210"}).status_code, 200)
        self.assertEqual(self.post(path + "confirm/", {"name": "Asha Rao", "phone": "+919876543210"}).status_code, 200)
        self.assertEqual(self.post(path + "confirm/", {"name": "Other", "phone": "9876543210"}).status_code, 409)
        found = self.post("/api/bookings/lookup/", {"phone": "9876543210"}).json()["bookings"]
        self.assertEqual(found[0]["reference"], ref)
        self.assertNotIn("phone", found[0])
        self.assertEqual(self.post(path + "cancel/", {}).status_code, 400)
        self.assertEqual(self.post(path + "cancel/", {"phone": "9876543210"}).status_code, 200)
        self.assertEqual(self.post(path + "cancel/", {"phone": "+919876543210"}).status_code, 200)
        self.assertEqual(BookingSeat.objects.filter(booking__reference=ref).count(), 2)
        self.assertEqual(self.hold([self.seats[0].pk]).status_code, 201)

    def test_validation_missing_resources_and_conflicts(self):
        self.assertEqual(self.client.get("/api/shows/99999/seats/").status_code, 404)
        self.assertEqual(self.client.get("/api/theatres/99999/shows/").status_code, 404)
        self.assertEqual(self.client.get("/api/bookings/not-a-uuid/").status_code, 404)
        path = f"/api/shows/{self.show.pk}/holds/"
        for body in ({"seat_ids": []}, {"seat_ids": [1, 1]}, {"seat_ids": [True]}, {"seat_ids": [99999]}):
            self.assertEqual(self.post(path, {**body, "request_id": str(uuid.uuid4())}).status_code, 400)
        self.assertEqual(self.client.post(path, b"{", content_type="application/json").json()["code"], "invalid_json")
        key = uuid.uuid4()
        self.assertEqual(self.hold([self.seats[0].pk], key).status_code, 201)
        self.assertEqual(self.hold([self.seats[1].pk], key).json()["code"], "request_conflict")
        conflict = self.hold([self.seats[0].pk])
        self.assertEqual(conflict.status_code, 409)
        self.assertEqual(conflict.json()["seat_ids"], [self.seats[0].pk])
        malformed = self.post("/api/operator/shows/", {"theatre_id": self.show.theatre_id, "movie_title": "X", "starts_at": "2026-99-99T10:00:00+05:30"})
        self.assertEqual(malformed.status_code, 400)

    def test_expiry_and_cutoff(self):
        held = self.hold().json()
        Booking.objects.filter(reference=held["reference"]).update(expires_at=database_now() - timedelta(seconds=1))
        self.assertEqual(self.client.get(f"/api/bookings/{held['reference']}/").json()["status"], "expired")
        self.assertEqual(self.post(f"/api/bookings/{held['reference']}/confirm/", {"name": "Asha", "phone": "9876543210"}).status_code, 410)
        self.assertEqual(self.post(f"/api/bookings/{held['reference']}/cancel/", {}).status_code, 410)
        self.assertEqual(self.hold().status_code, 201)
        Show.objects.filter(pk=self.show.pk).update(starts_at=database_now() + timedelta(minutes=4))
        self.show.refresh_from_db()
        self.assertEqual(self.hold([self.seats[2].pk]).status_code, 409)

    def test_cancelled_hold_does_not_clear_replacement(self):
        first = self.hold().json()
        self.assertEqual(self.post(f"/api/bookings/{first['reference']}/cancel/", {}).status_code, 200)
        second = self.hold().json()
        self.assertEqual(self.post(f"/api/bookings/{first['reference']}/cancel/", {}).status_code, 200)
        self.seats[0].refresh_from_db()
        self.assertEqual(str(self.seats[0].current_booking.reference), second["reference"])

    def test_cancelled_confirmed_retry_preserves_later_allocation(self):
        first = self.hold().json()
        path = f"/api/bookings/{first['reference']}/"
        self.assertEqual(self.post(path + "confirm/", {"name": "Asha", "phone": "9876543210"}).status_code, 200)
        self.assertEqual(self.post(path + "cancel/", {"phone": "9876543210"}).status_code, 200)
        second = self.hold().json()
        self.assertEqual(self.post(path + "cancel/", {"phone": "+919876543210"}).status_code, 200)
        self.assertEqual(self.post(path + "cancel/", {"phone": "9876543211"}).status_code, 409)
        self.seats[0].refresh_from_db()
        self.assertEqual(str(self.seats[0].current_booking.reference), second["reference"])

    def test_confirmed_cancellation_closes_at_showtime(self):
        first = self.hold().json()
        path = f"/api/bookings/{first['reference']}/"
        self.assertEqual(self.post(path + "confirm/", {"name": "Asha", "phone": "9876543210"}).status_code, 200)
        Show.objects.filter(pk=self.show.pk).update(starts_at=database_now() - timedelta(seconds=1))
        response = self.post(path + "cancel/", {"phone": "9876543210"})
        self.assertEqual(response.status_code, 409)
        self.assertEqual(response.json()["code"], "show_started")

    def test_seat_map_states_and_transient_error(self):
        from unittest.mock import patch
        first = self.hold([self.seats[0].pk]).json()
        statuses = [seat["status"] for seat in self.client.get(f"/api/shows/{self.show.pk}/seats/").json()["seats"]]
        self.assertEqual(statuses, ["held", "available", "available", "available"])
        self.post(f"/api/bookings/{first['reference']}/confirm/", {"name": "Asha", "phone": "9876543210"})
        statuses = [seat["status"] for seat in self.client.get(f"/api/shows/{self.show.pk}/seats/").json()["seats"]]
        self.assertEqual(statuses[0], "booked")
        from django.db import OperationalError
        with patch("config.api.create_hold", side_effect=OperationalError("lock timeout")):
            self.assertEqual(self.hold([self.seats[1].pk]).status_code, 503)


class BookingConcurrencyTests(TransactionTestCase):
    reset_sequences = True

    def setUp(self):
        self.show, self.seats = catalogue()

    def race(self, first_ids, second_ids, same_key=False):
        barrier = threading.Barrier(3)
        result = [None, None]
        key = uuid.uuid4()

        def worker(index, ids, request_id):
            close_old_connections()
            try:
                barrier.wait(timeout=10)
                result[index] = create_hold(Show.objects.get(pk=self.show.pk), ids, request_id)
            except Exception as exc:
                result[index] = exc
            finally:
                connection.close()

        threads = [threading.Thread(target=worker, args=(i, ids, key if same_key else uuid.uuid4()))
                   for i, ids in enumerate((first_ids, second_ids))]
        for thread in threads:
            thread.start()
        barrier.wait(timeout=10)
        for thread in threads:
            thread.join(timeout=10)
            self.assertFalse(thread.is_alive())
        return result

    def test_overlapping_reversed_ids_all_or_nothing(self):
        ids = [seat.pk for seat in self.seats[:2]]
        results = self.race(ids, list(reversed(ids)))
        self.assertEqual(sum(isinstance(item, tuple) for item in results), 1)
        self.assertEqual(sum(isinstance(item, BookingError) for item in results), 1)
        self.assertEqual(BookingSeat.objects.count(), 2)

    def test_identical_key_overlap_replays(self):
        ids = [seat.pk for seat in self.seats[:2]]
        results = self.race(ids, list(reversed(ids)), same_key=True)
        self.assertTrue(all(isinstance(item, tuple) for item in results), results)
        self.assertEqual([item[1] for item in results].count(True), 1)
        self.assertEqual(results[0][0].pk, results[1][0].pk)

    def test_disjoint_same_key_unique_arbitration(self):
        results = self.race([self.seats[0].pk], [self.seats[1].pk], same_key=True)
        self.assertEqual(sum(isinstance(item, tuple) for item in results), 1)
        self.assertEqual(sum(isinstance(item, BookingError) and item.code == "request_conflict" for item in results), 1)
        self.assertEqual(Booking.objects.count(), 1)

    def test_expired_pointer_reclaimed_without_old_booking_lock(self):
        old, _ = create_hold(self.show, [seat.pk for seat in self.seats[:2]], uuid.uuid4())
        Booking.objects.filter(pk=old.pk).update(expires_at=database_now() - timedelta(seconds=1))
        result = []

        def reclaim():
            close_old_connections()
            try:
                result.append(create_hold(Show.objects.get(pk=self.show.pk), [self.seats[0].pk], uuid.uuid4()))
            finally:
                connection.close()

        with transaction.atomic():
            list(ShowSeat.objects.filter(pk=self.seats[1].pk).select_for_update(of=("self",)))
            worker = threading.Thread(target=reclaim)
            worker.start()
            worker.join(timeout=5)
            self.assertFalse(worker.is_alive(), "Reclaim waited for an unrelated seat")
        new, _ = result[0]
        self.assertEqual(ShowSeat.objects.get(pk=self.seats[0].pk).current_booking_id, new.pk)
        self.assertEqual(ShowSeat.objects.get(pk=self.seats[1].pk).current_booking_id, old.pk)
        self.assertEqual(BookingSeat.objects.filter(booking=old).count(), 2)
        with self.assertRaises(BookingError) as error:
            confirm_booking(old, "Asha", "+919876543210")
        self.assertEqual(error.exception.status, 410)

    def test_partial_write_rollback(self):
        from unittest.mock import patch

        with patch("bookings.services.BookingSeat.objects.bulk_create", side_effect=RuntimeError("late failure")):
            with self.assertRaises(RuntimeError):
                create_hold(self.show, [self.seats[0].pk], uuid.uuid4())
        self.assertEqual(Booking.objects.count(), 0)
        self.assertEqual(BookingSeat.objects.count(), 0)

    def wait_for_pg_lock(self, name, result):
        deadline = time.monotonic() + 5
        while time.monotonic() < deadline:
            with connection.cursor() as cursor:
                cursor.execute("SELECT pg_stat_clear_snapshot()")
                cursor.execute(
                    "SELECT count(*) FROM pg_stat_activity WHERE application_name = %s AND wait_event_type = 'Lock'",
                    [name],
                )
                if cursor.fetchone()[0]:
                    return
            time.sleep(0.02)
            if result:
                self.fail(f"Worker ended before waiting for the PostgreSQL row lock: {result!r}")
        self.fail("Worker never waited for the PostgreSQL row lock")

    def test_expiry_is_sampled_after_waiting_for_seat_lock(self):
        old, _ = create_hold(self.show, [self.seats[0].pk], uuid.uuid4())
        Booking.objects.filter(pk=old.pk).update(expires_at=database_now() + timedelta(seconds=1))
        name = "cineseat_expiry_waiter"
        result = []

        def reclaim():
            close_old_connections()
            try:
                with connection.cursor() as cursor:
                    cursor.execute("SELECT set_config('application_name', %s, false)", [name])
                result.append(create_hold(Show.objects.get(pk=self.show.pk), [self.seats[0].pk], uuid.uuid4()))
            except Exception as exc:
                result.append(exc)
            finally:
                connection.close()

        with transaction.atomic():
            list(ShowSeat.objects.filter(pk=self.seats[0].pk).select_for_update(of=("self",)))
            worker = threading.Thread(target=reclaim)
            worker.start()
            self.wait_for_pg_lock(name, result)
            time.sleep(1.1)
        worker.join(timeout=5)
        self.assertFalse(worker.is_alive())
        self.assertIsInstance(result[0], tuple, result)

    def test_confirm_rereads_expiry_after_waiting_for_seat_lock(self):
        booking, _ = create_hold(self.show, [self.seats[0].pk], uuid.uuid4())
        name = "cineseat_confirm_waiter"
        result = []

        def confirm():
            close_old_connections()
            try:
                with connection.cursor() as cursor:
                    cursor.execute("SELECT set_config('application_name', %s, false)", [name])
                result.append(confirm_booking(Booking.objects.get(pk=booking.pk), "Asha", "+919876543210"))
            except Exception as exc:
                result.append(exc)
            finally:
                connection.close()

        with transaction.atomic():
            list(ShowSeat.objects.filter(pk=self.seats[0].pk).select_for_update(of=("self",)))
            worker = threading.Thread(target=confirm)
            worker.start()
            self.wait_for_pg_lock(name, result)
            Booking.objects.filter(pk=booking.pk).update(expires_at=database_now() - timedelta(seconds=1))
        worker.join(timeout=5)
        self.assertFalse(worker.is_alive())
        self.assertIsInstance(result[0], BookingError)
        self.assertEqual(result[0].status, 410)

    def test_simultaneous_confirm_and_cancel(self):
        booking, _ = create_hold(self.show, [seat.pk for seat in self.seats[:2]], uuid.uuid4())
        barrier = threading.Barrier(3)
        result = []

        def transition(action):
            close_old_connections()
            try:
                barrier.wait(timeout=10)
                if action == "confirm":
                    result.append(confirm_booking(Booking.objects.get(pk=booking.pk), "Asha", "+919876543210"))
                else:
                    result.append(cancel_booking(Booking.objects.get(pk=booking.pk), "+919876543210"))
            except Exception as exc:
                result.append(exc)
            finally:
                connection.close()

        threads = [threading.Thread(target=transition, args=(action,)) for action in ("confirm", "cancel")]
        for thread in threads:
            thread.start()
        barrier.wait(timeout=10)
        for thread in threads:
            thread.join(timeout=10)
            self.assertFalse(thread.is_alive())
        booking.refresh_from_db()
        self.assertEqual(booking.status, Booking.CANCELLED)
        self.assertEqual(BookingSeat.objects.filter(booking=booking).count(), 2)
        self.assertFalse(ShowSeat.objects.filter(current_booking=booking).exists())
        self.assertTrue(all(isinstance(item, (Booking, BookingError)) for item in result), result)
