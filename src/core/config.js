'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..');

/**
 * Versao empacotada (AppImage): o codigo vive dentro do app.asar, que e
 * somente leitura. Os dados do utilizador — base de dados, .env, gazeteiro —
 * tem de ficar ao lado do executavel, para a pasta poder ser levada para
 * outro computador com tudo dentro.
 *
 * Cada forma de execucao diz a sua onde esta o executavel:
 *   - AppImage: o runtime exporta APPIMAGE com o caminho do ficheiro .AppImage
 *   - Electron portatil (Windows): PORTABLE_EXECUTABLE_DIR
 *   - desenvolvimento: a propria pasta do projecto
 */
function pastaDoExecutavel() {
  if (process.env.AGENTE_PORTAVEL_DIR) return process.env.AGENTE_PORTAVEL_DIR;
  if (process.env.PORTABLE_EXECUTABLE_DIR) return process.env.PORTABLE_EXECUTABLE_DIR;
  if (process.env.APPIMAGE) return path.dirname(process.env.APPIMAGE);
  if (process.env.ARGV0) return path.dirname(process.env.ARGV0);
  return null;
}

const PORTABLE_DIR = pastaDoExecutavel();

/** Pasta de dados do utilizador: base de dados, backups e gazeteiro. */
const DATA_DIR = process.env.AGENTE_DATA_DIR || path.join(PORTABLE_DIR || ROOT, 'data');

/**
 * Se a pasta de dados nao for gravavel — a app a correr de dentro de um
 * pacote so de leitura, por exemplo — os dados vao para a pasta do utilizador.
 * Perder a base de dados e pior do que nao a ter onde se esperava.
 */
function pastaGravavel(preferida) {
  try {
    fs.mkdirSync(preferida, { recursive: true });
    return preferida;
  } catch {
    const alternativa = path.join(os.homedir(), '.perspectivacontece');
    fs.mkdirSync(alternativa, { recursive: true });
    return alternativa;
  }
}

const DATA_DIR_GRAVAVEL = pastaGravavel(DATA_DIR);

/**
 * Ficheiros .env por ordem de preferencia. O primeiro que existir e o que
 * conta — assim a chave de uma versao empacotada vive ao lado do executavel,
 * num ficheiro de texto que o utilizador pode editar, e nao dentro do binario.
 */
function candidatosEnv() {
  return [
    process.env.AGENTE_ENV_FILE,
    PORTABLE_DIR ? path.join(PORTABLE_DIR, '.env') : null,
    path.join(ROOT, '.env'),
  ].filter(Boolean);
}

function loadDotEnv() {
  for (const file of candidatosEnv()) {
    if (!fs.existsSync(file)) continue;
    for (const rawLine of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eq = line.indexOf('=');
      if (eq === -1) continue;
      const key = line.slice(0, eq).trim();
      let value = line.slice(eq + 1).trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      if (!(key in process.env)) process.env[key] = value;
    }
    return file;
  }
  return null;
}

const ENV_FILE = loadDotEnv();

if (process.env.AGENTE_DEBUG === '1') {
  console.error('[config] executavel em:', PORTABLE_DIR || ROOT);
  console.error('[config] pasta de dados:', DATA_DIR_GRAVAVEL);
  console.error('[config] ficheiro .env:', ENV_FILE || 'nenhum');
}

const config = {
  root: ROOT,
  /** Pasta do executavel quando a app e portatil (AppImage). */
  portableDir: PORTABLE_DIR,
  /** Ficheiro .env que foi lido, se algum. */
  envFile: ENV_FILE,
  dataDir: DATA_DIR_GRAVAVEL,
  dbPath: path.join(DATA_DIR_GRAVAVEL, 'agente.db'),

  openrouter: {
    apiKey: process.env.OPENROUTER_API_KEY || '',
    baseUrl: process.env.OPENROUTER_BASE_URL || 'https://openrouter.ai/api/v1',
    model: process.env.AGENTE_MODEL || 'anthropic/claude-sonnet-4.5',
    referer: 'https://perspectivacontece.pt',
    title: 'Agente Perspectivacontece',
  },

  scan: {
    // Abaixo deste score pre-selecao, o item nem chega ao modelo de IA.
    prefilterMinScore: Number(process.env.AGENTE_PREFILTER_MIN || 18),
    // Score final minimo (0-100) para gravar como oportunidade.
    relevanceMinScore: Number(process.env.AGENTE_SCORE_MIN || 45),
    // Quantos itens enviar ao modelo num unico pedido.
    aiBatchSize: Number(process.env.AGENTE_AI_BATCH || 12),
    // Dias de legislacao para tras a analisar na Serie I.
    legislationDays: Number(process.env.AGENTE_LEGISLATION_DAYS || 30),
    httpTimeoutMs: Number(process.env.AGENTE_HTTP_TIMEOUT || 30000),
  },

  hasAiKey: () => Boolean(config.openrouter.apiKey),
};

module.exports = config;