#Requires -Version 5.1
# Run on a clean release after an isolated -NoRegister install.
[CmdletBinding()]
param([Parameter(Mandatory)][string]$InstallDir)
$ErrorActionPreference = 'Stop'
$source = Split-Path -Parent $PSScriptRoot
if (!(Test-Path -LiteralPath "$InstallDir\.ffplus-install")) { throw 'No test install.' }
$folder = Join-Path ([IO.Path]::GetTempPath()) ('plus-guards-' + [guid]::NewGuid().ToString('N'))
$null = [IO.Directory]::CreateDirectory($folder)
function Assert-Fails([scriptblock]$Action, [string]$Message){
    $rejected = $false
    try { & $Action } catch {
        if ($_.Exception.Message -notlike "*$Message*") { throw }
        $rejected = $true
    }
    if (!$rejected) { throw "Expected refusal: $Message" }
    Write-Host "PASS: $Message"
}
function Invoke-GuardProbe([string]$Destination,[string]$Cache) {
    & "$source\Install.ps1" -InstallDir $Destination -CacheDir $Cache -NoRegister -Offline
}
$cache = Join-Path $folder 'packages'
$null = [IO.Directory]::CreateDirectory($cache)
$null = [IO.Directory]::CreateDirectory("$folder\existing")
[IO.File]::WriteAllText("$folder\existing\test.txt",'keep')
Assert-Fails { Invoke-GuardProbe $InstallDir $cache } 'outside any other installation'
Assert-Fails { Invoke-GuardProbe "$folder\existing" $cache } 'new or empty'
Assert-Fails { Invoke-GuardProbe "$source\private" $cache } 'outside the source'
Assert-Fails { Invoke-GuardProbe "$folder\.fluent-frame\new" $cache } 'outside the source'
Assert-Fails { Invoke-GuardProbe "$folder\empty" $cache } 'Missing offline package'
[IO.File]::WriteAllText("$cache\node-v24.24.0-win-x64.zip",'not an archive')
Assert-Fails { Invoke-GuardProbe "$folder\bad" $cache } 'Cache checksum mismatch'
if ([IO.File]::ReadAllText("$folder\existing\test.txt") -ne 'keep') { throw 'Existing file changed' }
& "$InstallDir\scripts\Register-Host.ps1" -InstallDir $InstallDir -WhatIf
Write-Host 'Verified install guardrails without registry writes.'
