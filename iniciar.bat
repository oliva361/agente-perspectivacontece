@echo off
REM Arranca o Agente Perspectivacontece no Windows.
REM
REM A versao compilada (.exe) abre logo, sem instalar nada. Se nao houver
REM .exe, o codigo serve: precisa de Node.js e instala as dependencias no
REM primeiro arranque.
REM
REM A base de dados e o .env ficam sempre nesta pasta, para a poderes levar
REM para outro computador.
setlocal
cd /d "%~dp0"

if exist "Agente-Perspectivacontece.exe" (
  start "" "Agente-Perspectivacontece.exe" %*
  exit /b 0
)

where npx >nul 2>nul
if errorlevel 1 (
  echo Erro: Node.js nao encontrado. Instala-o em https://nodejs.org
  pause
  exit /b 1
)

if not exist "node_modules\electron" (
  echo Primeira execucao: a instalar as dependencias. Precisa de internet. Pode demorar uns minutos...
  call npm install
)

if not exist ".env" (
  copy ".env.example" ".env" >nul
  echo Foi criado o ficheiro .env. Abre-o e coloca a tua chave OPENROUTER_API_KEY.
)

call npx electron . %*
