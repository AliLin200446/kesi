@echo off
rem Opens the piece full screen in Chrome and opens it again if Chrome closes.
rem To stop: close Chrome (Alt+F4), then close this window within five seconds.
cd /d "%~dp0"
rem Only one at a time: a second Chrome with the same profile would open a new window every few seconds.
tasklist /fi "WINDOWTITLE eq KESI exhibition*" 2>nul | find /i "cmd.exe" >nul && (
  echo The piece is already running.
  timeout /t 5 /nobreak >nul
  exit /b 0
)
title KESI exhibition
set "CHROME="
if exist "%ProgramFiles%\Google\Chrome\Application\chrome.exe" set "CHROME=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if not defined CHROME if exist "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe" set "CHROME=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
if not defined CHROME if exist "%LocalAppData%\Google\Chrome\Application\chrome.exe" set "CHROME=%LocalAppData%\Google\Chrome\Application\chrome.exe"
if not defined CHROME (
  echo Google Chrome was not found. Install it first. This needs a network once.
  pause
  exit /b 1
)
:again
start "" /wait "%CHROME%" --kiosk --no-first-run --no-default-browser-check --disable-session-crashed-bubble --hide-crash-restore-bubble --noerrdialogs --disable-pinch --overscroll-history-navigation=0 --autoplay-policy=no-user-gesture-required --disable-background-networking --disable-component-update --disable-features=Translate --enable-features=IsolateSandboxedIframes:grouping/per-document --user-data-dir="%LocalAppData%\kesi-kiosk" "%~dp0KESI.html"
echo Chrome closed. The piece opens again in 5 seconds. Close this window to stop.
timeout /t 5 /nobreak >nul
goto again
