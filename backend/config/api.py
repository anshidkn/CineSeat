import uuid
from datetime import datetime, timedelta
from functools import wraps

from django.db import DatabaseError, IntegrityError
from django.utils.dateparse import parse_datetime
from rest_framework.decorators import api_view, authentication_classes, parser_classes, permission_classes
from rest_framework.exceptions import ParseError
from rest_framework.parsers import JSONParser
from rest_framework.response import Response

from bookings.models import Booking, ShowSeat
from bookings.services import (
    BookingError, cancel_booking, confirm_booking, create_hold, database_now,
    effective_status, normalize_phone,
)
from theatres.artwork import InvalidArtwork, read_uploads, replace_artwork
from theatres.models import Movie, Show, Theatre


def error(code, message, status, seat_ids=None):
    body = {"code": code, "message": message}
    if seat_ids is not None:
        body["seat_ids"] = seat_ids
    return Response(body, status=status)


def endpoint(fn):
    @api_view(["GET", "POST", "PUT", "PATCH", "DELETE"])
    @authentication_classes([])
    @permission_classes([])
    @parser_classes([JSONParser])
    @wraps(fn)
    def wrapped(request, *args, **kwargs):
        try:
            return fn(request, *args, **kwargs)
        except BookingError as exc:
            return error(exc.code, exc.message, exc.status, exc.seat_ids)
        except ParseError:
            return error("invalid_json", "Request body must be valid JSON.", 400)
        except DatabaseError:
            return error("database_unavailable", "The database is temporarily unavailable.", 503)
    return wrapped


def payload(request):
    value = request.data if request.body else {}
    if not isinstance(value, dict):
        raise BookingError("invalid_json", "Request body must be a JSON object.", 400)
    return value


def require_method(request, method):
    if request.method != method:
        raise BookingError("method_not_allowed", "Method not allowed.", 405)


def uuid_value(value, field):
    try:
        return uuid.UUID(value)
    except (ValueError, TypeError, AttributeError):
        raise BookingError("invalid_" + field, field + " must be a UUID.", 400)


def show_or_404(pk):
    show = Show.objects.select_related("theatre", "movie").filter(pk=pk).first()
    if show is None:
        raise BookingError("show_not_found", "Show not found.", 404)
    return show


def booking_or_404(reference):
    try:
        key = uuid.UUID(str(reference))
    except ValueError:
        raise BookingError("booking_not_found", "Booking not found.", 404)
    booking = Booking.objects.select_related("show__theatre", "show__movie").filter(reference=key).first()
    if booking is None:
        raise BookingError("booking_not_found", "Booking not found.", 404)
    return booking


def artwork_url(file):
    return file.url if file else None


def theatre_json(theatre):
    return {"id": theatre.pk, "slug": theatre.slug, "name": theatre.name, "image_url": artwork_url(theatre.image)}


def show_json(show, now):
    return {
        "id": show.pk, "theatre_id": show.theatre_id,
        "theatre_name": show.theatre.name, "movie_title": show.movie_title,
        "movie_id": show.movie_id, "poster_url": artwork_url(show.movie.poster),
        "banner_url": artwork_url(show.movie.banner), "theatre_image_url": artwork_url(show.theatre.image),
        "starts_at": show.starts_at.isoformat(),
        "is_bookable": show.starts_at - now >= timedelta(minutes=5),
    }


def booking_json(booking, now=None):
    now = now or database_now()
    allocations = booking.allocations.select_related("show_seat__seat").order_by("show_seat_id")
    return {
        "reference": str(booking.reference), "status": effective_status(booking, now),
        "show": show_json(booking.show, now),
        "seats": [{"id": item.show_seat_id, "label": item.show_seat.seat.label} for item in allocations],
        "expires_at": booking.expires_at.isoformat(), "server_time": now.isoformat(),
        "confirmed_at": booking.confirmed_at.isoformat() if booking.confirmed_at else None,
        "cancelled_at": booking.cancelled_at.isoformat() if booking.cancelled_at else None,
    }


@endpoint
def theatres(request):
    require_method(request, "GET")
    return Response({"theatres": [theatre_json(theatre) for theatre in Theatre.objects.order_by("pk")]})


@endpoint
def theatre_shows(request, theatre_id):
    require_method(request, "GET")
    if not Theatre.objects.filter(pk=theatre_id).exists():
        raise BookingError("theatre_not_found", "Theatre not found.", 404)
    now = database_now()
    shows = Show.objects.filter(theatre_id=theatre_id).select_related("theatre", "movie").order_by("starts_at", "pk")
    return Response({"shows": [show_json(show, now) for show in shows]})


