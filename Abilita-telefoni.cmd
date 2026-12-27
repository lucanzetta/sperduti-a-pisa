@echo off
setlocal
rem Permette ai telefoni della rete locale di raggiungere il gioco Sperduti a Pisa (solo Node, solo porta 4321).
rem Per tornare indietro: Abilita-telefoni.cmd togli
net session >nul 2>&1
if errorlevel 1 (
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -ArgumentList '%~1 ' -Verb RunAs"
  exit /b
)
netsh advfirewall firewall delete rule name="Sperduti a Pisa 4321" >nul 2>&1
if /i "%~1"=="togli" (
  echo Regola tolta. I telefoni non possono piu' collegarsi.
  pause
  exit /b
)
for /f "delims=" %%N in ('where node') do if not defined NODO set "NODO=%%N"
if not defined NODO (
  echo Node non trovato. Nessuna modifica.
  pause
  exit /b 1
)
netsh advfirewall firewall add rule name="Sperduti a Pisa 4321" dir=in action=allow protocol=TCP localport=4321 remoteip=localsubnet program="%NODO%" profile=private,public
if errorlevel 1 (echo Regola non creata.) else (echo Fatto. Ora avvia Avvia.cmd e inquadra il QR.)
pause
