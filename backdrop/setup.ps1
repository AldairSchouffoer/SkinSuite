# Runs once. Downloads Electron, the program that displays Backdrop, from its official GitHub page
# and checks that the file is the genuine one. Everything stays inside this folder, plus a Start menu shortcut.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$version = '45.8.2'
$sha256 = '995589212d0daceb6e37e828dcc565765c343aba9bf2b7acbc4f912c8b1be3b3'
$url = "https://github.com/electron/electron/releases/download/v$version/electron-v$version-win32-x64.zip"
$runtime = Join-Path $PSScriptRoot 'runtime'
$zip = Join-Path $PSScriptRoot 'electron-download.zip'

try {
    Write-Host 'Setting up Backdrop. This happens once and downloads about 150 MB...'
    Invoke-WebRequest -Uri $url -OutFile $zip -UseBasicParsing
    if ((Get-FileHash $zip -Algorithm SHA256).Hash -ne $sha256) { throw 'The download was damaged. Please try again.' }
    Write-Host 'Unpacking...'
    if (Test-Path $runtime) { Remove-Item $runtime -Recurse -Force }
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    [IO.Compression.ZipFile]::ExtractToDirectory($zip, $runtime)
    Remove-Item $zip

    if ($env:APPDATA) {
        $shell = New-Object -ComObject WScript.Shell
        $link = $shell.CreateShortcut((Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs\Backdrop.lnk'))
        $link.TargetPath = Join-Path $runtime 'electron.exe'
        $link.Arguments = '"' + (Join-Path $PSScriptRoot 'app') + '"'
        $link.IconLocation = Join-Path $PSScriptRoot 'app\icon.ico'
        $link.Save()
    }
    Set-Content (Join-Path $runtime 'ready.txt') $version
    Write-Host 'Done. Opening Backdrop.'
} catch {
    Write-Host "Setup did not finish: $($_.Exception.Message)" -ForegroundColor Red
    exit 1
}
