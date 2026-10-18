'use strict';

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..');
const DATA_DIR = process.env.AGENTE_DATA_DIR || path.join(ROOT, 'data');

fs.mkdirSync(DATA_DIR, { recursive: true });

function loadDotEnv() {
  const file = path.join(ROOT, '.env');
  if (!fs.existsSync(file)) return;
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
}

loadDotEnv();

const config = {
  root: ROOT,
  dataDir: DATA_DIR,
  dbPath: path.join(DATA_DIR, 'agente.db'),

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