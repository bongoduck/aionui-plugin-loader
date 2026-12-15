@echo off
echo ============================================================
echo   AionUI Plugin Loader - 1-Click Install / Re-Apply
echo ============================================================
echo.
node "%~dp0..\src\loader-cli.mjs" apply %*
set "EC=%ERRORLEVEL%"
echo.
if "%EC%"=="0" (
    echo [DONE] Plugin Loader active and AionUI restarted.
    timeout /t 3 /nobreak >nul
) else (
    echo [EXIT CODE %EC%] Operation did not complete. See message above.
    pause
)
exit /b %EC%
