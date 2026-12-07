from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("theatres", "0004_backfill_movies")]
    operations = [
        migrations.AlterField(
            "show", "movie",
            models.ForeignKey(to="theatres.movie", on_delete=models.PROTECT, related_name="shows"),
        )
    ]
