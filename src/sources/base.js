'use strict';

const http = require('../core/http');

/**
 * Portal BASE (Instituto dos Mercados Publicos, do Imobiliario e da Construcao).
 *
 * O BASE e uma aplicacao de pagina unica: os resultados so existem depois de
 * JavaScript correr no navegador. Nao ha API publica. Por isso este conector
 * tenta duas coisas, por ordem:
 *
 *   1. endpoints JSON internos, quando existem;
 *   2. como ultimo recurso, devolve zero itens com um aviso honesto.
 *
 * O agente NAO inventa resultados. Se esta fonte falhar, o relatorio diz que
 * falhou. Verificar o BASE continua a ser um passo manual do utilizador ate
 * haver uma via de acesso estavel.
 */

const BASE_URL = 'https://www.base.gov.pt';
const PESQUISA_ANUNCIOS = `${BASE_URL}/Base4/pt/pesquisa?type=anuncios&texto=seguranca+no+trabalho`;

const ENDPOINTS_JSON = [
  `${BASE_URL}/Base4/Service/Pesquisa/GetAnuncios`,
  `${BASE_URL}/api/anuncios`,
];

async function tentarEndpoints() {
  for (const url of ENDPOINTS_JSON) {
    try {
      const resposta = await http.fetchText(url, { timeoutMs: 20000, accept: 'application/json' });
      if (!resposta || !resposta.trim().startsWith('{')) continue;
      const dados = JSON.parse(resposta);
      if (Array.isArray(dados)) return { url, itens: dados };
      if (Array.isArray(dados?.anuncios)) return { url, itens: dados.anuncios };
    } catch {
      // Endpoint seguinte.
    }
  }
  return null;
}

async function recolher({ log } = {}) {
  const encontrado = await tentarEndpoints();

  if (!encontrado) {
    if (log) {
      log('BASE.gov.pt nao expoe dados legiveis sem navegador. Verifica manualmente em ' + PESQUISA_ANUNCIOS);
    }
    return [];
  }

  return encontrado.itens.map((item) => ({
    origem: 'base',
    tipo: 'concurso',
    categoria: 'contratacao',
    referencia: item.referencia || item.numero || item.id,
    titulo: item.titulo || item.objeto || '(sem titulo)',
    ementa: item.ementa || item.objeto || null,
    entidade: item.entidade || item.entidadeAdjudicante || null,
    url: item.url || item.link || PESQUISA_ANUNCIOS,
    data_publicacao: item.dataPublicacao || null,
    valor_estimado: Number.isFinite(Number(item.valor)) ? Number(item.valor) : null,
    raw: item,
  }));
}

module.exports = {
  recolher,
  nome: 'Portal BASE (contratacao publica)',
  id: 'base',
  url: PESQUISA_ANUNCIOS,
  oficial: true,
  melhoravel: true,
};