from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("theatres", "0002_seat_positive_seat_row_seat_positive_seat_column")]
    operations = [
        migrations.CreateModel(
            name="Movie",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("title_key", models.CharField(max_length=64, unique=True)),
                ("poster", models.FileField(blank=True, upload_to="")),
                ("banner", models.FileField(blank=True, upload_to="")),
            ],
        ),
        migrations.AddField("theatre", "image", models.FileField(blank=True, upload_to="")),
        migrations.AddField(
            "show", "movie",
            models.ForeignKey(to="theatres.movie", on_delete=models.PROTECT, related_name="shows", null=True),
        ),
    ]
