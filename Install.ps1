#Requires -Version 5.1
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$InstallDir,
    [string]$CacheDir,
    [switch]$Speech,
    [switch]$WithDownloader,
    [switch]$Offline,
    [switch]$NoRegister
)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
if ([Environment]::OSVersion.Platform -ne [PlatformID]::Win32NT -or ![Environment]::Is64BitProcess -or [Runtime.InteropServices.RuntimeInformation]::OSArchitecture -ne 'X64') {
    throw 'Run from a 64-bit Windows x64 PowerShell.'
}
function Get-DedicatedPath([string]$Path) {
    if ($Path -notmatch '^[a-zA-Z]:[\\/]' -or $Path.Substring(2) -match '[:*?"<>|%&^!\r\n]' -or
        $Path -match '(^|[\\/])(\.{1,2}|[^\\/]*[. ])([\\/]|$)') {
        throw 'Use a plain absolute local folder, for example D:\FluentFramePlus.'
    }
    $full = [IO.Path]::GetFullPath($Path).TrimEnd('\')
    if ($full.Length -lt 4 -or $full -match '\\\.fluent-frame(\\|$)' -or
        ($full + '\').StartsWith($PSScriptRoot + '\',[StringComparison]::OrdinalIgnoreCase)) {
        throw 'Choose a new folder outside the source and original installation.'
    }
    $item = [IO.DirectoryInfo]::new($full)
    while ($null -ne $item) {
        if ($item.Exists -and (($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -or
            (Test-Path -LiteralPath (Join-Path $item.FullName 'com.octopusgarage.fluent_frame.json')) -or
            (Test-Path -LiteralPath (Join-Path $item.FullName 'offline_worker.py')) -or
            (Test-Path -LiteralPath (Join-Path $item.FullName '.ffplus-install')))) {
            throw 'Choose a new target outside any other installation and without junctions.'
        }
        $item = $item.Parent
    }
    return $full
}
$InstallDir = Get-DedicatedPath $InstallDir
if ((Test-Path -LiteralPath $InstallDir) -and
    (!(Test-Path -LiteralPath $InstallDir -PathType Container) -or (Get-ChildItem -LiteralPath $InstallDir -Force | Select-Object -First 1))) {
    throw 'The install directory must be new or empty. Existing data will not be overwritten.'
}
if (!$CacheDir) { $CacheDir = Join-Path $InstallDir 'packages' }
$CacheDir = Get-DedicatedPath $CacheDir
if ($CacheDir -eq $InstallDir -or (($CacheDir + '\').StartsWith($InstallDir + '\',[StringComparison]::OrdinalIgnoreCase) -and
    $CacheDir -ne (Join-Path $InstallDir 'packages'))) { throw 'Use a separate cache or the default packages directory.' }
if (!$NoRegister -and (Test-Path 'HKCU:\Software\Google\Chrome\NativeMessagingHosts\org.fluentframeplus.helper')) {
    throw 'A Plus helper is already registered. Unregister its path first or install with -NoRegister.'
}
$files = @{}
foreach ($line in Get-Content -LiteralPath "$PSScriptRoot\scripts\payload.sha256" -Encoding UTF8) {
    if ($line -cnotmatch '^([a-f0-9]{64})  ((?:(?:extension|live|host-runtime)/[a-zA-Z0-9_./-]+)|LICENSE|host.cmd|scripts/Register-Host.ps1|THIRD_PARTY_NOTICES.md)$') { throw 'Invalid payload list.' }
    $name = $Matches[2]
    $hash = $Matches[1]
    if ($name -match '(^|/)\.' -or $files.ContainsKey($name)) { throw 'Invalid payload path.' }
    $path = Join-Path $PSScriptRoot $name
    if ((Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash -ne $hash) { throw "Source checksum mismatch: $name" }
    $files[$name] = $path
}
foreach ($name in 'extension/manifest.json','host-runtime/index.js','live/gateway.mjs','host.cmd','scripts/Register-Host.ps1','LICENSE') {
    if (!$files.ContainsKey($name)) { throw "Incomplete source: $name" }
}
function Get-CheckedFile([string]$Name,[string]$Url,[string]$Sha256) {
    $path = Join-Path $CacheDir $Name
    if (!(Test-Path -LiteralPath $path -PathType Leaf)) {
        if ($Offline) { throw "Missing offline package: $Name" }
        $part = Join-Path $CacheDir ([guid]::NewGuid().ToString('N') + '.part')
        Write-Host "Downloading $Name"
        Invoke-WebRequest -UseBasicParsing -Uri $Url -OutFile $part -TimeoutSec 600
        if ((Get-FileHash -LiteralPath $part -Algorithm SHA256).Hash -ne $Sha256) { throw "Download checksum mismatch: $Name" }
        [IO.File]::Move($part,$path)
    }
    if ((Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash -ne $Sha256) { throw "Cache checksum mismatch: $Name" }
    return $path
}
$oldTemp = $env:TEMP
$oldTmp = $env:TMP
$oldProtocol = [Net.ServicePointManager]::SecurityProtocol
try {
    $null = [IO.Directory]::CreateDirectory($CacheDir)
    $tmp = [IO.Directory]::CreateDirectory((Join-Path $InstallDir 'data\tmp')).FullName
    $env:TEMP = $env:TMP = $tmp
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    $node = Get-CheckedFile 'node-v24.24.0-win-x64.zip' 'https://nodejs.org/dist/v24.24.0/node-v24.24.0-win-x64.zip' '97cde0e6f2bfc44422cdb37ea507ca06f257b8bd70852ee532d44684e46561fc'
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $zip = [IO.Compression.ZipFile]::OpenRead($node)
    try {
        foreach ($pair in @(@('node.exe','node.exe'),@('LICENSE','NODE-LICENSE'))) {
            $entry = $zip.GetEntry('node-v24.24.0-win-x64/' + $pair[0])
            [IO.Compression.ZipFileExtensions]::ExtractToFile($entry,(Join-Path $InstallDir $pair[1]))
        }
    } finally { $zip.Dispose() }
    if ($WithDownloader) {
        $yt = Get-CheckedFile 'yt-dlp-2026.12.12.exe' 'https://github.com/yt-dlp/yt-dlp/releases/download/2026.12.12/yt-dlp.exe' '4ecf269cf8d492df9a1e5c8b52658a2b531bb18cb7739045229707fa3d8c76b6'
        [IO.File]::Copy($yt,(Join-Path $InstallDir 'yt-dlp.exe'))
    }
    foreach ($name in $files.Keys) {
        $target = Join-Path $InstallDir $name
        $null = [IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($target))
        [IO.File]::Copy($files[$name],$target)
    }
    & "$PSScriptRoot\scripts\Install-Models.ps1" -LiveDir "$InstallDir\live" -CacheDir $CacheDir -Speech:$Speech -Offline:$Offline
    $manifest = [ordered]@{
        name = 'org.fluentframeplus.helper'
        description = 'FluentFrame Plus local helper'
        path = Join-Path $InstallDir 'host.cmd'
        type = 'stdio'
        allowed_origins = @('chrome-extension://koolekhieikakeldlnlpmienbfeejhad/')
    }
    [IO.File]::WriteAllText("$InstallDir\org.fluentframeplus.helper.json",($manifest | ConvertTo-Json),[Text.UTF8Encoding]::new($false))
    [IO.File]::WriteAllText("$InstallDir\.ffplus-install",'FluentFramePlus/0.1')
    if (!$NoRegister) { & "$InstallDir\scripts\Register-Host.ps1" -InstallDir $InstallDir }
    else { Write-Host 'Files installed only. Register the native helper before using Chrome.' }
    Write-Host "Load unpacked in Chrome: $InstallDir\extension"
} finally {
    $env:TEMP = $oldTemp
    $env:TMP = $oldTmp
    [Net.ServicePointManager]::SecurityProtocol = $oldProtocol
}
