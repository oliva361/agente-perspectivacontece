'use strict';

const test = require('node:test');
const assert = require('node:assert');

const empresas = require('../src/sources/empresas');
const gazeteiro = require('../src/core/gazeteiro');
const {
  diplomasBaseDoTopico, termosDaAba, normalizar,
} = require('../src/modules/topicos-legislacao');
const { extrairTemas } = require('../src/modules/leitor-livre');
const { servicosDosTemas } = require('../src/modules/espiao');

/* ---------------- a area do concelho ---------------- */

test('o gazeteiro tira a relacao do endereco do elemento', () => {
  const g = gazeteiro.carregar({
    X: { nome: 'X', caixa: { sul: 0, norte: 1, oeste: 0, leste: 1 },
      fonte_url: 'https://www.openstreetmap.org/relation/5400846' },
    Y: { nome: 'Y', caixa: null, fonte_url: 'https://www.openstreetmap.org/node/1' },
  });
  assert.equal(g.porNome.get('X').relacao, 5400846);
  assert.equal(g.porNome.get('Y').relacao, null);
});

/* ---------------- a consulta ao Overpass ---------------- */

const CAIXA_VFX = [-9.118434, 38.7932508, -8.8415409, 39.0315748];

test('com relacao, a consulta usa a area e nao um rectangulo', () => {
  // Regressao do bug reportado: a caixa de Vila Franca de Xira inclui
  // territorio de Benavila e de Alenquer. Medido no Overpass: pela caixa
  // vinham 65 escritorios, 17 deles de Arruda dos Vinhos, Bucelas e Samora
  // Correia; pela area, 31 e todos do concelho.
  const q = empresas.construirConsulta(empresas.SECTORES.hotelaria, {
    relacao: 5400846, caixa: CAIXA_VFX, limite: 60,
  });
  assert.ok(q.includes('rel(5400846);map_to_area->.zona'), 'tem de pedir a area do limite');
  assert.ok(q.includes('(area.zona);'), 'as clausulas tem de usar a area');
  assert.ok(!q.includes('38.7932508'), 'nao pode vazar a caixa para a consulta');
});

