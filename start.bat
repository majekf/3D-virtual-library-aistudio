@echo off
rem Ticha citaren - spustenie dvojklikom. Text je bez diakritiky, aby sa zobrazil spravne v kazdom okne Windows.
setlocal
title Ticha citaren
cd /d "%~dp0"
set "OK=1"

echo.
echo   Ticha citaren
echo   Nadychni sa. Chvilu zostan.
echo.

where node >nul 2>nul || set "OK=0"
if "%OK%"=="0" echo   Chyba Node.js. Stiahni bezplatnu verziu LTS z https://nodejs.org, nainstaluj ju a spusti start.bat znova.
if "%OK%"=="0" pause
if "%OK%"=="0" exit /b 1

if not exist "node_modules\vite" echo   Prve spustenie: stahujem potrebne kniznice, moze to trvat par minut. Treba internet.
if not exist "node_modules\vite" call npm install || set "OK=0"
if "%OK%"=="0" echo   Instalacia zlyhala. Skontroluj pripojenie na internet a skus to znova.
if "%OK%"=="0" pause
if "%OK%"=="0" exit /b 1

if not exist "public\assets\polyhaven" echo   Stahujem textury a modely miestnosti.
if not exist "public\assets\polyhaven" call npm run fetch-assets

set "HOST=127.0.0.1"
set "PORT=3000"
echo.
echo   Spustam aplikaciu. Prehliadac sa otvori sam na http://localhost:3000
echo   Toto okno nechaj otvorene. Aplikaciu ukoncis klavesmi Ctrl+C alebo zatvorenim okna.
echo.

rem Prehliadac sa otvori az vtedy, ked server naozaj odpoveda.
start "" /min cmd /c "for /l %%i in (1,1,90) do (timeout /t 1 /nobreak >nul & curl -s -o nul http://127.0.0.1:3000 && start http://localhost:3000 && exit)"

call npm run dev

echo.
echo   Aplikacia skoncila. Ak sa vobec nespustila, moze byt port 3000 obsadeny inym programom.
pause
