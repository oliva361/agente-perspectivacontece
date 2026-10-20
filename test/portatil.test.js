'use strict';

/**
 * Versao portatil.
 *
 * O objectivo e que a pasta do projecto possa ser levada para outro
 * computador e la abrir com a mesma base de dados e a mesma chave. Para isso
 * a pasta de dados e o .env tem de ser resolvidos a partir de onde esta o
 * executavel — e nao a partir de onde esta o codigo, que numa versao
 * empacotada vive dentro de um pacote so de leitura.
 *
 * Estes testes correm a configuracao em processos separados, porque cada
 * processo le as variaveis de ambiente uma unica vez.
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const RAIZ = path.resolve(__dirname, '..');

/**
 * Carrega src/core/config.js num processo novo, com o ambiente indicado, e
 * devolve as pastas que ele resolveu.
 */
function resolverConfig(ambiente = {}) {
  const script = `
    const config = require(${JSON.stringify(path.join(RAIZ, 'src', 'core', 'config.js'))});
    console.log(JSON.stringify({
      dataDir: config.dataDir,
      dbPath: config.dbPath,
      envFile: config.envFile,
      portableDir: config.portableDir,
    }));
  `;
  const saida = execFileSync(process.execPath, ['-e', script], {
    env: { ...process.env, AGENTE_DEBUG: '0', ...ambiente },
    encoding: 'utf8',
  });
  return JSON.parse(saida.trim().split('\n').pop());
}

test('sem nenhuma variavel, os dados ficam na pasta do projecto', () => {
  const config = resolverConfig({ AGENTE_DATA_DIR: '', AGENTE_PORTAVEL_DIR: '', APPIMAGE: '', PORTABLE_EXECUTABLE_DIR: '' });
  assert.strictEqual(config.dataDir, path.join(RAIZ, 'data'));
  assert.strictEqual(config.dbPath, path.join(RAIZ, 'data', 'agente.db'));
});

test('num AppImage, os dados ficam ao lado do executavel', () => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'agente-portatil-'));
  const appimage = path.join(pasta, 'Agente-Perspectivacontece.AppImage');
  const config = resolverConfig({ APPIMAGE: appimage, AGENTE_DATA_DIR: '', AGENTE_PORTAVEL_DIR: '' });
  assert.strictEqual(config.portableDir, pasta);
  assert.strictEqual(config.dataDir, path.join(pasta, 'data'));
  assert.strictEqual(config.dbPath, path.join(pasta, 'data', 'agente.db'));
  fs.rmSync(pasta, { recursive: true, force: true });
});

test('no Windows portatil, os dados ficam ao lado do .exe', () => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'agente-portatil-'));
  const config = resolverConfig({ PORTABLE_EXECUTABLE_DIR: pasta, AGENTE_DATA_DIR: '', APPIMAGE: '' });
  assert.strictEqual(config.portableDir, pasta);
  assert.strictEqual(config.dataDir, path.join(pasta, 'data'));
  fs.rmSync(pasta, { recursive: true, force: true });
});

test('o .env e lido de ao lado do executavel', () => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'agente-portatil-'));
  const env = path.join(pasta, '.env');
  fs.writeFileSync(env, 'AGENTE_MODEL=modelo-de-teste\n');
  const config = resolverConfig({ APPIMAGE: path.join(pasta, 'Agente.AppImage'), AGENTE_DATA_DIR: '' });
  assert.strictEqual(config.envFile, env);
  fs.rmSync(pasta, { recursive: true, force: true });
});

test('AGENTE_DATA_DIR tem prioridade sobre tudo o resto', () => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'agente-portatil-'));
  const config = resolverConfig({
    AGENTE_DATA_DIR: pasta,
    APPIMAGE: path.join(pasta, 'Agente.AppImage'),
    PORTABLE_EXECUTABLE_DIR: pasta,
  });
  assert.strictEqual(config.dataDir, pasta);
  fs.rmSync(pasta, { recursive: true, force: true });
});
