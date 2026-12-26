#Requires -Version 5.1
<#
.SYNOPSIS
Installs local English to Chinese translation and optional streaming recognition.
.DESCRIPTION
Use a dedicated local cache and live folder. Stop existing workers before updating.
-Offline disables downloads. -Speech includes the recognition model and its runtime.
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory)][ValidateNotNullOrEmpty()][string] $LiveDir,
    [Parameter(Mandatory)][ValidateNotNullOrEmpty()][string] $CacheDir,
    [switch] $Offline,
    [switch] $Speech
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
if ([Environment]::OSVersion.Platform -ne [PlatformID]::Win32NT -or -not [Environment]::Is64BitOperatingSystem) {
    throw 'The bundled-runtime installer requires Windows x64.'
}
$LiveDir = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($LiveDir)
$CacheDir = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($CacheDir)

function Assert-PackageDigest([string] $Path, [string] $Expected) {
    $actual = (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash
    if ($actual -ne $Expected) {
        throw "SHA-256 mismatch for $Path. Expected $Expected, got $actual. Check the archive before retrying."
    }
}

function Get-VerifiedArchive([string] $Url, [string] $Digest) {
    $name = [IO.Path]::GetFileName(([Uri] $Url).AbsolutePath)
    $dest = Join-Path $CacheDir $name
    if ([IO.File]::Exists($dest)) {
        Assert-PackageDigest $dest $Digest
        return $dest
    }
    if ($Offline) { throw "Offline archive missing: $dest" }
    Write-Host "Downloading $name"
    $part = Join-Path $CacheDir ([Guid]::NewGuid().ToString('N') + '.part')
    $protocol = [Net.ServicePointManager]::SecurityProtocol
    try {
        if ($PSVersionTable.PSVersion.Major -eq 5) {
            [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
        }
        Invoke-WebRequest -UseBasicParsing -Uri $Url -OutFile $part -TimeoutSec 600
        Assert-PackageDigest $part $Digest
        [IO.File]::Move($part, $dest)
        return $dest
    } finally {
        if ($PSVersionTable.PSVersion.Major -eq 5) {
            [Net.ServicePointManager]::SecurityProtocol = $protocol
        }
        if ([IO.File]::Exists($part)) { [IO.File]::Delete($part) }
    }
}

# Verify every selected archive before extracting any executable.
[void][IO.Directory]::CreateDirectory($CacheDir)
$runtime = Get-VerifiedArchive 'https://www.python.org/ftp/python/3.12.10/python-3.12.10-embed-amd64.zip' '4acbed6dd1c744b0376e3b1cf57ce906f9dc9e95e68824584c8099a63025a3c3'
$mt = Get-VerifiedArchive 'https://argos-net.com/v1/translate-en_zh-1_9.argosmodel' '433e7c4f034d87fbe2353161e05f18646d7999452f801a4e1f0378522b9850ab'
$wheels = @(
    Get-VerifiedArchive 'https://files.pythonhosted.org/packages/43/41/6de68c7fa81a76d9807dd548d3fea8f62d42fe2158adbb3886e427ffd72a/ctranslate2-4.9.5-cp312-cp312-win_amd64.whl' '606b3b1cfe5a7ed4c67c1075f1d1ee64e7d0fb4827b290da855bd12941ceba30'
    Get-VerifiedArchive 'https://files.pythonhosted.org/packages/2d/57/8aeaf160312f7f489dea47ab61e430b5cb051f59a98ae68b7133ce8fa06a/numpy-2.3.5-cp312-cp312-win_amd64.whl' '86945f2ee6d10cdfd67bcb4069c1662dd711f7e2a4343db5cecec06b87cf31aa'
    Get-VerifiedArchive 'https://files.pythonhosted.org/packages/53/e8/1f393fa258c0f26d284e8d511b928106754871d2b62a1bb3365aaf220540/pyyaml-6.0.5-cp312-cp312-win_amd64.whl' 'f570b8a68c24563f835c398a63114daabc93edac6d96500018bf944ebe6b3e17'
    Get-VerifiedArchive 'https://files.pythonhosted.org/packages/b5/78/47be22c27976afed9f88cb9bcdb225abb37991c1ff442a9234e64e7a3d23/sentencepiece-0.2.3-cp312-cp312-win_amd64.whl' '972af959c63cde446210a8935524806820c253afa4b0a97d83c206b857085f44'
)
$asr = '-'
if ($Speech) {
    $wheels += Get-VerifiedArchive 'https://files.pythonhosted.org/packages/17/1c/c257f40d17c228c627961f7d65fbb2aa4397c7393cb6779b99eeb32f9947/sherpa_onnx_core-2.0.4-py3-none-win_amd64.whl' 'c4ae7a06bedc35b52f1278c2dbddd5d33758ae0573a11357bcf87577c8502574'
    $wheels += Get-VerifiedArchive 'https://files.pythonhosted.org/packages/3a/a0/496e2d83b04c884fe992bcccce93fc586b11769de85df724111fac96cfec/sherpa_onnx-2.0.4-cp312-cp312-win_amd64.whl' 'ede4c032ce527c953138c226e91228ed987c790987b7ac8c11b37da37ef66779'
    $asr = Get-VerifiedArchive 'https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-x-asr-160ms-streaming-zipformer-transducer-zh-en-punct-int8-2026-06-05.tar.bz2' '8a6fca056e1a342546edd78be4d50274e2c01898e7b8ae8fc336f6410319c399'
}

# The official embedded Python zip is flat. Leave the host and worker scripts intact.
Add-Type -AssemblyName System.IO.Compression.FileSystem
$pythonDir = Join-Path $LiveDir 'python'
[void][IO.Directory]::CreateDirectory($pythonDir)
$archive = [IO.Compression.ZipFile]::OpenRead($runtime)
try {
    foreach ($item in $archive.Entries) {
        if ($item.FullName -ne $item.Name) { throw 'Unexpected directory in the embedded Python archive.' }
        $file = Join-Path $pythonDir $item.Name
        [IO.Compression.ZipFileExtensions]::ExtractToFile($item, $file, $true)
    }
} finally {
    $archive.Dispose()
}
[IO.File]::WriteAllLines((Join-Path $pythonDir 'python312._pth'),
    [string[]]@('python312.zip', '.', 'Lib\site-packages'), [Text.Encoding]::ASCII)
$python = Join-Path $pythonDir 'python.exe'

# Install only the pinned wheel layouts, without pip, build hooks or user-site packages.
$extract = @"
from pathlib import Path
import shutil
import sys
import tarfile
import zipfile

root = Path(sys.argv[1]).resolve()
mt, asr, *wheels = sys.argv[2:]
site = root / 'python' / 'Lib' / 'site-packages'


def unpack(source, destination):
    if not destination.resolve().is_relative_to(root):
        raise ValueError('Unexpected archive path')
    destination.parent.mkdir(parents=True, exist_ok=True)
    with source, destination.open('wb') as output:
        shutil.copyfileobj(source, output)


for wheel in wheels:
    with zipfile.ZipFile(wheel) as archive:
        for entry in archive.infolist():
            if entry.is_dir():
                continue
            name = entry.filename.split('.data/data/', 1)[-1]
            unpack(archive.open(entry), site / name)

with zipfile.ZipFile(mt) as archive:
    for name in ('README.md', 'metadata.json', 'sentencepiece.model', 'model/config.json',
                 'model/model.bin', 'model/shared_vocabulary.json'):
        unpack(archive.open('translate-en_zh-1_9/' + name), root / 'mt' / 'en_zh' / name)

if asr != '-':
    wanted = {'decoder.onnx', 'encoder.int8.onnx', 'joiner.int8.onnx', 'tokens.txt', 'README.md'}
    prefix = Path(asr).name.removesuffix('.tar.bz2') + '/'
    with tarfile.open(asr, 'r|bz2') as archive:
        for entry in archive:
            name = entry.name.removeprefix(prefix)
            if entry.isfile() and name in wanted:
                unpack(archive.extractfile(entry), root / 'english-160' / name)
                wanted.remove(name)
    if wanted:
        raise RuntimeError('Missing recognition files: ' + ', '.join(sorted(wanted)))
"@
$extract | & $python -I -B -S - $LiveDir $mt $asr @wheels
if ($LASTEXITCODE -ne 0) { throw 'Could not extract models. Stop running workers and retry.' }

# A fresh interpreter must be able to import the native dependencies.
$check = 'import numpy, yaml, sentencepiece, ctranslate2'
if ($Speech) { $check += '; import sherpa_onnx' }
& $python -I -B -S -c $check
if ($LASTEXITCODE -ne 0) { throw 'Native modules could not be loaded. See docs/models.md.' }
Write-Host "Verified local runtime in $LiveDir (speech: $($Speech.IsPresent))."
