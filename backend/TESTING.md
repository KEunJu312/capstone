# Backend and cross-stack testing

## Install test dependencies

From the repository root, using the backend virtual environment:

```powershell
backend\venv\Scripts\python.exe -m pip install -r backend\requirements-test.txt
```

## Backend unit, integration, and API workflow tests

The backend test fixtures load `backend/.env`, require the existing PostgreSQL
database named `ourtown`, and connect to its host-published port. Each API/DB
test runs in its own transaction and rolls back all test rows, including rows
committed by API handlers. Do not disable this fixture or run these tests
against a different database.

```powershell
$resultsPath = Join-Path (Resolve-Path docs\testing).Path ".test-results"
New-Item -ItemType Directory -Force -Path $resultsPath | Out-Null
$results = (Resolve-Path $resultsPath).Path
$python = "backend\venv\Scripts\python.exe"
& $python -m pytest backend\tests\unit -v "--junitxml=$results\backend-unit.xml"
& $python -m pytest backend\tests\integration -v "--junitxml=$results\backend-integration.xml"
& $python -m pytest backend\tests\system -v "--junitxml=$results\backend-system.xml"
Push-Location frontend
npm test -- --runInBand --json --outputFile=../docs/testing/.test-results/frontend-jest.json
Pop-Location
```

`TestClient` deliberately does not start the application lifespan: that
lifespan launches scheduled jobs and external catalogue synchronization,
neither of which belongs in deterministic tests.

## Browser Frontend–Backend integration and system tests

The Playwright runner starts a test-only FastAPI listener on port 18000 and a
Next.js listener on port 3101, using the existing PostgreSQL service on port
5432. It selects the locally installed Chrome channel and does not enable
video recording or download browser/ffmpeg binaries. Keep the configured
database available before running:

```powershell
frontend\e2e\run-e2e.ps1
```

The browser suite verifies an API-backed invalid-login response and a real
signup → login → post flow through the browser, frontend, backend, and
PostgreSQL. It allocates a run-specific email and removes that account and its
dependent rows after the run; it never truncates tables or cleans other
accounts. Evidence screenshots and the final PPT/CSV/log are written under
`docs/testing/`; raw Playwright JSON and failure traces are written under
`frontend/.playwright-test-results/`.

Create a captioned browser recording of the signup → login → post system flow
for presentation use:

```powershell
frontend\e2e\run-e2e.ps1 -PresentationVideo
```

The recording is saved as `docs/testing/system-test-demo.webm`; this mode uses a
separate Playwright results directory so it does not replace the full-suite
results.

Create the administrator mission/activity review recording and resident
participation → reward → coupon/barcode recording:

```powershell
frontend\e2e\run-e2e.ps1 -PresentationFlows
```

This mode creates run-scoped demo accounts and a temporary coupon in the
existing `ourtown` database, records the browser at normal speed in 1280×720,
then removes only those accounts, their test data, and that temporary coupon.
The recordings are saved as
`docs/testing/administrator-workflow-demo.webm` and
`docs/testing/resident-points-coupon-demo.webm`.

After running the suites, generate the test result CSV/PPT/log from their
JUnit/Jest/Playwright results in `docs/testing/.test-results/`:

```powershell
py .generate_backend_test_reports.py
```

External OAuth, news/catalogue services, production browser deployment, and
code coverage are outside this test scope.