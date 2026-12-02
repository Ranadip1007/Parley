# Parley pre-push security check.
# Run:  powershell -ExecutionPolicy Bypass -File scripts/check-security.ps1
# Exit code 0 = no problems found, 1 = do not push.
# Secret values are never printed. Keep this file ASCII so Windows PowerShell can read it.

Set-Location (Join-Path (Split-Path -Parent $MyInvocation.MyCommand.Path) "..")
$problems = @()

Write-Host "`nParley security check`n" -ForegroundColor Cyan

Write-Host "[1/4] .env files are ignored by Git" -ForegroundColor Yellow
foreach ($path in "backend/.env", "frontend/.env", "backend/.env.production", "frontend/.env.local") {
    git check-ignore -q -- $path
    if ($LASTEXITCODE -ne 0) { $problems += "$path is not ignored" }
}

Write-Host "[2/4] No .env files are tracked; templates exist" -ForegroundColor Yellow
git ls-files | Where-Object {
    $name = Split-Path $_ -Leaf
    ($name -like ".env*" -or $name -like "*.env") -and $name -ne ".env.example"
} | ForEach-Object { $problems += "$_ is tracked by Git (run: git rm --cached $_)" }
foreach ($path in "backend/.env.example", "frontend/.env.example") {
    if (-not (Test-Path $path)) { $problems += "$path is missing" }
}

# Everything Git would include in a commit
$files = git ls-files --cached --others --exclude-standard |
    Where-Object { (Test-Path -LiteralPath $_) -and $_ -notmatch "package-lock\.json$|\.(png|ico|jpg|jpeg|gif|zip)$" }

Write-Host "[3/4] Real values from backend/.env do not appear in any committable file" -ForegroundColor Yellow
$secrets = @{}
if (Test-Path "backend/.env") {
    foreach ($line in Get-Content "backend/.env") {
        if ($line -match "^\s*([A-Z0-9_]*(SECRET|PASSWORD|CREDENTIAL|TOKEN|KEY|URI)[A-Z0-9_]*)\s*=\s*(.+?)\s*$") {
            $name = $Matches[1]
            $value = $Matches[3].Trim('"', "'")
            if ($value.Length -ge 8) { $secrets[$name] = $value }
            if ($value -match "://[^:/@]+:([^@]+)@" -and $Matches[1].Length -ge 6) {
                $secrets["$name password"] = $Matches[1]
            }
        }
    }
}
foreach ($file in $files) {
    $content = Get-Content -LiteralPath $file -Raw -ErrorAction SilentlyContinue
    if (-not $content) { continue }
    foreach ($name in $secrets.Keys) {
        # Local, credential-free database addresses are not secrets
        if ($secrets[$name] -match "^mongodb://(127\.0\.0\.1|localhost)") { continue }
        if ($content.Contains($secrets[$name])) { $problems += "$file contains the value of $name" }
    }
}

Write-Host "[4/4] No credential-shaped strings in committable files" -ForegroundColor Yellow
$patterns = @{
    "database URL with password" = "(mongodb(\+srv)?|postgres(ql)?|mysql|redis)://[^:/\s]+:(?!password@|<|\*|\$\{|your)[^@\s/]{4,}@"
    "AWS access key"             = "AKIA[0-9A-Z]{16}"
    "private key"                = "-----BEGIN [A-Z ]*PRIVATE KEY-----"
    "live API key or token"      = "sk_live_[0-9a-zA-Z]{16,}|sk-[A-Za-z0-9_-]{32,}|ghp_[A-Za-z0-9]{36}|AIza[0-9A-Za-z_-]{35}|SG\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}"
}
foreach ($label in $patterns.Keys) {
    $files | Where-Object { $_ -ne "check-security.ps1" } | ForEach-Object {
        Select-String -LiteralPath $_ -Pattern $patterns[$label] | ForEach-Object {
            $problems += "$($_.Path):$($_.LineNumber) looks like a $label"
        }
    }
}

if ($problems.Count -eq 0) {
    Write-Host "`nAll checks passed." -ForegroundColor Green
    exit 0
}

Write-Host "`nDo not push. Problems found:" -ForegroundColor Red
$problems | Sort-Object -Unique | ForEach-Object { Write-Host "  - $_" -ForegroundColor Yellow }
Write-Host "`nSee SECURITY.md."
exit 1
