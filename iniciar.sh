#!/usr/bin/env bash
# Arranca o Agente Perspectivacontece.
#
# Duas vias:
#   1. Versao empacotada (AppImage) — e o que vai na pen. Abre logo, sem
#      Node.js instalado.
#   2. Versao com codigo — precisa de Node.js. Instala as dependencias no
#      primeiro arranque.
#
# A base de dados e o .env ficam sempre ao lado do executavel, para a pasta
# poder ser levada para outro computador com tudo dentro.
set -euo pipefail

PROJETO="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$PROJETO"

APPIMAGE="$PROJETO/Agente-Perspectivacontece.AppImage"

if [ -f "$APPIMAGE" ]; then
  chmod +x "$APPIMAGE" 2>/dev/null || true
  exec "$APPIMAGE" "$@"
fi

if ! command -v npx >/dev/null 2>&1; then
  echo "Erro: 'npx' nao encontrado. Instala o Node.js, ou usa o AppImage." >&2
  exit 1
fi

if [ ! -d node_modules/electron ]; then
  echo "Primeira execucao: a instalar as dependencias. Pode demorar uns minutos..."
  npm install
fi

if [ ! -f .env ]; then
  cp .env.example .env
  echo "Foi criado o ficheiro .env. Abre-o e coloca a tua chave OPENROUTER_API_KEY."
fi

exec npx electron . "$@"
