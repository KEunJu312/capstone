param(
    [switch]$PresentationVideo,
    [switch]$PresentationFlows
)

$ErrorActionPreference = "Stop"
if ($PresentationVideo -and $PresentationFlows) {
    throw "Choose either -PresentationVideo or -PresentationFlows."
}

$repositoryRoot = (Resolve-Path (Join-Path $PSScriptRoot "..\\..")).Path
$backendRoot = Join-Path $repositoryRoot "backend"
$frontendRoot = Join-Path $repositoryRoot "frontend"
$artifactsRoot = Join-Path $repositoryRoot "docs\\testing"
$envFile = Join-Path $backendRoot ".env"
$runId = [Guid]::NewGuid().ToString("N")
$env:E2E_TEST_EMAIL = "e2e-$runId@example.test"
$env:E2E_BASE_URL = "http://127.0.0.1:3101"
$env:NEXT_PUBLIC_API_URL = "http://127.0.0.1:18000"
$env:NEXT_DIST_DIR = ".next-e2e"
$env:PYTHONIOENCODING = "utf-8"
$env:E2E_MISSION_TITLE = "동네환경 실천 $($runId.Substring(0, 8))"
$env:E2E_ACTIVITY_TITLE = "우리동네 환경정리 $($runId.Substring(0, 8))"
$env:E2E_VIDEO_PRODUCT_NAME = "시연 모바일 쿠폰 $($runId.Substring(0, 8))"
if ($PresentationVideo) {
    $env:E2E_PRESENTATION_VIDEO = "1"
    $env:E2E_RECORD_VIDEO = "1"
    $env:E2E_OUTPUT_DIR = ".presentation-video-results"
} elseif ($PresentationFlows) {
    $env:E2E_ADMIN_EMAIL = "e2e-admin-$runId@example.test"
    $env:E2E_REVIEW_EMAIL = "e2e-review-$runId@example.test"
    $env:E2E_RESIDENT_EMAIL = "e2e-resident-$runId@example.test"
    $env:E2E_TEST_EMAIL = $env:E2E_RESIDENT_EMAIL
    $env:E2E_TEST_EMAILS = "$($env:E2E_ADMIN_EMAIL),$($env:E2E_REVIEW_EMAIL),$($env:E2E_RESIDENT_EMAIL)"
    $env:E2E_VIDEO_RUN_ID = $runId
    $env:E2E_PRESENTATION_VIDEO = "1"
    $env:E2E_RECORD_VIDEO = "1"
    $env:E2E_OUTPUT_DIR = ".presentation-flow-results"
} else {
    $env:E2E_PRESENTATION_VIDEO = "0"
    $env:E2E_RECORD_VIDEO = "0"
    $env:E2E_OUTPUT_DIR = ".playwright-test-results"
}

$databaseLine = Get-Content -LiteralPath $envFile |
    Where-Object { $_ -match "^\s*DATABASE_URL\s*=" } |
    Select-Object -First 1
if (-not $databaseLine) {
    throw "DATABASE_URL is missing from backend/.env"
}
$databaseUrl = ($databaseLine -replace "^\s*DATABASE_URL\s*=\s*", "").Trim().Trim('"').Trim("'")
if ($databaseUrl -notmatch "^postgresql") {
    throw "Browser E2E is restricted to the configured PostgreSQL database."
}
$databaseUrl = $databaseUrl -replace "@db(?=:|/)", "@127.0.0.1"
$env:DATABASE_URL = $databaseUrl

$nodePath = (Get-Command node.exe).Source
$pythonPath = Join-Path $backendRoot "venv\\Scripts\\python.exe"
$nextCli = Join-Path $frontendRoot "node_modules\\next\\dist\\bin\\next"
$playwrightCli = Join-Path $frontendRoot "node_modules\\playwright\\cli.js"
$backendStdout = Join-Path $env:TEMP "moyeo-e2e-backend-$runId.out.log"
$backendStderr = Join-Path $env:TEMP "moyeo-e2e-backend-$runId.err.log"
$frontendStdout = Join-Path $env:TEMP "moyeo-e2e-frontend-$runId.out.log"
$frontendStderr = Join-Path $env:TEMP "moyeo-e2e-frontend-$runId.err.log"
$backendProcess = $null
$frontendProcess = $null
$testExitCode = 1

New-Item -ItemType Directory -Force -Path $artifactsRoot | Out-Null

function Get-HttpStatusCode([string]$Uri) {
    try {
        $response = Invoke-WebRequest -UseBasicParsing -Uri $Uri -TimeoutSec 3
        return [int]$response.StatusCode
    } catch {
        return -1
    }
}

