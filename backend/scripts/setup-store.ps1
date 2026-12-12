param([switch]$ConfigureOnly)

$ErrorActionPreference = 'Stop'
Push-Location (Join-Path $PSScriptRoot '..')
try {
    $path = (Get-Item -LiteralPath '.env').FullName
    $original = [IO.File]::ReadAllText($path)
    $settings = [ordered]@{ SEED_DEMO = 'false'; DEMO_PAYMENTS_ENABLED = 'false' }
    node -e "const config = require('dotenv').config(); if (config.error) process.exit(2); process.exit((config.parsed.SESSION_SECRET || '').length >= 32 ? 0 : 1)"
    if ($LASTEXITCODE -eq 1) {
        $secret = node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
        if ($LASTEXITCODE -ne 0 -or $secret -notmatch '^[a-f0-9]{64}$') { throw 'Could not generate a session secret.' }
        $settings['SESSION_SECRET'] = $secret
    } elseif ($LASTEXITCODE -ne 0) {
        throw 'Could not read backend/.env. Run npm ci in backend before setup.'
    }

    $config = $original
    foreach ($key in $settings.Keys) {
        $line = "$key=$($settings[$key])"
        $pattern = "(?m)^[ \t]*(?:export[ \t]+)?$key[ \t]*=[^\r\n]*"
        if ($config -match $pattern) { $config = $config -creplace $pattern, $line }
        else { $config = $config.TrimEnd("`r", "`n") + "`r`n$line`r`n" }
    }
    if ($config -cne $original) { [IO.File]::WriteAllText($path, $config, [Text.UTF8Encoding]::new($false)) }
    'Store configuration ready. Demo data and simulated payments are disabled.'
    if ($ConfigureOnly) { return }

    $email = (Read-Host 'Administrator email').Trim()
    if ($email -notmatch '^[^@\s]+@[^@\s]+\.[^@\s]+$') { throw 'Enter a valid administrator email.' }
    $password = Read-Host 'Administrator password (at least 10 characters)' -AsSecureString
    $keys = @('SEED_ADMIN_EMAIL', 'SEED_ADMIN_PASSWORD', 'SEED_DEMO')
    $saved = @{}
    foreach ($key in $keys) { $saved[$key] = [Environment]::GetEnvironmentVariable($key, 'Process') }
    try {
        $env:SEED_ADMIN_EMAIL = $email
        $env:SEED_ADMIN_PASSWORD = [PSCredential]::new($email, $password).GetNetworkCredential().Password
        if ([string]::IsNullOrEmpty($env:SEED_ADMIN_PASSWORD)) { throw 'Enter a non-empty administrator password.' }
        $env:SEED_DEMO = 'false'
        npm.cmd run seed
        if ($LASTEXITCODE -ne 0) { throw 'Administrator setup failed. Check the seed output above.' }
    } finally {
        foreach ($key in $keys) { [Environment]::SetEnvironmentVariable($key, $saved[$key], 'Process') }
        $password.Dispose()
    }
} finally {
    Pop-Location
}
