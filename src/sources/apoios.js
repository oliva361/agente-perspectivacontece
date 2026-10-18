'use strict';

const http = require('../core/http');
const { parseRss } = require('../core/rss');

/**
 * Apoios, programas e parcerias.
 *
 * NOTA SOBRE FIABILIDADE — ler antes de mexer aqui:
 *
 *   Portugal 2030  — feed oficial verificado, responde.
 *   AICEP          — sem resolucao de DNS (aicep.gov.pt). Pode funcionar na tua
 *                    rede; aqui nao responde.
 *   INOV           — o site anuncia /feed/ mas devolve 404. Desligado por
 *                    omissao para nao poluir o log com erros todos os dias.
 *
 * Quando uma fonte nao responde, o scan NAO falha — a fonte e registada como
 * indisponivel e o resto continua. Se quiseres ligar outra, e so acrescentar uma
 * entrada em FONTES com `ligada: true`.
 */

const FONTES = [
  {
    id: 'portugal2030',
    nome: 'Portugal 2030',
    url: 'https://portugal2030.pt/feed/',
    ligada: true,
    oficial: true,
  },
  {
    id: 'aicep',
    nome: 'AICEP',
    url: 'https://www.aicep.gov.pt/pt/aicep/rss',
    ligada: false,
    oficial: true,
    nota: 'Sem DNS na data da ultima verificacao. Liga com ligada: true se responder.',
  },
];

async function recolherDaFonte(fonte, log) {
  try {
    const xml = await http.fetchText(fonte.url, { timeoutMs: 25000 });
    const feed = parseRss(xml);
    if (!feed.itens.length) {
      if (log) log(`${fonte.nome}: feed respondeu mas vazio.`);
      return { itens: [], erro: 'Feed sem itens' };
    }
    const itens = feed.itens
      .filter((item) => item.link && item.titulo)
      .map((item) => ({
        origem: fonte.id,
        tipo: 'apoio',
        categoria: 'apoio',
        referencia: item.link,
        titulo: item.titulo.replace(/\s+/g, ' ').trim(),
        ementa: (item.descricao || '')
          .replace(/<[^>]*>/g, ' ')
          .replace(/\s+/g, ' ')
          .trim() || null,
        entidade: fonte.nome,
        url: item.link,
        data_publicacao: null,
        raw: { feed: fonte.url, titulo: item.titulo },
      }));
    if (log) log(`${fonte.nome}: ${itens.length} itens.`);
    return { itens, erro: null };
  } catch (error) {
    if (log) log(`${fonte.nome}: indisponivel (${error.message}).`);
    return { itens: [], erro: error.message };
  }
}

async function recolher({ log } = {}) {
  const ativas = FONTES.filter((f) => f.ligada);
  const desligadas = FONTES.filter((f) => !f.ligada);

  if (desligadas.length && log) {
    log(`Fontes desligadas por indisponibilidade: ${desligadas.map((f) => f.nome).join(', ')}`);
  }

  const resultados = await Promise.all(ativas.map((fonte) => recolherDaFonte(fonte, log)));
  return resultados.flatMap((r) => r.itens);
}

module.exports = {
  recolher,
  nome: 'Apoios e programas',
  id: 'apoios',
  url: FONTES.filter((f) => f.ligada).map((f) => f.url).join(', '),
  oficial: true,
  fontes: FONTES,
};