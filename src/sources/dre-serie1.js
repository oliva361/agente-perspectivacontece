'use strict';

const http = require('../core/http');
const { parseRss } = require('../core/rss');

/**
 * Diario da Republica - Serie I: legislacao.
 *
 * Uma alteracao a um diploma de SST nao e um concurso. E uma oportunidade
 * comercial: permite ir aos clientes atuais dizer que a lei mudou e vender
 * actualizacao de conformidade. Por isso o agente guarda estes diplomas em vez
 * de os descartar.
 */

const FEED_SERIE_I = 'https://files.dre.pt/rss/serie1.xml';

// Titulo do feed: "Decreto-Lei n.º 120/2026  -  Diario da Republica
// n.º 199/2026, Serie I de 2026-10-13"  (data em ISO, nao "13 de outubro de 2026")
const RE_DATA_ISO = /de\s+(\d{4})-(\d{2})-(\d{2})\s*$/;

function parseDataIso(texto) {
  const m = String(texto || '').match(RE_DATA_ISO);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

// Diplomas que mexem em seguranca no trabalho.
const ASSUNTOS_SST =
  /(seguran[çc]a (?:e |no |da )?trabalho|sa[úu]de (?:e |no )?trabalho|sa[úu]de ocupacional|higiene (?:e|,) ?seguran[çc]a|preven[çc][ãa]o|risco (?:profissional|psicossocial)|acidente (?:de |)trabalho|inspec[çc][ãa]o do trabalho|medidas de autoprote[çc][ãa]o|primeiros socorros|combate a inc[êe]ndio|ass[ée]dio|dl 50\/2005|decreto-lei n\.?[ºo] ?91\/2009|decreto-lei n\.?[ºo] ?103\/2003)/i;

async function recolher({ log } = {}) {
  const xml = await http.fetchText(FEED_SERIE_I, { timeoutMs: 45000 });
  const feed = parseRss(xml);

  const candidatos = [];
  for (const item of feed.itens) {
    if (!item.link) continue;
    const texto = `${item.titulo} ${item.descricao || ''}`;
    if (!ASSUNTOS_SST.test(texto)) continue;

    const tituloLimpo = item.titulo.split(' - ')[0].trim();
    candidatos.push({
      origem: 'dr-serie1',
      tipo: 'legislacao',
      categoria: 'legislacao',
      referencia: tituloLimpo,
      titulo: tituloLimpo,
      ementa: item.descricao || null,
      entidade: null,
      url: item.link,
      data_publicacao: parseDataIso(item.titulo) || parseDataIso(feed.descricao),
      raw: { tituloFeed: item.titulo },
    });
  }

  if (log) log(`${feed.itens.length} diplomas publicados; ${candidatos.length} com materia de SST.`);
  return candidatos;
}

module.exports = {
  recolher,
  nome: 'Diario da Republica - Serie I (legislacao)',
  id: 'dr-serie1',
  url: FEED_SERIE_I,
  oficial: true,
};