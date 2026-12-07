# Live QA browser check

Start the dedicated three-service Compose project on `127.0.0.1:8014` and
`127.0.0.1:5184` with a fresh `cineseat-qa_postgres-data` volume. From the
repository root in PowerShell:

```powershell
$env:BACKEND_PORT = '8014'
$env:FRONTEND_PORT = '5184'
$env:DOCKER_PATH = '<YOUR-DOCKER-EXECUTABLE>'  # e.g. the full path to docker.exe on your machine
& $env:DOCKER_PATH compose -p cineseat-qa up --build -d
& 'C:\Program Files\nodejs\npm.cmd' ci --prefix tests/e2e
& 'C:\Program Files\nodejs\npm.cmd' test --prefix tests/e2e
```

`DOCKER_PATH` defaults to `docker` when it is on `PATH`. `EDGE_PATH` can
override the installed Edge path. The script accepts writes only against
`http://127.0.0.1:5184`, creates unique QA shows and bookings, and ages only
the hold it created in the dedicated QA database for the server-expiry case.
