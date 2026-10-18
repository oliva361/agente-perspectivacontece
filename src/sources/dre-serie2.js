'use strict';

const http = require('../core/http');
const { parseRss } = require('../core/rss');

/**
 * Diario da Republica - Serie II: anuncios de contratacao publica.
 *
 * E a fonte mais richa em oportunidades para a Perspectivacontece. Num dia
 * normal traz ~264 itens dos quais ~30 sao "Anuncio de procedimento", ou seja,
 * concursos ainda abertos a que podemos concorrer.
 *
 * O link de cada item e o PDF oficial publicado no Journal. E esse link que o
 * utilizador abre para ler e submeter a candidatura, nunca um intermediario.
 */

const FEED_SERIE_II = 'https://files.dre.pt/rss/serie2.xml';

// Padroes de titulo que identificam um anuncio Brief.
const RE_ANUNCIO_PROCEDIMENTO = /^An[úu]ncio de procedimento/i;
const RE_CONCURSO = /^Concurso p[úu]blico/i;
const RE_CONSULTA_MERCADO = /^Consulta de mercado/i;

// Titulo real do feed:
//   "Anuncio de procedimento  n.º 25198/2026  -  Diario da Republica
//    n.º 198/2026, Serie II de 2026-10-13"
const RE_REFERENCIA = /^(.*?n\.?\s*º?\s*[\dA-Za-z\-/]+?)\s*-\s*Di[áa]rio da Rep[úu]blica/i;
const RE_DATA_ISO = /de\s+(\d{4})-(\d{2})-(\d{2})\s*$/;

function extrairValor(texto) {
  if (!texto) return null;
  // "Valor do preco base do procedimento: 207.000,00 EUR"
  const match = texto.match(
    /(?:pre[çc]o base|valor estimado|valor global estimado)[^0-9€]{0,40}([0-9][0-9.\s]*,\d{2})\s*(?:EUR|€)?/i,
  );
  if (!match) return null;
  const numero = Number(match[1].replace(/\s/g, '').replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(numero) ? numero : null;
}

function eConcurso(titulo) {
  return (
    RE_ANUNCIO_PROCEDIMENTO.test(titulo) ||
    RE_CONCURSO.test(titulo) ||
    RE_CONSULTA_MERCADO.test(titulo)
  );
}

/**
 * O titulo do feed e apenas "Anuncio de procedimento n.º X - Diario da Republica
 * n.º Y/2026, Serie II de Z". O que descreve o concurso esta na ementa:
 * "<Entidade> <Objeto do procedimento>."
 *
 * Devolve { entidade, objeto }.
 */
function partirEmenta(ementa) {
  if (!ementa) return { entidade: null, objeto: null };
  const limpo = ementa.replace(/\s+/g, ' ').trim();
  const match = limpo.match(/^(.{3,150}?)\.\s+[A-ZÀ-Þ]/);
  if (match) {
    return { entidade: match[1].trim(), objeto: limpo.slice(match[0].length).trim() };
  }
  // Sem separacao clara: e tudo objeto e nao ha entidade confiavel.
  return { entidade: null, objeto: limpo };
}

async function recolher({ log } = {}) {
  const xml = await http.fetchText(FEED_SERIE_II, { timeoutMs: 45000 });
  const feed = parseRss(xml);

  const candidatos = [];
  for (const item of feed.itens) {
    if (!eConcurso(item.titulo)) continue;
    if (!item.link) continue;

    const refMatch = item.titulo.match(RE_REFERENCIA);
    const referencia = refMatch ? refMatch[1].replace(/\s+/g, ' ').trim() : null;
    const dataMatch = item.titulo.match(RE_DATA_ISO);
    const dataPublicacao = dataMatch ? `${dataMatch[1]}-${dataMatch[2]}-${dataMatch[3]}` : null;

    const ementa = item.descricao || null;
    const { entidade, objeto } = partirEmenta(ementa);

    // Titulo util: a referencia oficial seguida do objeto do procedimento.
    const tituloBase = objeto ? (referencia ? `${referencia} — ${objeto}` : objeto) : item.titulo;
    const titulo = tituloBase.length > 300 ? `${tituloBase.slice(0, 297)}...` : tituloBase;

    candidatos.push({
      origem: 'dr-serie2',
      tipo: 'concurso',
      categoria: 'contratacao',
      referencia: referencia || item.titulo,
      titulo,
      ementa,
      entidade,
      url: item.link,
      data_publicacao: dataPublicacao,
      valor_estimado: extrairValor(ementa),
      valor_texto: null,
      raw: { feed: feed.titulo, tituloFeed: item.titulo },
    });
  }

  if (log) {
    log(`${feed.itens.length} itens no Diario do Dia; ${candidatos.length} anuncios de procedimento.`);
  }
  return candidatos;
}

module.exports = {
  recolher,
  nome: 'Diario da Republica - Serie II (anuncios de contratacao)',
  id: 'dr-serie2',
  url: FEED_SERIE_II,
  oficial: true,
};