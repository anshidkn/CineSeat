from django.urls import path

from config.views import HealthView
from config import api


urlpatterns = [
    path("api/health/", HealthView.as_view(), name="health"),
    path("api/theatres/", api.theatres),
    path("api/theatres/<int:theatre_id>/shows/", api.theatre_shows),
    path("api/shows/<int:show_id>/seats/", api.seat_map),
    path("api/shows/<int:show_id>/holds/", api.holds),
    path("api/bookings/lookup/", api.lookup),
    path("api/bookings/<str:reference>/", api.booking_detail),
    path("api/bookings/<str:reference>/confirm/", api.confirm),
    path("api/bookings/<str:reference>/cancel/", api.cancel),
    path("api/operator/shows/", api.operator_shows),
]
