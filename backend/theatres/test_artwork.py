import io
import tempfile
import threading
import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from pathlib import Path
from unittest.mock import patch

from django.core.files.storage import default_storage
from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import OperationalError, connection
from django.test import TransactionTestCase, override_settings
from django.test.client import BOUNDARY, MULTIPART_CONTENT, encode_multipart
from django.utils import timezone
from PIL import Image

from theatres.artwork import MAX_BYTES
from theatres.models import Movie, Seat, Show, Theatre


def picture(fmt="PNG", size=(6, 4)):
    out = io.BytesIO()
    Image.new("RGB", size, "navy").save(out, format=fmt)
    return out.getvalue()


def file(data):
    return SimpleUploadedFile("operator-file.txt", data, content_type="text/plain")


class ArtworkTests(TransactionTestCase):
    def setUp(self):
        media = tempfile.TemporaryDirectory()
        self.addCleanup(media.cleanup)
        self.enterContext(override_settings(MEDIA_ROOT=media.name, DEBUG=False))
        self.media = Path(media.name)
        self.theatre = Theatre.objects.create(slug="test", name="Test Hall")
        Seat.objects.create(theatre=self.theatre, label="A1", row=1, column=1)
        self.show = Show.create_with_inventory(
            theatre=self.theatre, movie_title="Straße   Café", starts_at=timezone.now() + timedelta(hours=3)
        )
        self.movie_path = f"/api/operator/movies/{self.show.movie_id}/artwork/"
        self.theatre_path = f"/api/operator/theatres/{self.theatre.pk}/artwork/"

    def upload(self, path, **parts):
        return self.client.patch(path, encode_multipart(BOUNDARY, parts), content_type=MULTIPART_CONTENT)

    def files(self):
        return {p.relative_to(self.media).as_posix() for p in self.media.rglob("*") if p.is_file()}

    def test_upload_and_all_show_responses(self):
        self.assertIsNone(self.client.get("/api/theatres/").json()["theatres"][0]["image_url"])
        theatre_id = self.theatre.pk
        created = self.client.post("/api/operator/shows/", {
            "theatre_id": theatre_id, "movie_title": "  STRASSE\tCafe\u0301 ",
            "starts_at": (self.show.starts_at + timedelta(hours=1)).isoformat(),
        }, content_type="application/json")
        self.assertEqual(created.status_code, 201)
        show = created.json()
        self.assertEqual(show["movie_title"], "STRASSE\tCafe\u0301")
        self.assertEqual(show["movie_id"], self.show.movie_id)
        self.assertEqual([show[k] for k in ("poster_url", "banner_url", "theatre_image_url")], [None] * 3)
        jpg, webp, png = picture("JPEG"), picture("WEBP"), picture()
        art = self.upload(self.movie_path, poster=file(jpg), banner=file(webp)).json()
        theatre = self.upload(self.theatre_path, image=file(png)).json()
        self.assertEqual(set(art), {"id", "poster_url", "banner_url"})
        self.assertEqual(theatre, self.client.get("/api/theatres/").json()["theatres"][0])
        self.assertEqual(set(theatre), {"id", "name", "slug", "image_url"})
        for url, mime, data in [(art["poster_url"], "image/jpeg", jpg), (art["banner_url"], "image/webp", webp),
                                (theatre["image_url"], "image/png", png)]:
            response = self.client.get(url)
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response["Content-Type"], mime)
            self.assertEqual(response["X-Content-Type-Options"], "nosniff")
            self.assertEqual(b"".join(response.streaming_content), data)
        expected = {"movie_id": art["id"], "poster_url": art["poster_url"], "banner_url": art["banner_url"],
                    "theatre_image_url": theatre["image_url"]}
        for path in (f"/api/theatres/{theatre_id}/shows/", "/api/operator/shows/"):
            shows = self.client.get(path).json()["shows"]
            self.assertEqual(len(shows), 2)
            for item in shows:
                self.assertEqual({key: item[key] for key in expected}, expected)
        held = self.client.post(f"/api/shows/{self.show.pk}/holds/", {
            "seat_ids": [self.show.inventory.get().pk], "request_id": str(uuid.uuid4()),
        }, content_type="application/json").json()
        detail = f"/api/bookings/{held['reference']}/"
        phone = "+919876543210"
        confirmed = self.client.post(detail + "confirm/", {"name": "Test", "phone": phone}, content_type="application/json")
        found = self.client.post("/api/bookings/lookup/", {"phone": phone}, content_type="application/json")
        cancelled = self.client.post(detail + "cancel/", {"phone": phone}, content_type="application/json")
        for booking in (held, self.client.get(detail).json(), confirmed.json(), found.json()["bookings"][0], cancelled.json()):
            self.assertEqual({key: booking["show"][key] for key in expected}, expected)

    def test_successful_partial_replacement_and_controlled_media(self):
        original = self.upload(self.movie_path, poster=file(picture()), banner=file(picture())).json()
        updated = self.upload(self.movie_path, poster=file(picture("JPEG"))).json()
        self.assertEqual(updated["banner_url"], original["banner_url"])
        self.assertRegex(updated["poster_url"], rf"^/media/artwork/movie/{self.show.movie_id}/poster/[a-f0-9]{{32}}\.jpg$")
        self.assertEqual(self.files(), {updated[key].removeprefix("/media/") for key in ("poster_url", "banner_url")})
        self.assertEqual(self.client.get(original["poster_url"]).status_code, 404)
        for path in ("/media/", "/media/../../manage.py", updated["poster_url"].replace("/poster/", "/image/"),
                     updated["poster_url"].replace(".jpg", ".html")):
            self.assertEqual(self.client.get(path).status_code, 404)
        self.assertEqual(self.client.post(updated["poster_url"]).status_code, 405)

    def test_two_files_at_size_limit(self):
        png = picture().ljust(MAX_BYTES, b"\x00")
        response = self.upload(self.movie_path, poster=file(png), banner=file(png))
        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(self.files()), 2)

    def test_concurrent_partial_updates_preserve_both_slots(self):
        ready = threading.Barrier(2)

        def upload_one(field):
            try:
                ready.wait(timeout=10)
                body = encode_multipart(BOUNDARY, {field: file(picture())})
                response = self.client_class().patch(self.movie_path, body, content_type=MULTIPART_CONTENT)
                self.assertEqual(response.status_code, 200)
                return response.json()[f"{field}_url"]
            finally:
                connection.close()

        with ThreadPoolExecutor(max_workers=2) as pool:
            urls = list(pool.map(upload_one, ("poster", "banner")))
        movie = Movie.objects.get(pk=self.show.movie_id)
        self.assertEqual([movie.poster.url, movie.banner.url], urls)
        self.assertEqual(self.files(), {url.removeprefix("/media/") for url in urls})

    def test_replacement_does_not_delete_a_file_owned_by_another_slot(self):
        original = self.upload(self.movie_path, banner=file(picture())).json()
        copied = original["banner_url"].removeprefix("/media/")
        Movie.objects.filter(pk=self.show.movie_id).update(poster=copied)
        self.upload(self.movie_path, poster=file(picture("JPEG")))
        self.assertIn(copied, self.files())

    def test_invalid_upload_is_atomic(self):
        original = self.upload(self.movie_path, poster=file(picture()), banner=file(picture())).json()
        before = self.files()
        invalid = [
            {}, {"image": file(picture())}, {"poster": "text"}, {"banner": file(b"")},
            {"poster": [file(picture()), file(picture())]},
            {"poster": file(picture()), "banner": file(b"invalid")},
            {"poster": file(picture("GIF"))}, {"poster": file(picture("JPEG")[:-30])},
            {"poster": file(picture() + bytes(MAX_BYTES))}, {"poster": file(picture(size=(5000, 4001)))},
        ]
        for parts in invalid:
            with self.subTest(parts=list(parts)):
                response = self.upload(self.movie_path, **parts)
                self.assertEqual(response.status_code, 400)
                self.assertEqual(set(response.json()), {"code", "message"})
                self.assertEqual(self.files(), before)
                movie = Movie.objects.get(pk=self.show.movie_id)
                self.assertEqual([movie.poster.url, movie.banner.url], [original["poster_url"], original["banner_url"]])

    def test_malformed_parts_and_missing_owner(self):
        valid = encode_multipart(BOUNDARY, {"image": file(picture())})
        for body, content_type in [
            (valid, "application/json"), (valid, "multipart/form-data"),
            (valid[:-9], MULTIPART_CONTENT), (valid.replace(b'filename=', b'other='), MULTIPART_CONTENT),
            (valid.replace(b'form-data;', b'mixed;'), MULTIPART_CONTENT),
        ]:
            response = self.client.patch(self.theatre_path, body, content_type=content_type)
            self.assertEqual(response.status_code, 400)
            self.assertEqual(set(response.json()), {"code", "message"})
        for entity in ("movies", "theatres"):
            response = self.upload(f"/api/operator/{entity}/999999/artwork/", image=file(picture()))
            self.assertEqual(response.status_code, 404)
            self.assertEqual(set(response.json()), {"code", "message"})

    def test_failed_storage_or_database_preserves_committed_pair(self):
        original = self.upload(self.movie_path, poster=file(picture()), banner=file(picture())).json()
        before = self.files()
        save = default_storage.save

        def fail_second(name, content):
            actual = save(name, content)
            if "/banner/" in name:
                raise OSError("failed during second file write")
            return actual

        for failure in [patch.object(default_storage, "save", side_effect=fail_second),
                        patch.object(Movie, "save", side_effect=OperationalError("update failed"))]:
            with failure:
                response = self.upload(self.movie_path, poster=file(picture()), banner=file(picture()))
            self.assertEqual(response.status_code, 503)
            self.assertEqual(set(response.json()), {"code", "message"})
            movie = Movie.objects.get(pk=self.show.movie_id)
            self.assertEqual([movie.poster.url, movie.banner.url], [original["poster_url"], original["banner_url"]])
            self.assertEqual(self.files(), before)
