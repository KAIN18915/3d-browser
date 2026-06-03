# Downloads Electron Chromium binary directly from GitHub (bypasses npm postinstall TLS issues).
param(
    [string]$ProjectRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path,
    [string]$Version = ""
)

$ErrorActionPreference = "Stop"

function Write-Step([string]$Message) {
    Write-Host $Message -ForegroundColor Yellow
}

function Write-Ok([string]$Message) {
    Write-Host $Message -ForegroundColor Green
}

function Write-Err([string]$Message) {
    Write-Host $Message -ForegroundColor Red
}

Push-Location $ProjectRoot
try {
    $electronDir = Join-Path $ProjectRoot "node_modules\electron"
    $electronExe = Join-Path $electronDir "dist\electron.exe"
    $pathTxt = Join-Path $electronDir "path.txt"

    if (Test-Path $electronExe) {
        Write-Ok "Electron binary already exists: $electronExe"
        return 0
    }

    if (-not (Test-Path $electronDir)) {
        Write-Step "Creating node_modules\electron via npm..."
        npm install electron --save-dev --no-audit --no-fund 2>&1 | Out-Host
    }

    if ([string]::IsNullOrWhiteSpace($Version)) {
        $pkgJsonPath = Join-Path $electronDir "package.json"
        if (Test-Path $pkgJsonPath) {
            $pkg = Get-Content $pkgJsonPath -Raw | ConvertFrom-Json
            $Version = $pkg.version
        } else {
            $rootPkg = Get-Content (Join-Path $ProjectRoot "package.json") -Raw | ConvertFrom-Json
            $Version = ($rootPkg.devDependencies.electron -replace '[^\d.]', '')
        }
    }

    if ([string]::IsNullOrWhiteSpace($Version)) {
        $Version = "30.5.1"
    }

    Write-Step "Downloading Electron v$Version for win32-x64 from GitHub..."

    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    $env:NODE_TLS_REJECT_UNAUTHORIZED = "0"

    $zipName = "electron-v$Version-win32-x64.zip"
    $url = "https://github.com/electron/electron/releases/download/v$Version/$zipName"
    $tempZip = Join-Path $env:TEMP $zipName
    $tempExtract = Join-Path $env:TEMP "electron-extract-$Version"

    if (Test-Path $tempExtract) {
        Remove-Item -Recurse -Force $tempExtract -ErrorAction SilentlyContinue
    }

    try {
        Invoke-WebRequest -Uri $url -OutFile $tempZip -UseBasicParsing
    } catch {
        Write-Err "GitHub download failed: $($_.Exception.Message)"
        Write-Host "Try opening in browser: $url" -ForegroundColor Yellow
        return 1
    }

    Write-Step "Extracting..."
    Expand-Archive -Path $tempZip -DestinationPath $tempExtract -Force

    $distDir = Join-Path $electronDir "dist"
    if (Test-Path $distDir) {
        Remove-Item -Recurse -Force $distDir -ErrorAction SilentlyContinue
    }
    New-Item -ItemType Directory -Force -Path $distDir | Out-Null

    # Zip root contains electron.exe directly
    Copy-Item -Path (Join-Path $tempExtract "*") -Destination $distDir -Recurse -Force

    if (-not (Test-Path $electronExe)) {
        Write-Err "electron.exe not found after extract."
        return 1
    }

    [System.IO.File]::WriteAllText($pathTxt, "dist\electron.exe")

    Write-Ok "Electron binary installed: $electronExe"
    return 0
} finally {
    Pop-Location
}
