import hashlib
import unicodedata


def movie_key_v1(title):
    """Stable v1 identity, also used by the historical show backfill."""
    folded = unicodedata.normalize("NFKC", title).casefold()
    words = unicodedata.normalize("NFKC", folded).split()
    # Compatibility expansion can exceed PostgreSQL's unique-index entry limit.
    return hashlib.sha256(" ".join(words).encode("utf-8")).hexdigest()
