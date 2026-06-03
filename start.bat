@echo off
echo DOM 3D World Browser - Setup and Launch
echo ======================================
echo.

REM Check if node_modules exists
if not exist "node_modules\" (
    echo Installing dependencies...
    npm install
    if errorlevel 1 (
        echo Failed to install dependencies.
        pause
        exit /b 1
    )
)

echo Building TypeScript...
npm run build
if errorlevel 1 (
    echo Build failed.
    pause
    exit /b 1
)

echo.
echo Starting DOM 3D World Browser...
npm start

pause
