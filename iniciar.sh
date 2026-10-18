#!/usr/bin/env bash
# Arranca o Agente Perspectivacontece como aplicacao de janela.
#
# Se existirem varias versoes do Node no sistema, usa a do Electron.
set -euo pipefail

PROJETO="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

if ! command -v npx >/dev/null 2>&1; then
  echo "Erro: 'npx' nao encontrado. Instala o Node.js." >&2
  exit 1
fi

cd "$PROJETO"

if [ ! -d node_modules/electron ]; then
  echo "Primeira execucao: a instalar as dependencias. Pode demorar uns minutos..."
  npm install
fi

if [ ! -f .env ]; then
  cp .env.example .env
  echo "Foi criado o ficheiro .env. Abre-o e coloca a tua chave OPENROUTER_API_KEY."
fi

exec npx electron . "$@"