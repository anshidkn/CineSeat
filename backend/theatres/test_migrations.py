import uuid
from datetime import timedelta

from django.db import connection
from django.db.migrations.executor import MigrationExecutor
from django.test import TransactionTestCase
from django.utils import timezone


class ArtworkMigrationTests(TransactionTestCase):
    def test_upgrade_preserves_titles_inventory_and_booking_history(self):
        before = [("theatres", "0002_seat_positive_seat_row_seat_positive_seat_column"), ("bookings", "0001_initial")]
        executor = MigrationExecutor(connection)
        latest = executor.loader.graph.leaf_nodes()
        self.addCleanup(lambda: MigrationExecutor(connection).migrate(latest))
        executor.migrate(before)
        apps = executor.loader.project_state(before).apps
        theatre = apps.get_model("theatres", "Theatre").objects.create(name="Existing Hall", slug="existing")
        seat = apps.get_model("theatres", "Seat").objects.create(theatre=theatre, row=1, column=1, label="A1")
        now = timezone.now()
        titles = ["  Straße   Café ", "STRASSE\tCafe\u0301", "Another Film"]
        shows = [apps.get_model("theatres", "Show").objects.create(
            movie_title=title, theatre=theatre, starts_at=now + timedelta(hours=i)
        ) for i, title in enumerate(titles)]
        booking = apps.get_model("bookings", "Booking").objects.create(
            show=shows[0], client_request_id=uuid.uuid4(), status="held", created_at=now, expires_at=now + timedelta(minutes=5)
        )
        inventory = apps.get_model("bookings", "ShowSeat").objects.create(show=shows[0], seat=seat, current_booking=booking)
        allocation = apps.get_model("bookings", "BookingSeat").objects.create(booking=booking, show_seat=inventory)
        executor = MigrationExecutor(connection)
        executor.migrate(latest)
        apps = executor.loader.project_state(latest).apps
        rows = list(apps.get_model("theatres", "Show").objects.order_by("pk").values_list("pk", "movie_title", "movie_id"))
        self.assertEqual([(pk, title) for pk, title, _ in rows], [(s.pk, s.movie_title) for s in shows])
        self.assertEqual(rows[0][2], rows[1][2])
        self.assertNotEqual(rows[0][2], rows[2][2])
        self.assertEqual(apps.get_model("theatres", "Movie").objects.count(), 2)
        upgraded = apps.get_model("bookings", "BookingSeat").objects.select_related("booking", "show_seat").get(pk=allocation.pk)
        self.assertEqual((upgraded.booking.reference, upgraded.booking.show_id), (booking.reference, shows[0].pk))
        self.assertEqual((upgraded.show_seat.pk, upgraded.show_seat.seat_id, upgraded.show_seat.current_booking_id),
                         (inventory.pk, seat.pk, booking.pk))
