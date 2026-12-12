$ErrorActionPreference = 'Stop'

$vswhere = "${env:ProgramFiles(x86)}\Microsoft Visual Studio\Installer\vswhere.exe"
$vs = & $vswhere -latest -products '*' -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
if (!$vs) { throw 'Visual Studio C++ build tools not found' }

$version = (Get-Content "$vs\VC\Auxiliary\Build\Microsoft.VCRedistVersion.default.txt" -Raw).Trim()
$resources = @{}
Get-ChildItem "$vs\VC\Redist\MSVC\$version\x64\Microsoft.VC*.CRT\*.dll" -File | ForEach-Object {
    $resources.Add($_.FullName, $_.Name)
}
foreach ($dll in 'msvcp140.dll', 'vcruntime140.dll', 'vcruntime140_1.dll') {
    if ($dll -notin $resources.Values) { throw "Missing x64 runtime DLL $dll in MSVC $version" }
}

$target = New-Item -ItemType Directory -Force -Path "$PSScriptRoot\..\src-tauri\target"
@{ bundle = @{ resources = $resources } } | ConvertTo-Json -Depth 3 |
    Set-Content "$target\windows-runtime.json" -Encoding utf8NoBOM
