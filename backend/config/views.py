from django.db import DatabaseError, connection
from django.core.files.storage import default_storage
from django.http import FileResponse, Http404
from django.views.decorators.http import require_safe
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from theatres.models import Movie, Theatre


@require_safe
def serve_artwork(request, owner, pk, field, filename):
    name = f"artwork/{owner}/{pk}/{field}/{filename}"
    model = Movie if owner == "movie" else Theatre
    allowed = ("poster", "banner") if owner == "movie" else ("image",)
    if field not in allowed or not model.objects.filter(pk=pk, **{field: name}).exists():
        raise Http404
    try:
        file = default_storage.open(name, "rb")
    except FileNotFoundError:
        raise Http404
    types = {"jpg": "image/jpeg", "png": "image/png", "webp": "image/webp"}
    response = FileResponse(file, content_type=types[filename.rsplit(".", 1)[1]])
    # Preserve original artwork (including animation and colour profiles). Serve
    # it only with the decoded type, without sniffing or active document content.
    response["Content-Security-Policy"] = "default-src 'none'; sandbox"
    response["X-Content-Type-Options"] = "nosniff"
    return response


class HealthView(APIView):
    def get(self, request):
        try:
            with connection.cursor() as cursor:
                cursor.execute("SELECT 1")
        except DatabaseError:
            return Response(
                {"status": "unavailable", "database": "unavailable"},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        return Response({"status": "ok", "database": "ok"})
