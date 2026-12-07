"""Validation and storage for the three operator-managed artwork slots."""

import io
import logging
import re
import struct
import uuid
import zlib
from email import policy
from email.parser import BytesParser

from django.core.files.base import ContentFile
from django.core.files.storage import default_storage
from django.db import transaction
from PIL import Image


MAX_BYTES = 5 * 1024 * 1024
MAX_PIXELS = 20_000_000
EXTENSIONS = {"JPEG": "jpg", "PNG": "png", "WEBP": "webp"}
FILENAME = r"[0-9a-f]{32}\.(?:jpg|png|webp)"
logger = logging.getLogger(__name__)


class InvalidArtwork(ValueError):
    pass


def validated_image(data):
    if not 0 < len(data) <= MAX_BYTES:
        raise InvalidArtwork("Each file must contain an image of at most 5 MiB.")
    try:
        with Image.open(io.BytesIO(data), formats=tuple(EXTENSIONS)) as img:
            ext = EXTENSIONS[img.format]
            if img.width * img.height > MAX_PIXELS:
                raise InvalidArtwork("Image exceeds the 20 megapixel limit.")
            img.verify()
        # verify() alone does not decode JPEGs or subsequent animation frames.
        with Image.open(io.BytesIO(data), formats=tuple(EXTENSIONS)) as img:
            pixels = 0
            for frame in range(getattr(img, "n_frames", 1)):
                img.seek(frame)
                pixels += img.width * img.height
                if pixels > MAX_PIXELS:
                    raise InvalidArtwork("Image exceeds the 20 megapixel limit across frames.")
                img.load()
    except InvalidArtwork:
        raise
    except (OSError, ValueError, SyntaxError, EOFError, OverflowError, struct.error, zlib.error,
            Image.DecompressionBombError) as exc:
        raise InvalidArtwork("File must be a decodable JPEG, PNG or WebP image.") from exc
    return ext, data


def read_uploads(request, fields):
    """Django's multipart parser skips nameless parts and can return completed files
    from an incomplete request. A PATCH must reject the entire upload in both cases.
    """
    content_type = request.content_type.partition(";")[0].strip().lower()
    boundary = request.content_params.get("boundary", "")
    if content_type != "multipart/form-data" or not re.fullmatch(r"[0-9A-Za-z'()+_,./:=? -]{1,70}", boundary):
        raise InvalidArtwork("Use multipart/form-data with a valid boundary.")
    limit = len(fields) * MAX_BYTES + 64 * 1024
    body = request.read(limit + 1)
    if len(body) > limit:
        raise InvalidArtwork("Artwork upload is too large.")
    delimiter = b"--" + boundary.encode("ascii")
    # Match complete delimiter lines. Binary image contents may contain the boundary text.
    parts = re.split(rb"(?:\A|\r\n)" + re.escape(delimiter) + rb"(?=\r\n|--(?:\r\n|\Z))",
                     body, maxsplit=len(fields) + 2)
    if parts[0] or len(parts) < 3 or parts[-1] not in (b"--", b"--\r\n") or len(parts) - 2 > len(fields):
        raise InvalidArtwork("Expected complete multipart file parts.")
    uploads = {}
    for part in parts[1:-1]:
        headers, separator, data = part[2:].partition(b"\r\n\r\n")
        if not separator or len(headers) > 8192:
            raise InvalidArtwork("Malformed artwork part.")
        try:
            message = BytesParser(policy=policy.default).parsebytes(headers + b"\r\n\r\n", headersonly=True)
            disposition = message["Content-Disposition"]
            if (message.defects or len(message.get_all("Content-Disposition", [])) != 1
                    or disposition.defects or disposition.content_disposition != "form-data"
                    or not message.get_filename() or message.get("Content-Transfer-Encoding")):
                raise InvalidArtwork("Expected a multipart file with a filename.")
            field = disposition.params.get("name")
        except (IndexError, KeyError, UnicodeError) as exc:
            raise InvalidArtwork("Malformed multipart headers.") from exc
        if field not in fields or field in uploads:
            raise InvalidArtwork("Unexpected or duplicate artwork field.")
        uploads[field] = validated_image(data)
    return uploads


def remove_file(name):
    try:
        default_storage.delete(name)
    except OSError:
        logger.exception("Could not remove artwork %s", name)


def replace_artwork(model, pk, uploads):
    staged = []
    try:
        with transaction.atomic(durable=True):
            owner = model.objects.select_for_update().get(pk=pk)
            for field, (ext, data) in uploads.items():
                prefix = f"artwork/{model._meta.model_name}/{pk}/{field}/"
                previous = getattr(owner, field).name
                name = f"{prefix}{uuid.uuid4().hex}.{ext}"
                staged.append(name)
                staged[-1] = default_storage.save(name, ContentFile(data))
                setattr(owner, field, staged[-1])
                if previous and re.fullmatch(re.escape(prefix) + FILENAME, previous):
                    transaction.on_commit(lambda old=previous: remove_file(old), robust=True)
            owner.save(update_fields=uploads.keys())
    except Exception:
        for name in staged:
            remove_file(name)
        raise
    return owner
