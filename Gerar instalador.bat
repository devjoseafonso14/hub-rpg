@echo off
rem Gera o instalador do HUB de RPG e deixa ele aqui na pasta principal. Duplo clique pra rodar.
cd /d "%~dp0"
set "PATH=%USERPROFILE%\.cargo\bin;%PATH%"
echo Conferindo dependencias...
call npm install --no-audit --no-fund --loglevel=error || goto erro
echo Gerando o instalador. Demora uns minutos...
call npm run instalador || goto erro
echo.
echo Pronto! O instalador esta aqui na pasta principal.
pause
exit /b 0

:erro
echo.
echo Deu erro. Leia a mensagem acima.
pause
