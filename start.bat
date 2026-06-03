@echo off
setlocal EnableDelayedExpansion
echo DOM 3D World Browser - Setup and Launch
echo ======================================
echo.

REM Fix npm certificate issues
npm config set strict-ssl false

REM Check if node_modules exists
if not exist "node_modules\electron" (
    echo Installing dependencies... This may take a few minutes.
    echo.
    call npm install
    if errorlevel 1 (
        echo.
        echo Failed to install dependencies. Trying alternative method...
        call npm install --strict-ssl=false --legacy-peer-deps
        if errorlevel 1 (
            echo.
            echo ERROR: Could not install dependencies.
            echo Please check your internet connection and try again.
            pause
            exit /b 1
        )
    )
    echo.
    echo Dependencies installed successfully!
    echo.
)

echo Building TypeScript...
call npm run build
if errorlevel 1 (
    echo.
    echo Build failed. Checking for TypeScript...
    call npx tsc --version >nul 2>&1
    if errorlevel 1 (
        echo TypeScript not found. Installing...
        call npm install typescript --save-dev
        call npm run build
    ) else (
        echo.
        echo ERROR: Build failed. Please check the error messages above.
        pause
        exit /b 1
    )
)

echo.
echo Starting DOM 3D World Browser...
echo.
call npm start

pause
