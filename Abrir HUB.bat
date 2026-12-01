@echo off
rem Abre o HUB de RPG em modo dev. Duplo clique pra rodar.
cd /d "%~dp0"
set "PATH=%USERPROFILE%\.cargo\bin;%PATH%"
rem Sempre confere as dependencias: depois de um git pull pode ter pacote novo.
echo Conferindo dependencias...
call npm install --no-audit --no-fund --loglevel=error || goto erro
echo Abrindo o HUB de RPG. Esta janela fecha junto com o app.
call npm run tauri dev || goto erro
exit /b 0

:erro
echo.
echo Deu erro. Leia a mensagem acima.
pause
