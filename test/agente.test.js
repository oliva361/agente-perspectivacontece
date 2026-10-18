'use strict';

const test = require('node:test');
const assert = require('node:assert');

const { avaliar, normalizar } = require('../src/pipeline/extract');
const { parseRss, descodificarHtml } = require('../src/core/rss');
const { exportarCsv } = require('../src/export/csv');
const { extrairJson, reconciliar } = require('../src/pipeline/classify');

test('normalizar remove acentos e baixa a caixa', () => {
  assert.equal(normalizar('Protecção Contra Incêndios'), 'protecção contra incendios'.normalize('NFD').replace(/[̀-ͯ]/g, ''));
  assert.equal(normalizar('Higiene  e   Segurança').includes('  '), false);
});

test('anuncio de seguranca no trabalho e claramente relevante', () => {
  const r = avaliar({
    titulo: 'Anuncio de procedimento n.º 25198/2026',
    ementa:
      'Municipio de Vila Franca de Xira Prestacao de servicos de seguranca e higiene '
      + 'no trabalho, formacao em primeiros socorros e medidas de autoproteccao.',
  });
  assert.equal(r.qualificado, true);
  assert.ok(r.score >= 60, `score esperado >= 60, obtido ${r.score}`);
});

test('compra de material clinico por um hospital NAO e oportunidade', () => {
  // Regressao: "saude" + "unidade local de saude" sozinhos davam 32 e passavam
  // o filtro, o que enchiu a lista de falsos positivos.
  const r = avaliar({
    titulo: 'Anuncio de procedimento n.º 25199/2026',
    ementa:
      'Unidade Local de Saude do Alto Alentejo, EPE Aquisicao e fornecimento de '
      + 'trouxas cirurgicas, lencois, resguardos, perneiras e outros materiais.',
  });
  assert.equal(r.qualificado, false, 'nao deve qualificar sem materia de SST');
  assert.ok(r.score < 30, `score esperado < 30, obtido ${r.score}`);
});

test('setor relevante sem materia de SST nao passa', () => {
  const r = avaliar({
    titulo: 'Hotelaria',
    ementa: 'Municipio de Lisboa.tests tests tests tests tests tests tests.',
  });
  assert.equal(r.qualificado, false);
});

test('descodificarHtml resolve entidades numericas e nomeadas', () => {
  assert.equal(descodificarHtml('&#8220;Vida Ativa&#8221;'), '“Vida Ativa”');
  assert.equal(descodificarHtml('a &amp; b &lt;c&gt;'), 'a & b <c>');
  assert.equal(descodificarHtml('n&#186; 12'), 'nº 12');
  assert.equal(descodificarHtml('&#x2014;'), '—');
  assert.equal(descodificarHtml('sem &entidade; aqui'), 'sem &entidade; aqui');
});

test('parseRss extrai itens com CDATA', () => {
  const xml = `<?xml version="1.0"?>
    <rss version="2.0"><channel>
      <title>Teste</title>
      <item>
        <title><![CDATA[Anuncio de procedimento n.º 1/2026  -  Diario]]></title>
        <description><![CDATA[Entidade Objeto do contrato.]]></description>
        <link><![CDATA[https://exemplo.pt/a.pdf]]></link>
      </item>
      <item>
        <title>Segundo</title><description>Desc</description>
        <link>https://exemplo.pt/b.pdf</link>
      </item>
    </channel></rss>`;
  const feed = parseRss(xml);
  assert.equal(feed.itens.length, 2);
  assert.equal(feed.itens[0].titulo, 'Anuncio de procedimento n.º 1/2026  -  Diario');
  assert.equal(feed.itens[0].link, 'https://exemplo.pt/a.pdf');
  assert.equal(feed.itens[1].descricao, 'Desc');
});

test('exportarCsv protege separadores e acentos com BOM', () => {
  const csv = exportarCsv([
    {
      score_relevancia: 80, potencial: 'alto', categoria: 'contratacao', tipo: 'concurso',
      referencia: 'n.º 1/2026', titulo: 'Formacao; com ponto e virgula', entidade: 'Municipio',
      prazo: '2026-11-01', data_publicacao: '2026-10-13', valor_estimado: 1500,
      accao_sugerida: 'Candidatar', justificacao: 'Boa', origem: 'dr-serie2',
      url: 'https://exemplo.pt/x.pdf',
    },
  ]);
  assert.ok(csv.startsWith('\ufeff'), 'deve comecar com BOM para o Excel');
  assert.ok(csv.includes('"Formacao; com ponto e virgula"'), 'ponto e virgula tem de ficar dentro de aspas');
  assert.ok(csv.includes('80'));
});

test('extrairJson sobrevive a ```json e a texto em volta', () => {
  assert.deepEqual(extrairJson('```json\n{"a":1}\n```'), { a: 1 });
  assert.deepEqual(extrairJson('Aqui vai: {"a":2} fim.'), { a: 2 });
  assert.equal(extrairJson('sem json aqui'), null);
});

test('reconciliar descarta indices invalidos e normaliza campos', () => {
  const itens = [{ titulo: 'a' }, { titulo: 'b' }];
  const r = reconciliar(
    { resultados: [
      { indice: 0, score: 130, potencial: 'inventado', prazo: '31-12-2026' },
      { indice: 99, score: 90 },
      { indice: 1, score: '70', potencial: 'alto', relevante: true },
    ] },
    itens,
  );
  assert.equal(r.size, 2, 'indice fora de rango e ignorado');
  assert.equal(r.get(0).score, 100, 'score limitado a 100');
  assert.equal(r.get(0).potencial, 'alto', 'potencial desconhecido e corrigido pelo score');
  assert.equal(r.get(0).prazo, null, 'data invalida rejeitada');
  assert.equal(r.get(1).score, 70);
});