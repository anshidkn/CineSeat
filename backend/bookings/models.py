import uuid

from django.db import models

from theatres.models import Seat, Show


class Booking(models.Model):
    HELD = "held"
    CONFIRMED = "confirmed"
    CANCELLED = "cancelled"
    reference = models.UUIDField(default=uuid.uuid4, unique=True, editable=False)
    show = models.ForeignKey(Show, on_delete=models.PROTECT, related_name="bookings")
    client_request_id = models.UUIDField()
    status = models.CharField(max_length=12, choices=[(HELD, HELD), (CONFIRMED, CONFIRMED), (CANCELLED, CANCELLED)])
    created_at = models.DateTimeField()
    expires_at = models.DateTimeField()
    confirmed_at = models.DateTimeField(null=True, blank=True)
    cancelled_at = models.DateTimeField(null=True, blank=True)
    customer_name = models.CharField(max_length=120, null=True, blank=True)
    phone = models.CharField(max_length=16, null=True, blank=True, db_index=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["show", "client_request_id"], name="unique_show_request")]


class ShowSeat(models.Model):
    show = models.ForeignKey(Show, on_delete=models.PROTECT, related_name="inventory")
    seat = models.ForeignKey(Seat, on_delete=models.PROTECT)
    current_booking = models.ForeignKey(Booking, null=True, blank=True, on_delete=models.PROTECT, related_name="current_seats")

    class Meta:
        constraints = [models.UniqueConstraint(fields=["show", "seat"], name="unique_show_seat")]


class BookingSeat(models.Model):
    booking = models.ForeignKey(Booking, on_delete=models.PROTECT, related_name="allocations")
    show_seat = models.ForeignKey(ShowSeat, on_delete=models.PROTECT, related_name="history")

    class Meta:
        constraints = [models.UniqueConstraint(fields=["booking", "show_seat"], name="unique_booking_seat")]
