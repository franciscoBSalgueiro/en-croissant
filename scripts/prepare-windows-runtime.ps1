$ErrorActionPreference = 'Stop'

$vswhere = "${env:ProgramFiles(x86)}\Microsoft Visual Studio\Installer\vswhere.exe"
$vs = & $vswhere -latest -products '*' -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
if (!$vs) { throw 'Visual Studio C++ build tools not found' }

$arch = "$([System.Runtime.InteropServices.RuntimeInformation]::OSArchitecture)".ToLower()
$version = (Get-Content "$vs\VC\Auxiliary\Build\Microsoft.VCRedistVersion.default.txt" -Raw).Trim()
$target = New-Item -ItemType Directory -Force -Path "$PSScriptRoot\..\src-tauri\target"
$runtimeDir = Join-Path $target 'windows-runtime'
if (Test-Path $runtimeDir) { Remove-Item -Recurse -Force $runtimeDir }
New-Item -ItemType Directory -Force -Path $runtimeDir | Out-Null

$resources = @{}
Get-ChildItem "$vs\VC\Redist\MSVC\$version\$arch\Microsoft.VC*.CRT\*.dll" -File | ForEach-Object {
    Copy-Item -Path $_.FullName -Destination (Join-Path $runtimeDir $_.Name) -Force
    $resources.Add("target/windows-runtime/$($_.Name)", $_.Name)
}
foreach ($dll in 'msvcp140.dll', 'vcruntime140.dll', 'vcruntime140_1.dll') {
    if ($dll -notin $resources.Values) { throw "Missing $arch runtime DLL $dll in MSVC $version" }
}

$json = @{ bundle = @{ resources = $resources } } | ConvertTo-Json -Depth 3
[System.IO.File]::WriteAllText(
    (Join-Path $target 'windows-runtime.json'),
    $json,
    [System.Text.UTF8Encoding]::new($false)
)
