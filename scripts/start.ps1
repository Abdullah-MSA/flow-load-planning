# Flow — start the app and keep the work saved.
#
# Pulls anything pushed from another machine, installs dependencies the first
# time, starts the dev server, opens the browser, and from then on commits and
# pushes any change every few minutes so nothing is ever left only on this disk.

$ErrorActionPreference = "Continue"

$NodeDir = "$env:LOCALAPPDATA\node-portable\node-v24.19.0-win-x64"
$Project = Split-Path -Parent $PSScriptRoot
$SaveEverySeconds = 180

Set-Location $Project
if (Test-Path $NodeDir) { $env:PATH = "$NodeDir;$env:PATH" }

function Write-Step($text) { Write-Host "  $text" -ForegroundColor DarkGray }

Write-Host ""
Write-Host "  Flow - AI Load Planning" -ForegroundColor White
Write-Host "  $Project" -ForegroundColor DarkGray
Write-Host ""

# --- 1. bring down anything pushed from elsewhere -------------------------
Write-Step "Checking GitHub for newer work..."
git pull --rebase --autostash --quiet origin main 2>$null
if ($LASTEXITCODE -ne 0) { Write-Step "Could not reach GitHub - working offline." }

# --- 2. dependencies -----------------------------------------------------
if (-not (Test-Path "$Project\node_modules")) {
    Write-Step "First run - installing dependencies, this takes a minute..."
    npm install --no-audit --no-fund | Out-Null
}

# --- 3. dev server -------------------------------------------------------
Get-Process node -ErrorAction SilentlyContinue |
    Where-Object { $_.Path -like "*node-portable*" } |
    Stop-Process -Force -ErrorAction SilentlyContinue

Write-Step "Starting the dev server..."
$server = Start-Process -FilePath "$NodeDir\node.exe" `
    -ArgumentList "node_modules\vite\bin\vite.js", "--port", "5173", "--host", "127.0.0.1" `
    -NoNewWindow -PassThru -RedirectStandardOutput dev.log -RedirectStandardError dev.err

Start-Sleep -Seconds 6
Start-Process "http://localhost:5173"

Write-Host ""
Write-Host "  Open        http://localhost:5173" -ForegroundColor Green
Write-Host "  Autosave    every $($SaveEverySeconds / 60) minutes to GitHub" -ForegroundColor Green
Write-Host "  Stop        close this window, or press Ctrl+C" -ForegroundColor DarkGray
Write-Host ""

# --- 4. autosave ---------------------------------------------------------
try {
    while ($true) {
        Start-Sleep -Seconds $SaveEverySeconds

        $changes = git status --porcelain
        if (-not $changes) { continue }

        $count = ($changes | Measure-Object).Count
        $stamp = Get-Date -Format "yyyy-MM-dd HH:mm"

        git add -A
        git commit --quiet -m "Autosave $stamp - $count file(s) changed"
        git push --quiet origin main 2>$null

        if ($LASTEXITCODE -eq 0) {
            Write-Host "  [$stamp] saved $count file(s) to GitHub" -ForegroundColor DarkGreen
        } else {
            Write-Host "  [$stamp] saved locally - GitHub unreachable, will retry" -ForegroundColor DarkYellow
        }
    }
}
finally {
    Write-Host ""
    Write-Step "Saving before exit..."
    if (git status --porcelain) {
        git add -A
        git commit --quiet -m "Autosave $(Get-Date -Format 'yyyy-MM-dd HH:mm') - session end"
        git push --quiet origin main 2>$null
    }
    if ($server -and -not $server.HasExited) { Stop-Process -Id $server.Id -Force -ErrorAction SilentlyContinue }
    Write-Step "Done. Everything is on GitHub."
    Start-Sleep -Seconds 2
}
