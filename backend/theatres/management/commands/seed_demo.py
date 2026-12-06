from datetime import datetime, time, timedelta

from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils import timezone

from theatres.models import Seat, Show, Theatre


DEMO = (
    ("lotus", "Lotus Cinema", 3, 5, "The Lantern Trail", time(18, 30)),
    ("marigold", "Marigold Screens", 4, 6, "Monsoon Letters", time(20, 30)),
)


class Command(BaseCommand):
    help = "Create or reuse the local demo theatres, seats, and tomorrow's shows."

    def handle(self, *args, **options):
        tomorrow = timezone.localdate() + timedelta(days=1)
        with transaction.atomic():
            for slug, name, rows, columns, title, at in DEMO:
                theatre, _ = Theatre.objects.get_or_create(slug=slug, defaults={"name": name})
                for row in range(1, rows + 1):
                    for column in range(1, columns + 1):
                        Seat.objects.get_or_create(
                            theatre=theatre, row=row, column=column,
                            defaults={"label": f"{chr(64 + row)}{column}"},
                        )
                start = timezone.make_aware(datetime.combine(tomorrow, at), timezone.get_current_timezone())
                if not Show.objects.filter(theatre=theatre, starts_at=start).exists():
                    Show.create_with_inventory(theatre=theatre, movie_title=title, starts_at=start)
        self.stdout.write(self.style.SUCCESS("Demo catalogue ready"))