test('a area vem do map_to_area, nao de uma conta feita a mao', () => {
  // O id de uma area e 3600 x relacao mais um offset que depende do OSM.
  // A conta feita a mao dava um id que nao existia e a consulta vinha vazia,
  // em silencio. `map_to_area` e o que o Overpass documenta.
  const q = empresas.construirConsulta(empresas.SECTORES.comercio, { relacao: 5400846 });
  assert.ok(!/area\(id:/.test(q), 'nenhum id de area escrito a mao');
});

test('sem relacao, a consulta usa a caixa na ordem do Overpass', () => {
  const q = empresas.construirConsulta(empresas.SECTORES.hotelaria, {
    caixa: CAIXA_VFX, limite: 60,
  });
  // Overpass espera (sul, oeste, norte, leste).
  assert.ok(q.includes('(38.7932508,-9.118434,39.0315748,-8.8415409)'), q);
  assert.ok(!q.includes('map_to_area'), 'sem relacao nao ha area');
});

test('sem area nem caixa a consulta falha em vez de procurar em todo o lado', () => {
  assert.throws(
    () => empresas.construirConsulta(empresas.SECTORES.hotelaria, { limite: 10 }),
    /sem rela..o do OSM e sem caixa/,
  );
});

test('as etiquetas do sector sao divididas em pedidos que nao estrangulam o OSM', () => {
  // Regressao: o sector "geral" tem nove etiquetas. Num pedido so, o
  // OpenStreetMap passava de um minuto e devolvia zero — a pesquisa parecia
  // dizer que o concelho nao tinha empresas.
  const r = empresas.construirConsultas(empresas.SECTORES.geral, { relacao: 5400846, limite: 60 });
  assert.ok(r.consultas.length >= 3, `esperava varios pedidos, obtive ${r.consultas.length}`);
  assert.ok(r.grupos >= 3, 'as nove etiquetas em pelo menos tres grupos');
  for (const q of r.consultas) {
    // Nenhum pedido pode levar mais do que tres etiquetas.
    const etiquetas = (q.match(/nwr\[/g) || []).length;
    assert.ok(etiquetas <= 3, `pedido com ${etiquetas} etiquetas: ${q.slice(0, 80)}`);
  }
  // E nenhuma etiqueta se perde ao dividir.
  const todas = r.consultas.join('\n');
  for (const clausula of empresas.SECTORES.geral.consulta) {
    assert.ok(todas.includes(clausula), `etiqueta perdida: ${clausula}`);
  }
});

test('a zona grande e dividida em pedidos, e um pedido por celula e grupo', () => {
  // O Algarve sao 8 celulas e o sector geral tem 9 etiquetas em 3 grupos:
  // 24 pedidos. E o que a pesquisa faz sem transcorrer.
  const r = empresas.construirConsultas(empresas.SECTORES.geral, {
    caixa: empresas.ZONAS.Algarve, limite: 60,
  });
  assert.ok(!r.excesso, 'o Algarve cabe no limite de pedidos');
  assert.equal(r.celulas, 8, 'o Algarve e dividido em 8 celulas');
  assert.ok(r.consultas.length === r.celulas * r.grupos,
    `${r.consultas.length} pedidos para ${r.celulas} celulas x ${r.grupos} grupos`);
});

test('uma zona que nao cabe e recusada com a alternativa em vez de andar aos bocados', () => {
  const r = empresas.construirConsultas(empresas.SECTORES.geral, {
    caixa: empresas.ZONAS.Acores, limite: 60,
  });
  assert.ok(r.excesso && r.excesso.pedidos > 0, 'os Acores nao cabem');
  // O custo real: cada celula pede os seus grupos de etiquetas.
  assert.equal(r.excesso.pedidos, r.excesso.celulas * r.excesso.grupos);
  assert.ok(r.excesso.pedidos > 60, `seriam ${r.excesso.pedidos} pedidos — acima do aceitavel`);
});

test('os sectores de contacto pesado nao sao largados de fora', () => {
  // Clinicas e farmacias estao em healthcare e em amenity; retirar o
  // amenity perderia asclinicas privadas que so tem essa etiqueta.
  const saude = empresas.SECTORES.saude;
  assert.ok(saude, 'o sector de saude existe');
  assert.ok(saude.consulta.some((c) => c.includes('healthcare')));
  assert.ok(saude.consulta.some((c) => c.includes('clinic')));
  // Nenhuma consulta pode apanhar "cada casa com nome": seria ruido.
  for (const def of Object.values(empresas.SECTORES)) {
    for (const c of def.consulta) {
      assert.ok(!/^nwr\["name"\]/.test(c), `${def.chave}: consulta sem filtro de tipo`);
    }
  }
});

test('o limite aparece no fim da consulta', () => {
  const q = empresas.construirConsulta(empresas.SECTORES.comercio, {
    relacao: 5400846, limite: 25,
  });
  assert.ok(q.endsWith('out center tags 25;'), q);
});

/* ---------------- temas manuais na consulta ---------------- */

test('os termos dos temas entram no filtro do nome', () => {
  const q = empresas.construirConsulta(empresas.SECTORES.hotelaria, {
    relacao: 5400846, temas: ['ergonomia', 'pousada'], limite: 60,
  });
  assert.ok(q.includes('["name"~"ergonomia|pousada",i]'), q);
  // O filtro tem de estar em todas as clausulas do sector.
  const ocorrencias = q.split('["name"~"ergonomia|pousada",i]').length - 1;
  assert.equal(ocorrencias, empresas.SECTORES.hotelaria.consulta.length);
});

test('os termos do tema sao limpos antes de irem para a regex', () => {
  // Um ponto e um parenteses a mais fariam o Overpass responder 400.
  assert.equal(empresas.regexDeTemas(['hotel (reserva)', 'pousada']), 'hotel \\(reserva\\)|pousada');
  assert.equal(empresas.regexDeTemas(['a']), null, 'termos de 1 letra nao servem');
  assert.equal(empresas.regexDeTemas([]), null);
});

/* ---------------- distancia ao centro ---------------- */

test('a distancia ao centro distingue perto de longe', () => {
  const vfx = { lat: 38.9120642, lon: -8.9889234 };
  // Alenquer, a uns 12 km.
  const perto = empresas.distanciaKm(38.9120642, -8.9889234, 38.7855, -9.1373);
  // Lisboa, a uns 25 km.
  const meio = empresas.distanciaKm(38.9120642, -8.9889234, 38.7223, -9.1393);
  // Faro, a uns 300 km.
  const longe = empresas.distanciaKm(38.9120642, -8.9889234, 37.0194, -7.9304);

  assert.ok(perto > 5 && perto < 25, `perto devia dar ~12 km, deu ${perto}`);
  assert.ok(meio > perto && meio < longe);
  assert.ok(longe > 200, `Faro devia dar mais de 200 km, deu ${longe}`);
  assert.equal(empresas.distanciaKm(NaN, 1, 2, 3), null);
});

/* ---------------- legislacao por tema ---------------- */

test('cada tema de origem tem os seus diplomas de referencia', () => {
  const incendio = diplomasBaseDoTopico('incendios');
  assert.ok(incendio.length > 0, 'o tema de incendio tem diplomas');
  assert.ok(incendio.every((d) => d.origem === 'base'));
  assert.ok(incendio.every((d) => d.referencia && !d.designacao),
    'sem designacao: nao se escreve o que o diploma regula sem fonte');
});

test('a legislacao aceita o rotulo ou a chave do tema', () => {
  assert.deepEqual(
    diplomasBaseDoTopico('Seguranca contra incendio').map((d) => d.referencia),
    diplomasBaseDoTopico('incendios').map((d) => d.referencia),
  );
});

test('um tema que nao existe da lista vazia', () => {
  assert.deepEqual(diplomasBaseDoTopico('Assembleia da Republica'), []);
  assert.deepEqual(diplomasBaseDoTopico(''), []);
});

/* ---------------- os termos de cada aba ---------------- */

const TEMAS = [
  { nome: 'Legislacao', termos: 'sst, incendi', abasLista: ['radar'] },
  { nome: 'Ergonomia', termos: 'ergonomia, posto', abasLista: ['radar', 'empresas'] },
  { nome: 'Desligado', termos: 'nada', abasLista: ['radar', 'empresas'], ativo: 0 },
];

test('cada aba so recebe os termos dos temas que lhe pertencem', () => {
  assert.deepEqual(termosDaAba(TEMAS, 'empresas'), ['ergonomia', 'posto']);
  assert.deepEqual(termosDaAba(TEMAS, 'leitor'), []);
});

test('os temas da base sem coluna de abas ficam no radar', () => {
  // Migracao: uma base criada antes das abas tem `abas` a null.
  assert.deepEqual(termosDaAba([{ nome: 'Antigo', termos: 'seguranca' }], 'radar'), ['seguranca']);
  assert.deepEqual(termosDaAba([{ nome: 'Antigo', termos: 'seguranca' }], 'espiao'), []);
});

test('os termos comparam-se sem acentos nem maiusculas', () => {
  assert.equal(normalizar('Riscos Psicossociais'), 'riscos psicossociais');
});

/* ---------------- os temas nos outros modulos ---------------- */

test('o leitor apanha as frases dos temas do utilizador', () => {
  const texto = 'O empregador deve garantir pausas. '
    + 'A entidade deve disponibilizar um posto de trabalho ergonomico adapted. '
    + 'O contrato preve uma indemnizacao de 15 dias.';
  const achados = extrairTemas(texto, ['ergonomia', 'posto de trabalho']);
  assert.equal(achados.length, 1, 'so a frase do tema interessa');
  assert.ok(achados[0].frase.includes('ergonomico'));
  assert.ok(['ergonomia', 'posto de trabalho'].includes(achados[0].tema));
});

test('o leitor sem temas nao muda nada', () => {
  assert.deepEqual(extrairTemas('Qualquer texto sobre ergonomia.', []), []);
});

test('o espiao junta os termos do utilizador as palavras de servico', () => {
  const lista = servicosDosTemas(['ergonomia', 'auditorias']);
  assert.ok(lista.includes('ergonomia'));
  assert.ok(lista.includes('consultoria'), 'as de origem continuam la');
  assert.equal(new Set(lista).size, lista.length, 'sem repetidos');
});