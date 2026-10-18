'use strict';

/**
 * Corrige o gazeteiro depois de construido.
 *
 * O Nominatim devolve o nome do distrito tal como esta etiquetado no OSM, e
 * nas regioes autonomas nao devolve nada (Açores e Madeira nao tem distritos).
 * Este script resolve os dois casos sem listas escritas a mao:
 *
 *   - "Distrito de Bragança" -> "Bragança"  (remove o prefixo redundante)
 *   - sem distrito -> regiao, deduzida pela longitude. O continente esta
 *     entre -6 e -9.5, a Madeira entre -16 e -18, os Açores abaixo de -25.
 *
 *   node scripts/arrumar-gazeteiro.js
 */

const fs = require('node:fs');
const path = require('node:path');

const FICHEIRO = path.resolve(__dirname, '..', 'data', 'gazeteiro', 'municipios.json');

function regiaoPorLongitude(lon) {
  if (lon < -20) return 'Açores';
  if (lon < -14) return 'Madeira';
  return 'Continente';
}

/** "Calheta(Açores)" -> "Calheta (Açores)". Espaco antes do parentesis. */
function arrumarNome(nome) {
  return nome.replace(/\s*\(/g, ' (').replace(/\s+/g, ' ').trim();
}

if (!fs.existsSync(FICHEIRO)) {
  console.error('Gazeteiro ainda nao construido. Corre primeiro: node scripts/construir-gazeteiro.js');
  process.exit(1);
}

const bruto = JSON.parse(fs.readFileSync(FICHEIRO, 'utf8'));
const corrigido = {};
let mudados = 0;

for (const [chave, m] of Object.entries(bruto)) {
  if (!m || !m.nome) continue;

  const nome = arrumarNome(m.nome);
  let distrito = m.distrito || null;

  if (distrito) distrito = distrito.replace(/^Distrito\s+de\s+/i, '').trim();

  const regiao = Number.isFinite(m.longitude)
    ? regiaoPorLongitude(m.longitude)
    : (distrito ? 'Continente' : 'Continente');

  const antes = JSON.stringify({ n: m.nome, d: m.distrito });
  corrigido[chave] = { ...m, nome, distrito, regiao };
  if (antes !== JSON.stringify({ n: nome, d: distrito })) mudados += 1;
}

fs.writeFileSync(FICHEIRO, JSON.stringify(corrigido, null, 1), 'utf8');

const resumo = {};
for (const m of Object.values(corrigido)) {
  const chave = m.regiao === 'Continente' ? `Continente/${m.distrito}` : m.regiao;
  resumo[chave] = (resumo[chave] || 0) + 1;
}

console.log(`${Object.keys(corrigido).length} municipios, ${mudados} corrigidos.\n`);
for (const [chave, n] of Object.entries(resumo).sort()) {
  console.log(`  ${chave.padEnd(30)} ${n}`);
}