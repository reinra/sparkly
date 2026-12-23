$ErrorActionPreference = 'Stop'

$checkout = Split-Path -Parent $PSScriptRoot
$modules = [regex]::Escape((Join-Path $checkout 'node_modules') + '\')
$node = '^(?:"[^"]+"|\S+)\s+'
$localCli = $node + '"?' + $modules + '(?:\.bin\\\.\.\\)?'
$backendWatcher = $localCli + 'nodemon\\bin\\nodemon\.js"?\s+.*\bsrc\\server\.ts"?\s*$'
$backendRunner = $localCli + 'tsx\\dist\\cli\.mjs"?\s+(?:--conditions=sparkly-dev\s+)?"?src\\server\.ts"?\s*$'
$backendWorker = $node + '--require\s+"?' + $modules + 'tsx\\dist\\preflight\.cjs"?\s+.*\bsrc\\server\.ts"?\s*$'
$frontend = $localCli + 'vite\\bin\\vite\.js"?\s+dev(?:\s|$)'

# Stop watchers before their children so they cannot restart the old servers.
$devProcesses = Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" | Where-Object {
    $command = $_.CommandLine -replace '[\\/]+', '\'
    $command -match $backendWatcher -or $command -match $backendRunner -or
        $command -match $backendWorker -or $command -match $frontend
} | Sort-Object CreationDate

foreach ($process in $devProcesses) {
    $current = Get-CimInstance Win32_Process -Filter "ProcessId = $($process.ProcessId)"
    if (-not $current -or $current.CreationDate -ne $process.CreationDate) {
        continue
    }

    Write-Output "Stopping Sparkly dev process $($process.ProcessId) from this checkout."
    & taskkill.exe /PID $process.ProcessId /T /F | Out-Null
    if ($LASTEXITCODE -ne 0) {
        $current = Get-CimInstance Win32_Process -Filter "ProcessId = $($process.ProcessId)"
        if ($current -and $current.CreationDate -eq $process.CreationDate) {
            throw "Could not stop Sparkly dev process $($process.ProcessId)."
        }
    }
}