@endpoint
def seat_map(request, show_id):
    require_method(request, "GET")
    show = show_or_404(show_id)
    now = database_now()
    seats = list(ShowSeat.objects.filter(show=show).select_related("seat", "current_booking").order_by("seat__row", "seat__column"))
    return Response({
        "show_id": show.pk, "server_time": now.isoformat(),
        "is_bookable": show.starts_at - now >= timedelta(minutes=5),
        "seats": [{
            "id": seat.pk, "label": seat.seat.label, "row": seat.seat.row,
            "column": seat.seat.column,
            "status": "booked" if seat.current_booking and seat.current_booking.status == Booking.CONFIRMED
            else "held" if seat.current_booking and effective_status(seat.current_booking, now) == Booking.HELD
            else "available",
        } for seat in seats],
    })


@endpoint
def holds(request, show_id):
    require_method(request, "POST")
    show = show_or_404(show_id)
    body = payload(request)
    ids = body.get("seat_ids")
    if not isinstance(ids, list) or not 1 <= len(ids) <= 8 or any(type(i) is not int or i <= 0 for i in ids) or len(set(ids)) != len(ids):
        raise BookingError("invalid_seats", "Choose one to eight distinct seat IDs.", 400)
    request_id = uuid_value(body.get("request_id"), "request_id")
    booking, created = create_hold(show, ids, request_id)
    return Response(booking_json(booking), status=201 if created else 200)


@endpoint
def booking_detail(request, reference):
    require_method(request, "GET")
    return Response(booking_json(booking_or_404(reference)))


@endpoint
def confirm(request, reference):
    require_method(request, "POST")
    booking = booking_or_404(reference)
    body = payload(request)
    name = body.get("name")
    if not isinstance(name, str) or not 1 <= len(name.strip()) <= 120:
        raise BookingError("invalid_name", "A name is required.", 400)
    phone = normalize_phone(body.get("phone"))
    return Response(booking_json(confirm_booking(booking, name.strip(), phone)))


@endpoint
def lookup(request):
    require_method(request, "POST")
    phone = normalize_phone(payload(request).get("phone"))
    now = database_now()
    bookings = Booking.objects.filter(phone=phone, status__in=[Booking.CONFIRMED, Booking.CANCELLED]).select_related("show__theatre", "show__movie").order_by("-created_at", "-pk")
    return Response({"bookings": [booking_json(booking, now) for booking in bookings]})


@endpoint
def cancel(request, reference):
    require_method(request, "POST")
    booking = booking_or_404(reference)
    body = payload(request)
    phone = normalize_phone(body["phone"]) if "phone" in body else None
    return Response(booking_json(cancel_booking(booking, phone)))


@endpoint
def operator_shows(request):
    if request.method == "GET":
        now = database_now()
        shows = Show.objects.filter(starts_at__gt=now).select_related("theatre", "movie").order_by("starts_at", "pk")
        return Response({"shows": [show_json(show, now) for show in shows]})
    require_method(request, "POST")
    body = payload(request)
    theatre_id = body.get("theatre_id")
    if type(theatre_id) is not int or theatre_id <= 0:
        raise BookingError("invalid_theatre", "theatre_id must be a positive integer.", 400)
    theatre = Theatre.objects.filter(pk=theatre_id).first()
    if theatre is None:
        raise BookingError("theatre_not_found", "Theatre not found.", 404)
    title = body.get("movie_title")
    if not isinstance(title, str) or not 1 <= len(title.strip()) <= 200:
        raise BookingError("invalid_movie_title", "movie_title is required.", 400)
    try:
        starts_at = parse_datetime(body.get("starts_at")) if isinstance(body.get("starts_at"), str) else None
    except ValueError:
        starts_at = None
    if starts_at is None or starts_at.utcoffset() is None:
        raise BookingError("invalid_starts_at", "starts_at needs an ISO 8601 offset.", 400)
    if starts_at <= database_now():
        raise BookingError("invalid_starts_at", "Show start must be in the future.", 400)
    try:
        show = Show.create_with_inventory(theatre=theatre, movie_title=title.strip(), starts_at=starts_at)
    except IntegrityError:
        raise BookingError("show_conflict", "A show already starts at this theatre and time.")
    return Response(show_json(show, database_now()), status=201)


def patch_artwork(request, model, pk, fields):
    require_method(request, "PATCH")
    if not model.objects.filter(pk=pk).exists():
        raise model.DoesNotExist
    try:
        return replace_artwork(model, pk, read_uploads(request, fields))
    except InvalidArtwork as exc:
        raise BookingError("invalid_artwork", str(exc), 400) from exc
    except OSError as exc:
        raise BookingError("storage_unavailable", "Artwork storage is temporarily unavailable.", 503) from exc


@endpoint
def movie_artwork(request, movie_id):
    try:
        movie = patch_artwork(request, Movie, movie_id, ("poster", "banner"))
    except Movie.DoesNotExist:
        return error("movie_not_found", "Movie not found.", 404)
    return Response({"id": movie.pk, "poster_url": artwork_url(movie.poster), "banner_url": artwork_url(movie.banner)})


@endpoint
def theatre_artwork(request, theatre_id):
    try:
        theatre = patch_artwork(request, Theatre, theatre_id, ("image",))
    except Theatre.DoesNotExist:
        return error("theatre_not_found", "Theatre not found.", 404)
    return Response(theatre_json(theatre))
