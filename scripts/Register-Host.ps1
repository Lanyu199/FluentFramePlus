#Requires -Version 5.1
[CmdletBinding(SupportsShouldProcess=$true)]
param([Parameter(Mandatory)][string]$InstallDir, [switch]$Unregister)
$ErrorActionPreference = 'Stop'
$InstallDir = (Resolve-Path -LiteralPath $InstallDir).ProviderPath.TrimEnd('\')
$name = 'org.fluentframeplus.helper'
$file = Join-Path $InstallDir "$name.json"
$key = "HKCU:\Software\Google\Chrome\NativeMessagingHosts\$name"
if ([IO.File]::ReadAllText("$InstallDir\.ffplus-install") -cne 'FluentFramePlus/0.1') {
    throw 'Unknown install folder.'
}
$cfg = [IO.File]::ReadAllText($file) | ConvertFrom-Json
if ($cfg.name -cne $name -or $cfg.type -cne 'stdio' -or $cfg.path -ne (Join-Path $InstallDir 'host.cmd') -or
    !(Test-Path -LiteralPath $cfg.path -PathType Leaf) -or @($cfg.allowed_origins).Count -ne 1 -or
    $cfg.allowed_origins[0] -cne 'chrome-extension://koolekhieikakeldlnlpmienbfeejhad/') { throw 'Invalid Plus host manifest.' }
$exists = Test-Path -LiteralPath $key
if ($exists) {
    $current = Get-Item -LiteralPath $key
    if ($current.GetValue('') -ne $file -or $current.SubKeyCount -ne 0 -or $current.ValueCount -ne 1) {
        throw 'A different registration exists. No change made.'
    }
}
if ($Unregister) {
    if ($exists -and $PSCmdlet.ShouldProcess($key,'Unregister this Plus helper')) {
        Remove-Item -LiteralPath $key
    }
} elseif (!$exists -and $PSCmdlet.ShouldProcess($key,'Register this Plus helper')) {
    $null = New-Item -Path $key -Force
    Set-Item -LiteralPath $key -Value $file
}
