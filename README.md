# CineSeat

CineSeat is a local cinema booking application built with Django REST Framework, React, and PostgreSQL. Choose a theatre and show, select seats, and confirm the five-minute hold with a name and phone number. The confirmation ticket carries the complete booking reference and a QR code that encodes it. Use the original phone number to find and cancel eligible bookings.

## Start CineSeat

Run from the repository root with Docker Engine running.

```sh
docker compose up --build
```

Defaults work without an environment file. Copy `.env.example` to `.env` to change the published ports, timezone, or local database settings. The defaults and development servers are intended for local use.

- Customer site at http://127.0.0.1:5173/
- Booking lookup at http://127.0.0.1:5173/lookup
- React operator panel at http://127.0.0.1:5173/admin/
- Django readiness at http://127.0.0.1:8000/api/health/
- Readiness through the frontend proxy at http://127.0.0.1:5173/api/health/

Seeding creates sample theatres and shows at startup and preserves existing bookings in the database volume.

## Schedule shows and manage artwork

Open **Admin / Operator** in the main navigation. Create a show with a theatre, movie title, date and start time. Then select the movie to upload or replace its poster and banner. All showtimes for that movie share the artwork. Select a theatre to upload or replace its image. Each slot is a drag-and-drop dropzone that previews the image at its real aspect ratio (poster 2:3, banner 16:7, theatre image 3:2), shows the selected filename and size, and offers Replace and Remove actions; the native browser file input stays hidden.

JPEG, PNG and WebP uploads can be up to 5 MiB per image. Artwork is optional. If saving artwork fails after a show is created, retry the artwork update for the existing show. The ticket QR stores the booking reference for reading with a scanner. Admission verification is outside the app's scope.

## Local assignment access

The assignment intentionally leaves the React operator page and its API open. Anyone who can reach the operator endpoints can create shows and update artwork. Phone lookup and cancellation use the phone number as proof of access. Keep the application's published Compose ports on loopback.

## Inspect and verify

In a second terminal, run the following.

```sh
docker compose ps
docker compose logs backend
docker compose exec backend python manage.py check
docker compose exec backend python manage.py makemigrations --check --dry-run
docker compose exec backend python manage.py showmigrations
docker compose exec backend python manage.py test
docker compose exec frontend npm test
docker compose exec frontend npm run build
```

`db` uses `pg_isready`. After it becomes healthy, `backend/Dockerfile` runs migrations and seed data before starting Django. The API runs `SELECT 1` to check PostgreSQL. Once the backend is healthy, Vite starts and its own probe checks that it serves the React entry point. PostgreSQL and artwork files have separate named volumes. `docker compose stop` and container recreation preserve both volumes. Follow the [live browser test instructions](tests/e2e/README.md) against a dedicated QA stack.

## Try a small change

Start with `frontend/src/App.jsx` for routes and `frontend/src/styles/tokens.css` for colours, typography, and spacing. Run `docker compose up --build -d frontend` after a frontend edit and refresh the browser. To change the host port, set `FRONTEND_PORT` in `.env` and reopen the site at the new port. The Vite port inside the container stays at 5173.

For booking changes, trace `backend/config/urls.py` to the API and then to `backend/bookings/services.py`. Check the booking response and its `code` in the browser's Network panel when checkout fails. The database clock decides whether a hold is live. A displayed countdown is an estimate from the server's timestamp and deadline. See the [database and API contract](docs/contracts.md) for model fields, lock ordering, and endpoint payloads.
