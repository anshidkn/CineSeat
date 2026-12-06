# CineSeat

CineSeat is a local cinema booking application built with Django REST Framework, React, and PostgreSQL. Choose a theatre and show, select seats, and confirm the five-minute hold with a name and phone number. You can retrieve bookings by phone and cancel eligible ones.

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

The operator panel accepts a theatre, movie title, date and start time. Seeding creates sample theatres and shows at startup, and preserves bookings in the database volume.

## Local assignment access

The assignment intentionally leaves the React operator page and show-creation API open. Anyone who can reach the operator endpoints can create a show. Phone lookup and cancellation use the phone number rather than identity verification. Keep the application's published Compose ports on loopback.

## Inspect and verify

In a second terminal, run the following.

```sh
docker compose ps
docker compose logs backend
docker compose exec backend python manage.py check
docker compose exec backend python manage.py showmigrations
docker compose exec backend python manage.py test
docker compose exec frontend npm test
docker compose exec frontend npm run build
```

`db` uses `pg_isready`. After it becomes healthy, `backend/Dockerfile` runs migrations and seed data before starting Django. The API runs `SELECT 1` to check PostgreSQL. Once the backend is healthy, Vite starts and its own probe checks that it serves the React entry point. PostgreSQL data lives in a named volume. `docker compose stop` stops the services and keeps the volume.

## Try a small change

Start with `frontend/src/App.jsx` for routes and `frontend/src/styles/tokens.css` for colours, typography, and spacing. Run `docker compose up --build -d frontend` after a frontend edit and refresh the browser. To change the host port, set `FRONTEND_PORT` in `.env` and reopen the site at the new port. The Vite port inside the container stays at 5173.

For booking changes, trace `backend/config/urls.py` to the API and then to `backend/bookings/services.py`. Check the booking response and its `code` in the browser's Network panel when checkout fails. The database clock decides whether a hold is live. A displayed countdown is an estimate from the server's timestamp and deadline. See the [database and API contract](docs/contracts.md) for model fields, lock ordering, and endpoint payloads.
