from django.core.management import call_command
from django.test import TestCase

from bookings.models import ShowSeat
from theatres.models import Seat, Show, Theatre


class DemoSeedTests(TestCase):
    def test_seed_is_idempotent_with_distinct_layouts_and_shows(self):
        call_command("seed_demo")
        first = (Theatre.objects.count(), Seat.objects.count(), Show.objects.count(), ShowSeat.objects.count())
        call_command("seed_demo")
        self.assertEqual(first, (2, 39, 2, 39))
        self.assertEqual((Theatre.objects.count(), Seat.objects.count(), Show.objects.count(), ShowSeat.objects.count()), first)
        self.assertEqual(set(Seat.objects.values_list("theatre__slug", flat=True)), {"lotus", "marigold"})
