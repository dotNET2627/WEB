[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$workspace = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..')).TrimEnd('\')
$frontend = (Join-Path $workspace 'frontend') + '\'
$apiBinaries = (Join-Path $workspace 'src\DentalManagement.Api\bin') + '\'
$runner = Join-Path $PSScriptRoot 'dev.mjs'
$processes = @(Get-CimInstance Win32_Process)
$selected = @{}
$protected = @{}
$ancestor = [int]$PID
while ($ancestor -gt 0 -and !$protected.ContainsKey($ancestor)) {
    $protected[$ancestor] = $true
    $entry = $processes | Where-Object { $_.ProcessId -eq $ancestor } | Select-Object -First 1
    if ($null -eq $entry) { break }
    $ancestor = [int]$entry.ParentProcessId
}

foreach ($item in $processes) {
    $command = ([string]$item.CommandLine).Replace('/', '\')
    $executable = [string]$item.ExecutablePath
    $isApi = $item.Name -eq 'DentalManagement.Api.exe' -and
        $executable.StartsWith($apiBinaries, [StringComparison]::OrdinalIgnoreCase)
    $isFrontend = $item.Name -eq 'node.exe' -and
        $command.IndexOf($frontend, [StringComparison]::OrdinalIgnoreCase) -ge 0 -and
        ($command -match '\\scripts\\dev\.mjs|\\next\\dist\\bin\\next|next-server')
    # Next.js workers can replace their command line and outlive the original launcher.
    # Their loaded native modules still identify the project that owns them.
    if ($item.Name -eq 'node.exe' -and !$isFrontend -and !$protected.ContainsKey([int]$item.ProcessId)) {
        try {
            $nativeModules = (Get-Process -Id $item.ProcessId -ErrorAction Stop).Modules
            $isFrontend = @($nativeModules | Where-Object {
                $_.FileName.StartsWith($frontend, [StringComparison]::OrdinalIgnoreCase) -and
                $_.FileName.EndsWith('.node', [StringComparison]::OrdinalIgnoreCase)
            }).Count -gt 0
        } catch {
            # A process may exit while the snapshot is being inspected.
        }
    }
    $isRunner = $item.Name -eq 'node.exe' -and
        $command.IndexOf($runner, [StringComparison]::OrdinalIgnoreCase) -ge 0

    if (($isApi -or $isFrontend -or $isRunner) -and !$protected.ContainsKey([int]$item.ProcessId)) {
        $selected[[int]$item.ProcessId] = $item
    }
}

do {
    $added = $false
    foreach ($item in $processes) {
        if ($selected.ContainsKey([int]$item.ParentProcessId) -and !$selected.ContainsKey([int]$item.ProcessId) -and !$protected.ContainsKey([int]$item.ProcessId)) {
            $selected[[int]$item.ProcessId] = $item
            $added = $true
        }
    }
} while ($added)

# Stop child processes first. Check creation time again before acting on a PID.
$remaining = @{} + $selected
while ($remaining.Count -gt 0) {
    $parents = @($remaining.Values | ForEach-Object { [int]$_.ParentProcessId })
    $leaves = @($remaining.Values | Where-Object { [int]$_.ProcessId -notin $parents })
    if ($leaves.Count -eq 0) { throw 'Unexpected process hierarchy. Stopping cleanup.' }
    foreach ($item in $leaves) {
        $current = Get-CimInstance Win32_Process -Filter "ProcessId = $($item.ProcessId)"
        if ($null -ne $current -and $current.CreationDate -eq $item.CreationDate) {
            Write-Host "Stopping project process $($item.Name) PID $($item.ProcessId)"
            try {
                Stop-Process -Id $item.ProcessId -Force -ErrorAction Stop
            } catch {
                if (Get-Process -Id $item.ProcessId -ErrorAction SilentlyContinue) { throw }
            }
        }
        $remaining.Remove([int]$item.ProcessId)
    }
}
