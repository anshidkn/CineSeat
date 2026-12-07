from django.core.exceptions import ValidationError
from django.db import models, transaction

from theatres.identity import movie_key_v1


class Movie(models.Model):
    title_key = models.CharField(max_length=64, unique=True)
    poster = models.FileField(blank=True)
    banner = models.FileField(blank=True)


class Theatre(models.Model):
    slug = models.SlugField(unique=True)
    name = models.CharField(max_length=120)
    image = models.FileField(blank=True)

    def __str__(self):
        return self.name


class Seat(models.Model):
    theatre = models.ForeignKey(Theatre, on_delete=models.PROTECT, related_name="seats")
    label = models.CharField(max_length=12)
    row = models.PositiveSmallIntegerField()
    column = models.PositiveSmallIntegerField()

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["theatre", "label"], name="unique_theatre_seat_label"),
            models.UniqueConstraint(fields=["theatre", "row", "column"], name="unique_theatre_seat_position"),
            models.CheckConstraint(condition=models.Q(row__gt=0), name="positive_seat_row"),
            models.CheckConstraint(condition=models.Q(column__gt=0), name="positive_seat_column"),
        ]


class Show(models.Model):
    movie = models.ForeignKey(Movie, on_delete=models.PROTECT, related_name="shows")
    theatre = models.ForeignKey(Theatre, on_delete=models.PROTECT, related_name="shows")
    movie_title = models.CharField(max_length=200)
    starts_at = models.DateTimeField()

    class Meta:
        constraints = [models.UniqueConstraint(fields=["theatre", "starts_at"], name="unique_theatre_show_start")]

    def clean(self):
        if self.starts_at and self.starts_at.utcoffset() is None:
            raise ValidationError({"starts_at": "An offset is required."})

    @classmethod
    def create_with_inventory(cls, *, theatre, movie_title, starts_at):
        from bookings.models import ShowSeat

        with transaction.atomic():
            movie, _ = Movie.objects.get_or_create(title_key=movie_key_v1(movie_title))
            show = cls.objects.create(theatre=theatre, movie=movie, movie_title=movie_title, starts_at=starts_at)
            ShowSeat.objects.bulk_create(
                [ShowSeat(show=show, seat=seat) for seat in Seat.objects.filter(theatre=theatre).order_by("pk")]
            )
            return show