try {
    if ($PresentationFlows) {
        Push-Location $backendRoot
        try {
            & $pythonPath (Join-Path $backendRoot "tests\\e2e_prepare_presentation.py")
            if ($LASTEXITCODE -ne 0) {
                throw "Could not prepare isolated presentation E2E accounts and coupon."
            }
        } finally {
            Pop-Location
        }
    }

    $backendProcess = Start-Process -FilePath $pythonPath `
        -ArgumentList @("-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", "18000", "--lifespan", "off") `
        -WorkingDirectory $backendRoot -PassThru -RedirectStandardOutput $backendStdout `
        -RedirectStandardError $backendStderr
    $frontendProcess = Start-Process -FilePath $nodePath `
        -ArgumentList @($nextCli, "dev", "--hostname", "127.0.0.1", "--port", "3101") `
        -WorkingDirectory $frontendRoot -PassThru -RedirectStandardOutput $frontendStdout `
        -RedirectStandardError $frontendStderr

    $deadline = (Get-Date).AddMinutes(3)
    $backendReady = $false
    $frontendReady = $false
    while ((Get-Date) -lt $deadline -and -not ($backendReady -and $frontendReady)) {
        if ($backendProcess.HasExited) {
            throw "Backend test server exited. See $backendStderr"
        }
        if ($frontendProcess.HasExited) {
            throw "Frontend test server exited. See $frontendStderr"
        }
        $backendStatus = Get-HttpStatusCode "http://127.0.0.1:18000/"
        $frontendStatus = Get-HttpStatusCode "http://127.0.0.1:3101/signup"
        $backendReady = $backendStatus -eq 200
        $frontendReady = $frontendStatus -eq 200
        if (-not ($backendReady -and $frontendReady)) {
            Write-Host "Waiting for test servers (backend=$backendStatus, frontend=$frontendStatus)."
            Start-Sleep -Seconds 2
        }
    }
    if (-not ($backendReady -and $frontendReady)) {
        throw "Frontend/backend test servers did not become ready. Logs: $backendStderr ; $frontendStderr"
    }

    Push-Location $frontendRoot
    try {
        $playwrightArguments = @($playwrightCli, "test", "--config", "playwright.config.ts")
        if ($PresentationVideo) {
            $playwrightArguments += @(
                "--grep",
                "resident signs up, logs in, and publishes a post through the live service"
            )
        } elseif ($PresentationFlows) {
            $playwrightArguments += @("--grep", "admin-flow:|resident-flow:")
        }
        & $nodePath @playwrightArguments
        $testExitCode = $LASTEXITCODE
    } finally {
        Pop-Location
    }
} finally {
    if ($frontendProcess -and -not $frontendProcess.HasExited) {
        Stop-Process -Id $frontendProcess.Id
    }
    if ($backendProcess -and -not $backendProcess.HasExited) {
        Stop-Process -Id $backendProcess.Id
    }

    $cleanupScript = Join-Path $backendRoot "tests\\e2e_cleanup.py"
    & $pythonPath $cleanupScript
    if ($LASTEXITCODE -ne 0) {
        throw "Could not clean up the isolated E2E account from PostgreSQL."
    }
}

if ($testExitCode -ne 0) {
    exit $testExitCode
}

if ($PresentationVideo) {
    $recording = Get-ChildItem -LiteralPath (Join-Path $frontendRoot ".presentation-video-results") `
        -Filter "video.webm" -File -Recurse |
        Sort-Object -Property LastWriteTime -Descending |
        Select-Object -First 1
    if (-not $recording) {
        throw "The browser test passed but did not produce its presentation video."
    }
    $videoPath = Join-Path $artifactsRoot "system-test-demo.webm"
    Copy-Item -LiteralPath $recording.FullName -Destination $videoPath -Force
    Write-Host "Presentation video saved to $videoPath"
} elseif ($PresentationFlows) {
    $resultsPath = Join-Path $frontendRoot ".presentation-flow-results\\results.json"
    if (-not (Test-Path -LiteralPath $resultsPath)) {
        throw "The presentation-flow test report is missing: $resultsPath"
    }
    $testReport = Get-Content -LiteralPath $resultsPath -Raw | ConvertFrom-Json
    $flowSpecs = foreach ($suite in $testReport.suites) {
        foreach ($nestedSuite in $suite.suites) {
            foreach ($spec in $nestedSuite.specs) {
                $spec
            }
        }
    }
    $adminSpec = $flowSpecs | Where-Object { $_.title -like "admin-flow:*" } | Select-Object -First 1
    $residentSpec = $flowSpecs | Where-Object { $_.title -like "resident-flow:*" } | Select-Object -First 1
    if (-not $adminSpec -or -not $residentSpec) {
        throw "Could not locate both presentation scenarios in the Playwright test report."
    }

    $adminVideo = $adminSpec.tests[0].results[0].attachments |
        Where-Object { $_.name -eq "video" -and $_.contentType -eq "video/webm" } |
        Select-Object -First 1
    $residentVideo = $residentSpec.tests[0].results[0].attachments |
        Where-Object { $_.name -eq "video" -and $_.contentType -eq "video/webm" } |
        Select-Object -First 1
    if (-not $adminVideo -or -not $residentVideo) {
        throw "The Playwright test report does not contain both presentation video attachments."
    }
    if (-not (Test-Path -LiteralPath $adminVideo.path) -or
        -not (Test-Path -LiteralPath $residentVideo.path)) {
        throw "A presentation video attachment referenced by the test report is missing."
    }

    $adminVideoPath = Join-Path $artifactsRoot "administrator-workflow-demo.webm"
    $residentVideoPath = Join-Path $artifactsRoot "resident-points-coupon-demo.webm"
    Copy-Item -LiteralPath $adminVideo.path -Destination $adminVideoPath -Force
    Copy-Item -LiteralPath $residentVideo.path -Destination $residentVideoPath -Force
    Write-Host "Administrator workflow video saved to $adminVideoPath"
    Write-Host "Resident reward and coupon video saved to $residentVideoPath"
}

foreach ($log in @($backendStdout, $backendStderr, $frontendStdout, $frontendStderr)) {
    if (Test-Path -LiteralPath $log) {
        Remove-Item -LiteralPath $log
    }
}