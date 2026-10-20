#!/usr/bin/env bash
# Arranca o Agente Perspectivacontece no macOS.
#
# Nao ha versao compilada para macOS, por isso o codigo e que corre. Precisa
# de Node.js 18 ou superior (https://nodejs.org) e, na primeira vez, de
# internet para instalar as dependencias.
#
# A base de dados e o .env ficam nesta pasta, para a poderes levar para outro
# computador.
set -euo pipefail

PROJETO="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$PROJETO"

if ! command -v npx >/dev/null 2>&1; then
  echo "Erro: 'npx' nao encontrado. Instala o Node.js em https://nodejs.org" >&2
  read -r -p "Prime Enter para sair..." _
  exit 1
fi

if [ ! -d node_modules/electron ]; then
  echo "Primeira execucao: a instalar as dependencias. Precisa de internet. Pode demorar uns minutos..."
  npm install
fi

if [ ! -f .env ]; then
  cp .env.example .env
  echo "Foi criado o ficheiro .env. Abre-o e coloca a tua chave OPENROUTER_API_KEY."
fi

exec npx electron . "$@"
