from django.db import migrations

from theatres.identity import movie_key_v1


def link_movies(apps, schema_editor):
    db = schema_editor.connection.alias
    movies = apps.get_model("theatres", "Movie").objects.using(db)
    shows = apps.get_model("theatres", "Show").objects.using(db)
    titles = shows.filter(movie__isnull=True).order_by().values_list("movie_title", flat=True).distinct()
    for title in titles.iterator():
        movie, _ = movies.get_or_create(title_key=movie_key_v1(title))
        shows.filter(movie__isnull=True, movie_title=title).update(movie_id=movie.pk)


class Migration(migrations.Migration):
    dependencies = [("theatres", "0003_artwork")]
    operations = [migrations.RunPython(link_movies, migrations.RunPython.noop)]
