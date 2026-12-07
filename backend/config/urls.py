from django.urls import path, re_path

from config.views import HealthView, serve_artwork
from config import api
from theatres.artwork import FILENAME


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
    path("api/operator/movies/<int:movie_id>/artwork/", api.movie_artwork),
    path("api/operator/theatres/<int:theatre_id>/artwork/", api.theatre_artwork),
    re_path(r"^media/artwork/(?P<owner>movie|theatre)/(?P<pk>[1-9][0-9]{0,18})/"
            rf"(?P<field>poster|banner|image)/(?P<filename>{FILENAME})\Z", serve_artwork),
]
