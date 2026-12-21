[CmdletBinding()]
param(
    [ValidateSet('up', 'build', 'down', 'stop', 'restart', 'status', 'logs', 'config')]
    [string]$Action = 'up',
    [ValidatePattern('^[a-z0-9][a-z0-9_-]*$')] [string]$ProjectName = 'myaegee',
    [ValidateRange(1, 65535)] [int]$Port,
    [Parameter(ValueFromRemainingArguments = $true)] [string[]]$ServiceArgs
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $root
if (-not (Get-Command docker -ErrorAction SilentlyContinue)) { throw 'Install Docker Desktop and start its Linux container engine.' }
$ErrorActionPreference = 'Continue'
$engineType = & docker info --format '{{.OSType}}' 2>$null
$engineExit = $LASTEXITCODE
$ErrorActionPreference = 'Stop'
if ($engineExit -ne 0) { throw 'Docker is not running. Start Docker Desktop and retry.' }
if ($engineType -ne 'linux') { throw 'Switch Docker Desktop to Linux containers and retry.' }
$versionText = (& docker compose version --short 2>$null) -replace '^v', '' -replace '[-+].*$', ''
try { $version = [version]$versionText } catch { throw 'Docker Compose 2.24.4 or newer is required.' }
if ($version -lt [version]'2.24.4') { throw 'Docker Compose 2.24.4 or newer is required.' }
$envPath = Join-Path $root '.env'
if (-not (Test-Path -LiteralPath $envPath)) { Copy-Item -LiteralPath (Join-Path $root '.env.example') -Destination $envPath }
$envLines = Get-Content -LiteralPath $envPath -Encoding UTF8
# Compose gives process variables precedence over --env-file. Load literal .env
# values first, like the existing shell launcher, so passwords containing $ are
# not interpolated a second time. Explicit process variables still take priority.
foreach ($line in $envLines) {
    if ($line -notmatch '^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$') { continue }
    $key = $Matches[1]
    $value = $Matches[2].Trim()
    if ($value -match "^'([^']*)'\s*(?:#.*)?$") { $value = $Matches[1] }
    elseif ($value -match '^"((?:\\.|[^"])*)"\s*(?:#.*)?$') {
        $value = $Matches[1].Replace('\"', '"').Replace('\\', '\')
    } else { $value = ($value -replace '\s+#.*$', '').Trim() }
    if ($null -eq [Environment]::GetEnvironmentVariable($key, 'Process')) {
        [Environment]::SetEnvironmentVariable($key, $value, 'Process')
    }
}
$serviceLine = $envLines | Where-Object { $_ -match '^\s*ENABLED_SERVICES\s*=' } | Select-Object -Last 1
if ($env:ENABLED_SERVICES) { $serviceValue = $env:ENABLED_SERVICES }
elseif ($serviceLine) { $serviceValue = (($serviceLine -split '=', 2)[1] -replace '\s+#.*$', '').Trim().Trim('"').Trim("'") }
else { throw 'Set ENABLED_SERVICES in .env.' }
$enabled = $serviceValue -split ':'
$compose = @('compose', '--project-name', $ProjectName, '--project-directory', $root, '--env-file', $envPath, '-f', (Join-Path $root 'infra/compose/base.yml'))
foreach ($service in $enabled) {
    if (-not $service -or $service -eq 'gateways') { continue }
    if ($service -notmatch '^[a-z][a-z0-9-]*$') { throw "Invalid service name in ENABLED_SERVICES: $service" }
    if ($service -in @('dev-tools', 'pass-manager', 'survey')) {
        $base = Join-Path $root "infra/compose/stacks/compose.$service.yml"
        if (-not (Test-Path -LiteralPath $base)) { throw "Missing Compose file for $service." }
        $compose += @('-f', $base)
        continue
    }
    $dir = Join-Path $root "apps/$service/docker"
    $base = Join-Path $dir 'docker-compose.yml'
    $dev = Join-Path $dir 'docker-compose.dev.yml'
    if (-not (Test-Path -LiteralPath $base) -or -not (Test-Path -LiteralPath $dev)) { throw "Missing development Compose files for $service." }
    $compose += @('-f', $base, '-f', $dev)
    $overlay = Join-Path $dir 'docker-compose.devserver.yml'
    if (Test-Path -LiteralPath $overlay) { $compose += @('-f', $overlay) }
}
$env:MYAEGEE_DEV_NETWORK = "$ProjectName-dev"
$compose += @('-f', (Join-Path $PSScriptRoot 'windows-dev.network.yml'))
$env:MYAEGEE_ENV = 'development'
$env:MYAEGEE_GATEWAY = 'devserver'
if ($PSBoundParameters.ContainsKey('Port')) { $env:FRONTEND_PORT = [string]$Port }
$portLine = $envLines | Where-Object { $_ -match '^\s*FRONTEND_PORT\s*=' } | Select-Object -Last 1
$displayPort = if ($env:FRONTEND_PORT) { $env:FRONTEND_PORT } elseif ($portLine) { (($portLine -split '=', 2)[1]).Trim() } else { '8083' }
if ($Action -in @('up', 'build')) {
    $portal = Join-Path $root 'infra/gateways/docker/portal/files/index.php'
    & git -C $root submodule sync -- infra/gateways/docker/portal/files
    if ($LASTEXITCODE -ne 0) { throw 'Could not sync the portal submodule.' }
    if (-not (Test-Path -LiteralPath $portal)) {
        & git -C $root submodule update --init -- infra/gateways/docker/portal/files
        if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $portal)) { throw 'Could not initialize the portal submodule.' }
    }
    $secrets = Join-Path $root 'secrets'
    New-Item -ItemType Directory -Force -Path $secrets, (Join-Path $root 'apps/frontend/node_modules') | Out-Null
    $defaults = @{ jwt_key = '5ecr3t'; sendgrid_key = '5ecr3t'; mail_user = 'aegee'; mail_password = '5ecr3t'; 'core-db_password' = '5ecr3t' }
    $utf8 = New-Object System.Text.UTF8Encoding $false
    foreach ($name in $defaults.Keys) {
        $file = Join-Path $secrets $name
        if (-not (Test-Path -LiteralPath $file)) { [IO.File]::WriteAllText($file, $defaults[$name] + "`n", $utf8) }
    }
    $networks = @(& docker network ls --format "{{.Name}}")
    if ($LASTEXITCODE -ne 0) { throw "Could not list Docker networks." }
    if ($networks -notcontains $env:MYAEGEE_DEV_NETWORK) { & docker network create $env:MYAEGEE_DEV_NETWORK | Out-Null; if ($LASTEXITCODE -ne 0) { throw "Could not create network $env:MYAEGEE_DEV_NETWORK." } }
}
switch ($Action) {
    'up' { $command = @('up', '-d', '--build') }
    'build' { $command = @('build') }
    'down' { $command = @('down') }
    'stop' { $command = @('stop') }
    'restart' { $command = @('restart') }
    'status' { $command = @('ps') }
    'logs' { $command = @('logs', '--follow') }
    'config' { $command = @('config') }
}
& docker @compose @command @ServiceArgs
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
if ($Action -eq 'up') { Write-Host "MyAEGEE is starting at http://localhost:$displayPort (first startup may take several minutes)." }
