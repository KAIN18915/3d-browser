# DOM 3D World Browser - Setup and Launch Script (PowerShell)
$ErrorActionPreference = "Stop"

Write-Host "DOM 3D World Browser - Setup and Launch" -ForegroundColor Cyan
Write-Host "======================================" -ForegroundColor Cyan
Write-Host ""

try {
    $nodeVersion = node --version
    Write-Host "Node.js: $nodeVersion" -ForegroundColor Green
} catch {
    Write-Host "Node.js が見つかりません。https://nodejs.org/ をインストールしてください。" -ForegroundColor Red
    Read-Host "Press Enter to exit"
    exit 1
}

npm config set registry "https://registry.npmjs.org/" | Out-Null
npm config set strict-ssl false | Out-Null
$env:NODE_TLS_REJECT_UNAUTHORIZED = "0"

Write-Host "Installing dependencies..." -ForegroundColor Yellow
Get-Process node,electron -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
Start-Sleep -Seconds 1

npm install --no-audit --no-fund

Write-Host "Building TypeScript..." -ForegroundColor Yellow
npx tsc
if ($LASTEXITCODE -ne 0) {
    Write-Host "TypeScript build failed." -ForegroundColor Red
    Read-Host "Press Enter to exit"
    exit 1
}

Write-Host "Copying renderer assets..." -ForegroundColor Yellow
$rendererDist = Join-Path $PWD "dist\renderer"
$vendorDir = Join-Path $rendererDist "vendor"
New-Item -ItemType Directory -Force -Path $rendererDist | Out-Null
New-Item -ItemType Directory -Force -Path $vendorDir | Out-Null
Copy-Item (Join-Path $PWD "src\renderer\index.html") (Join-Path $rendererDist "index.html") -Force
Copy-Item (Join-Path $PWD "src\renderer\app.js") (Join-Path $rendererDist "app.js") -Force

# Bundle THREE.js locally (Electron file:// cannot rely on node_modules relative paths)
$threeDest = Join-Path $vendorDir "three.min.js"
if (-not (Test-Path $threeDest)) {
    Write-Host "Downloading THREE.js..." -ForegroundColor Yellow
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    $threeUrls = @(
        "https://cdnjs.cloudflare.com/ajax/libs/three.js/r164/three.min.js",
        "https://cdn.jsdelivr.net/npm/three@0.164.0/build/three.min.js"
    )
    $downloaded = $false
    foreach ($url in $threeUrls) {
        try {
            Invoke-WebRequest -Uri $url -OutFile $threeDest -UseBasicParsing
            if ((Get-Item $threeDest).Length -gt 10000) {
                $downloaded = $true
                break
            }
        } catch {
            Remove-Item $threeDest -Force -ErrorAction SilentlyContinue
        }
    }
    if (-not $downloaded) {
        Write-Host "WARNING: Could not download THREE.js. 3D view may not render." -ForegroundColor Red
    } else {
        Write-Host "THREE.js ready: $threeDest" -ForegroundColor Green
    }
}

$electronExe = Join-Path $PWD "node_modules\electron\dist\electron.exe"
if (-not (Test-Path $electronExe)) {
    Write-Host ""
    Write-Host "Electron binary missing. Downloading from GitHub..." -ForegroundColor Yellow
    $downloadScript = Join-Path $PWD "scripts\download-electron.ps1"
    if (Test-Path $downloadScript) {
        & $downloadScript -ProjectRoot $PWD
    }
}

if (-not (Test-Path $electronExe)) {
    Write-Host ""
    Write-Host "Electron を自動取得できませんでした。" -ForegroundColor Red
    Write-Host "手動で実行してください:" -ForegroundColor Yellow
    Write-Host "  .\scripts\download-electron.ps1" -ForegroundColor Yellow
    Write-Host ""
    Write-Host "または demo.html を開きます (Electron不要の簡易版):" -ForegroundColor Yellow
    $demoPath = Join-Path $PWD "demo.html"
    if (Test-Path $demoPath) {
        Start-Process $demoPath
    }
    Read-Host "Press Enter to exit"
    exit 0
}

Write-Host "Starting app..." -ForegroundColor Green
& $electronExe (Join-Path $PWD "dist\main\index.js")

Read-Host "Press Enter to exit"
