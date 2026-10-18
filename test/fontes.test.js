'use strict';

/**
 * Testes das fontes, com feeds simulados.
 *
 * Isto existe por causa de um bug real: um `/**` orfao commented-out
 * `eConcurso()` e `extrairValor()`. O ficheiro continuava a compilar — o
 * `node --check` passava — mas a fonte devolvia zero itens e registava
 * "eConcurso is not defined". So um teste que realmente corre a recolha o
 * apanha.
 */

const test = require('node:test');
const assert = require('node:assert');

const http = require('../src/core/http');
const drSerie2 = require('../src/sources/dre-serie2');
const drSerie1 = require('../src/sources/dre-serie1');

const FEED_SERIE_II = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
  <title>Diario do Dia - Serie II</title>
  <description>Diario do Dia - Serie II - 2026-10-13</description>

  <item>
    <title><![CDATA[Anuncio de procedimento  n.º 25198/2026  -  Diario da Republica n.º 198/2026, Serie II de 2026-10-13]]></title>
    <description type="html"><![CDATA[Hotel do Mondego, S.A. Prestacao de servicos de seguranca e higiene no trabalho, formacao em primeiros socorros e medidas de autoproteccao em unidades hoteleiras. Valor do preco base do procedimento: 45.000,00 EUR]]></description>
    <link><![CDATA[https://files.diariodarepublica.pt/2s/2026/10/198000000/0002200023.pdf]]></link>
  </item>

  <item>
    <title><![CDATA[Concurso publico  n.º 25200/2026  -  Diario da Republica n.º 198/2026, Serie II de 2026-10-13]]></title>
    <description type="html"><![CDATA[Municipio de Vila Franca de Xira. Elaboracao de Mapa de Atividades Preventivas e plano de prevencao para os edificios municipais.]]></description>
    <link><![CDATA[https://files.diariodarepublica.pt/2s/2026/10/198000000/0002200099.pdf]]></link>
  </item>

  <item>
    <title><![CDATA[Despacho n.º 12402/2026  -  Diario da Republica n.º 198/2026, Serie II de 2026-10-13]]></title>
    <description type="html"><![CDATA[Provedoria de Justiça. Renovacao da comissao de servicio de dirigentes intermedios.]]></description>
    <link><![CDATA[https://files.diariodarepublica.pt/2s/2026/10/198000000/0002400024.pdf]]></link>
  </item>
</channel></rss>`;

const FEED_SERIE_I = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
  <title>Diario do Dia - Serie I</title>
  <item>
    <title><![CDATA[Decreto-Lei n.º 120/2026  -  Diario da Republica n.º 199/2026, Serie I de 2026-10-13]]></title>
    <description><![CDATA[Altera o regime de seguranca e saude no trabalho em estabelecimentos de alojamento turistico.]]></description>
    <link><![CDATA[https://files.diariodarepublica.pt/1s/2026/10/199000000/0000500006.pdf]]></link>
  </item>
  <item>
    <title><![CDATA[Portaria n.º 432-A/2026/1  -  Diario da Republica n.º 198/2026, Serie I de 2026-10-13]]></title>
    <description><![CDATA[Financas e Ambiente. Revisao das taxas unitarias do imposto sobre os produtos petroliferos.]]></description>
    <link><![CDATA[https://files.diariodarepublica.pt/1s/2026/10/198000000/0000200003.pdf]]></link>
  </item>
</channel></rss>`;

function comFeed(xml) {
  return async (url) => {
    if (url.includes('serie2')) return xml === null ? Promise.reject(new Error('sem rede')) : xml;
    if (url.includes('serie1')) return xml === null ? Promise.reject(new Error('sem rede')) : xml;
    throw new Error(`URL inesperada: ${url}`);
  };
}

test('recolha da Serie II devolve so anuncios, com referencia e data', async () => {
  const original = http.fetchText;
  http.fetchText = comFeed(FEED_SERIE_II);
  try {
    const itens = await drSerie2.recolher();

    // 3 itens no feed, 2 sao anuncios. Um despacho nao e oportunidade.
    assert.equal(itens.length, 2);

    const primeiro = itens[0];
    assert.equal(primeiro.referencia, 'Anuncio de procedimento n.º 25198/2026');
    assert.equal(primeiro.data_publicacao, '2026-10-13');
    assert.equal(primeiro.origem, 'dr-serie2');
    assert.equal(primeiro.categoria, 'contratacao');
    assert.ok(primeiro.url.endsWith('.pdf'), 'o link tem de ser o PDF oficial');
    assert.equal(primeiro.valor_estimado, 45000, 'valor lido do texto em portugues');
    assert.ok(primeiro.titulo.startsWith('Anuncio de procedimento'), 'o titulo comeca pela referencia');
    assert.ok(!/^Di[áa]rio da Rep/.test(primeiro.titulo), 'o titulo nao pode ser o numero do diario');

    // "Hotel do Mondego, S.A." + resto
    // O ponto final e o delimitador, por isso a sigla fica sem ele.
    assert.equal(primeiro.entidade, 'Hotel do Mondego, S.A');
    assert.equal(itens[1].categoria, 'contratacao');
  } finally {
    http.fetchText = original;
  }
});

test('recolha da Serie I filtra diplomas sem materia de SST', async () => {
  const original = http.fetchText;
  http.fetchText = comFeed(FEED_SERIE_I);
  try {
    const itens = await drSerie1.recolher();
    assert.equal(itens.length, 1, 'so o decreto-lei de seguranca e saude no trabalho interessa');
    assert.equal(itens[0].categoria, 'legislacao');
    assert.equal(itens[0].data_publicacao, '2026-10-13');
  } finally {
    http.fetchText = original;
  }
});

test('um aviso de rede da erro em vez de devolver lista vazia', async () => {
  const original = http.fetchText;
  http.fetchText = comFeed(null);
  try {
    await assert.rejects(() => drSerie2.recolher(), /sem rede/);
  } finally {
    http.fetchText = original;
  }
});