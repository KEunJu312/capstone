$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
Push-Location $root
try {
    & .\.venv\Scripts\python.exe scripts/run_backend_tests.py backend/tests/unit backend/tests/test_issue_regressions.py backend/tests/test_feedback_regressions.py backend/tests/integration/test_concurrent_points.py backend/tests/integration/test_feedback_migration.py backend/tests/integration/test_backend_hardening.py backend/tests/system/test_service_workflows.py -q
    if ($LASTEXITCODE -ne 0) { throw 'Backend checks failed' }
    Push-Location frontend
    try {
        & npm.cmd test
        if ($LASTEXITCODE -ne 0) { throw 'Frontend tests failed' }
        & npx.cmd tsc --noEmit -p tsconfig.build.json
        if ($LASTEXITCODE -ne 0) { throw 'Type checking failed' }
        & npm.cmd run build -- --webpack
        if ($LASTEXITCODE -ne 0) { throw 'Production build failed' }
    } finally { Pop-Location }
} finally { Pop-Location }
