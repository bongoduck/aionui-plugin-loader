@echo off
echo ============================================================
echo   AionUI Plugin Loader - 1-Click Uninstall
echo ============================================================
echo.
node "%~dp0..\src\loader-cli.mjs" uninstall %*
set "EC=%ERRORLEVEL%"
echo.
if "%EC%"=="0" (
    echo [DONE] Loader removed cleanly (your plugins folder is preserved).
    timeout /t 3 /nobreak >nul
) else (
    echo [EXIT CODE %EC%] Operation did not complete. See message above.
    pause
)
exit /b %EC%
