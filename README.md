# CineSeat

CineSeat is a local cinema booking application built with Django REST Framework, React, and PostgreSQL. The current foundation runs all three services and verifies the browser-to-database connection.

## Start the foundation

Run from the repository root with Docker Engine running.

```sh
docker compose up --build
```

Defaults work without an environment file. Copy `.env.example` to `.env` to change the published ports, timezone, or local database settings. The defaults and development servers are intended for local use.

- Customer site at http://127.0.0.1:5173/
- Django readiness at http://127.0.0.1:8000/api/health/
- The same readiness check through Vite at http://127.0.0.1:5173/api/health/

The React page displays **Connected to the booking service** when the proxied API confirms PostgreSQL is reachable. The future React operator panel and booking features are described in [the implementation contract](docs/contracts.md).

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
docker compose exec frontend npm run build
```

`db` uses `pg_isready`. After it becomes healthy, `backend/Dockerfile` runs Django migrations before starting the HTTP server. The API runs `SELECT 1` to check PostgreSQL. Once the backend is healthy, Vite starts and its own probe checks that it serves the React entry point. PostgreSQL data lives in a named volume. `docker compose stop` stops the services and keeps the volume.

## Try a small change

Edit the connection message in `frontend/src/App.jsx` or the page colours in `frontend/src/styles.css`. Run `docker compose up --build -d frontend` to rebuild the image and refresh the browser. To change the host port, set `FRONTEND_PORT` in `.env` and reopen the site at the new port. The Vite port inside the container stays at 5173.
