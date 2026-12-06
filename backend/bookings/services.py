import re
from datetime import timedelta

from django.db import IntegrityError, connection, transaction

from bookings.models import Booking, BookingSeat, ShowSeat


HOLD_DURATION = timedelta(minutes=5)


class BookingError(Exception):
    def __init__(self, code, message, status=409, seat_ids=None):
        super().__init__(message)
        self.code, self.message, self.status, self.seat_ids = code, message, status, seat_ids


def database_now():
    with connection.cursor() as cursor:
        cursor.execute("SELECT clock_timestamp()")
        return cursor.fetchone()[0]


def normalize_phone(value):
    if not isinstance(value, str):
        raise BookingError("invalid_phone", "A phone number is required.", 400)
    compact = re.sub(r"[\s().-]", "", value)
    if re.fullmatch(r"[6-9]\d{9}", compact):
        compact = "+91" + compact
    elif re.fullmatch(r"0[6-9]\d{9}", compact):
        compact = "+91" + compact[1:]
    elif re.fullmatch(r"91[6-9]\d{9}", compact):
        compact = "+" + compact
    if not re.fullmatch(r"\+[1-9]\d{7,14}", compact):
        raise BookingError("invalid_phone", "Enter a valid phone number with country code.", 400)
    return compact


def effective_status(booking, now):
    if booking.status == Booking.HELD and booking.expires_at <= now:
        return "expired"
    return booking.status


def booking_seat_ids(booking):
    return set(BookingSeat.objects.filter(booking=booking).values_list("show_seat_id", flat=True))


def _locked_seats(show_id, seat_ids):
    return list(
        ShowSeat.objects.filter(show_id=show_id, pk__in=seat_ids)
        .order_by("pk")
        .select_for_update(of=("self",))
    )


def _check_replay(existing, seat_ids):
    if booking_seat_ids(existing) != set(seat_ids):
        raise BookingError("request_conflict", "This request ID was used for different seats.")
    return existing


def create_hold(show, seat_ids, request_id):
    existing = Booking.objects.filter(show=show, client_request_id=request_id).first()
    if existing:
        return _check_replay(existing, seat_ids), False
    try:
        with transaction.atomic():
            seats = _locked_seats(show.pk, seat_ids)
            if len(seats) != len(seat_ids):
                raise BookingError("invalid_seats", "Seat IDs must belong to this show.", 400)
            existing = Booking.objects.filter(show=show, client_request_id=request_id).first()
            if existing:
                return _check_replay(existing, seat_ids), False
            now = database_now()
            if show.starts_at - now < HOLD_DURATION:
                raise BookingError("show_closed", "New holds close five minutes before showtime.")
            current = Booking.objects.in_bulk(
                [seat.current_booking_id for seat in seats if seat.current_booking_id]
            )
            conflicts = [
                seat.pk for seat in seats
                if seat.current_booking_id and (
                    (holder := current.get(seat.current_booking_id)) is None
                    or effective_status(holder, now) in (Booking.HELD, Booking.CONFIRMED)
                )
            ]
            if conflicts:
                raise BookingError("seats_unavailable", "One or more seats are unavailable.", seat_ids=conflicts)
            booking = Booking.objects.create(
                show=show, client_request_id=request_id, status=Booking.HELD,
                created_at=now, expires_at=now + HOLD_DURATION,
            )
            BookingSeat.objects.bulk_create(
                [BookingSeat(booking=booking, show_seat=seat) for seat in seats]
            )
            ShowSeat.objects.filter(pk__in=[seat.pk for seat in seats]).update(current_booking=booking)
            return booking, True
    except IntegrityError:
        # The atomic block has rolled back. The unique key also arbitrates disjoint seats.
        winner = Booking.objects.filter(show=show, client_request_id=request_id).first()
        if winner:
            return _check_replay(winner, seat_ids), False
        raise


def _lock_original_seats(booking):
    ids = sorted(booking_seat_ids(booking))
    seats = _locked_seats(booking.show_id, ids)
    if len(seats) != len(ids):
        raise BookingError("inventory_invalid", "Booking inventory is incomplete.")
    return seats


def confirm_booking(booking, name, phone):
    with transaction.atomic():
        seats = _lock_original_seats(booking)
        locked = Booking.objects.select_for_update(of=("self",)).get(pk=booking.pk)
        now = database_now()
        if locked.status == Booking.CONFIRMED:
            if locked.customer_name == name and locked.phone == phone:
                return locked
            raise BookingError("confirmation_conflict", "This booking was confirmed with different details.")
        if effective_status(locked, now) == "expired":
            raise BookingError("hold_expired", "This hold has expired.", 410)
        if locked.status != Booking.HELD:
            raise BookingError("invalid_transition", "Only a live hold can be confirmed.")
        if locked.show.starts_at <= now or any(seat.current_booking_id != locked.pk for seat in seats):
            raise BookingError("hold_unavailable", "The hold no longer owns all seats.")
        locked.status, locked.confirmed_at = Booking.CONFIRMED, now
        locked.customer_name, locked.phone = name, phone
        locked.save(update_fields=["status", "confirmed_at", "customer_name", "phone"])
        return locked


def cancel_booking(booking, phone=None):
    with transaction.atomic():
        seats = _lock_original_seats(booking)
        locked = Booking.objects.select_for_update(of=("self",)).get(pk=booking.pk)
        now = database_now()
        if locked.status == Booking.CANCELLED:
            if locked.confirmed_at and phone is None:
                raise BookingError("invalid_phone", "A phone number is required.", 400)
            if locked.confirmed_at and locked.phone != phone:
                raise BookingError("phone_mismatch", "The phone number does not match this booking.")
            return locked
        if effective_status(locked, now) == "expired":
            raise BookingError("hold_expired", "This hold has expired.", 410)
        if locked.status == Booking.CONFIRMED:
            if phone is None:
                raise BookingError("invalid_phone", "A phone number is required.", 400)
            if locked.phone != phone:
                raise BookingError("phone_mismatch", "The phone number does not match this booking.")
            if locked.show.starts_at <= now:
                raise BookingError("show_started", "The show has started.")
        locked.status, locked.cancelled_at = Booking.CANCELLED, now
        locked.save(update_fields=["status", "cancelled_at"])
        ShowSeat.objects.filter(pk__in=[seat.pk for seat in seats], current_booking=locked).update(current_booking=None)
        return locked
