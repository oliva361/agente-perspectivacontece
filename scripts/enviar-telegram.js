'use strict';
const path = require('node:path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const https = require('node:https');
const initSqlJs = require('sql.js');
const fs = require('node:fs');

const token = process.env.TELEGRAM_BOT_TOKEN;
const chat = process.env.TELEGRAM_CHAT_ID;
if (!token || !chat) {
  console.error('Defina TELEGRAM_BOT_TOKEN e TELEGRAM_CHAT_ID no .env');
  process.exit(1);
}

const dataDir = process.env.AGENTE_DATA_DIR || path.join(__dirname, '..', 'data');
const dbPath = path.join(dataDir, 'agente.db');

function send(text) {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify({ chat_id: chat, text, parse_mode: 'HTML' });
    const req = https.request({
      hostname: 'api.telegram.org',
      path: `/bot${token}/sendMessage`,
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) },
    }, (res) => {
      let body = '';
      res.on('data', (d) => (body += d));
      res.on('end', () => resolve(body));
    });
    req.on('error', reject);
    req.write(data);
    req.end();
  });
}

(async () => {
  const SQL = await initSqlJs();
  const buf = fs.readFileSync(dbPath);
  const db = new SQL.Database(buf);
  const q = (sql) => {
    const res = db.exec(sql);
    if (!res.length) return [];
    const cols = res[0].columns;
    return res[0].values.map((row) => Object.fromEntries(cols.map((c, i) => [c, row[i]])));
  };

  const opps = q("SELECT titulo, entidade, score_relevancia, url FROM oportunidade ORDER BY criado_em DESC LIMIT 5");
  const rads = q("SELECT titulo, rotulos_topicos, url FROM diploma ORDER BY criado_em DESC LIMIT 5");

  let msg = '<b>Agente Perspectivacontece — resumo</b>\n\n';
  msg += '<b>Oportunidades recentes:</b>\n';
  if (opps.length) {
    for (const o of opps) {
      msg += `• ${o.titulo} (${o.entidade || 'fonte'}) — score ${o.score_relevancia || '?'}\n`;
      if (o.url) msg += `  ${o.url}\n`;
    }
  } else msg += 'Sem oportunidades recentes.\n';
  msg += '\n<b>Radar legal recente:</b>\n';
  if (rads.length) {
    for (const r of rads) {
      msg += `• ${r.titulo} (${r.rotulos_topicos || 'tema'})\n`;
      if (r.url) msg += `  ${r.url}\n`;
    }
  } else msg += 'Sem diplomas recentes no radar.\n';

  const r = await send(msg);
  console.log(r);
  db.close();
})();