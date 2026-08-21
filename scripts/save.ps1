# Flow — save everything to GitHub right now.
#
# The dev server saves on a timer; this is for when you want it saved this
# second, with a message of your own.

$ErrorActionPreference = "Continue"
$Project = Split-Path -Parent $PSScriptRoot
Set-Location $Project

Write-Host ""
$changes = git status --porcelain

if (-not $changes) {
    Write-Host "  Nothing to save - everything is already on GitHub." -ForegroundColor Green
    Write-Host ""
    Start-Sleep -Seconds 3
    exit
}

Write-Host "  Changed files:" -ForegroundColor White
$changes | ForEach-Object { Write-Host "    $_" -ForegroundColor DarkGray }
Write-Host ""

$message = Read-Host "  Describe the change (or press Enter for a timestamp)"
if ([string]::IsNullOrWhiteSpace($message)) {
    $message = "Saved $(Get-Date -Format 'yyyy-MM-dd HH:mm')"
}

git add -A
git commit --quiet -m $message
git push --quiet origin main 2>$null

Write-Host ""
if ($LASTEXITCODE -eq 0) {
    Write-Host "  Saved to GitHub." -ForegroundColor Green
    Write-Host "  https://github.com/Abdullah-MSA/flow-load-planning" -ForegroundColor DarkGray
} else {
    Write-Host "  Saved on this machine. GitHub was unreachable -" -ForegroundColor Yellow
    Write-Host "  it will go up automatically next time you start the app." -ForegroundColor Yellow
}
Write-Host ""
Start-Sleep -Seconds 4
