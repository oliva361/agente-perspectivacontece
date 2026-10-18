#!/usr/bin/env node
'use strict';

/**
 * Guarda a chave do OpenRouter no ficheiro .env.
 *
 * Uso:  node scripts/guardar-chave.js
 *
 * A chave e escrita sem eco no ecra e sem passar por interpretadores de shell,
 * para nao haver espaco para erros de escaping.
 */

const fs = require('node:fs');
const path = require('node:path');
const readline = require('node:readline');

const RAIZ = path.resolve(__dirname, '..');
const FICHEIRO_ENV = path.join(RAIZ, '.env');
const EXEMPLO = path.join(RAIZ, '.env.example');

if (!fs.existsSync(FICHEIRO_ENV)) {
  fs.copyFileSync(EXEMPLO, FICHEIRO_ENV);
  console.log('Foi criado o ficheiro .env a partir do exemplo.');
}

// Impede que o que se escreve apareca no ecra.
const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
  terminal: true,
});
rl._writeToOutput = function _writeToOutput(stringToWrite) {
  if (stringToWrite.startsWith('CHAVE_OPENROUTER')) rl.output.write('\n');
  else rl.output.write(stringToWrite);
};

function guardar(chave) {
  let conteudo = fs.readFileSync(FICHEIRO_ENV, 'utf8');
  const linha = `OPENROUTER_API_KEY=${chave}`;

  if (/^OPENROUTER_API_KEY=.*$/m.test(conteudo)) {
    conteudo = conteudo.replace(/^OPENROUTER_API_KEY=.*$/m, linha);
  } else {
    conteudo = `${linha}\n${conteudo}`;
  }

  fs.writeFileSync(FICHEIRO_ENV, conteudo, { mode: 0o600 });
}

rl.question('Cola a tua chave do OpenRouter (comeca por sk-or-) e carrega Enter: ', (resposta) => {
  rl.close();

  const chave = resposta.trim().replace(/^["']|["']$/g, '');

  if (!chave) {
    console.log('\nNada foi escrito: a chave veio vazia.');
    process.exit(1);
  }
  if (!chave.startsWith('sk-or-')) {
    console.log('\nIsso nao parece uma chave do OpenRouter (deveria comecar por "sk-or-").');
    console.log('Nada foi escrito. Confirma a chave e volta a tentar.');
    process.exit(1);
  }

  guardar(chave);

  console.log('\nChave guardada em .env (so este utilizador pode ler).');
  console.log('Agora arranca a app:  npx electron . --no-sandbox');
  process.exit(0);
});