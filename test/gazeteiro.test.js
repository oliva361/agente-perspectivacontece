'use strict';

const test = require('node:test');
const assert = require('node:assert');

const gazeteiro = require('../src/core/gazeteiro');
const empresas = require('../src/sources/empresas');
const fs = require('node:fs');
const path = require('node:path');

/** Gazeteiro minimo para testar sem depender do ficheiro gerado. */
const FIXTURE = {
  Sintra: {
    nome: 'Sintra', distrito: 'Lisboa', latitude: 38.8355, longitude: -9.3522,
    caixa: { sul: 38.69, norte: 39.06, oeste: -9.47, leste: -9.19 },
    fonte_url: 'https://www.openstreetmap.org/relation/123',
  },
  Vila: {
    nome: 'Vila', distrito: 'Lisboa', latitude: 38.7, longitude: -9.4,
    caixa: { sul: 38.68, norte: 38.72, oeste: -9.42, leste: -9.38 },
    fonte_url: 'https://www.openstreetmap.org/relation/456',
  },
  Chaves: {
    nome: 'Chaves', distrito: 'Vila Real', latitude: 41.7399, longitude: -7.4715,
    caixa: { sul: 41.59, norte: 41.88, oeste: -7.83, leste: -7.09 },
    fonte_url: 'https://www.openstreetmap.org/relation/789',
  },
  SemCaixa: { nome: 'SemCaixa', distrito: 'Beja', latitude: 38.0, longitude: -7.9, caixa: null },
};

test('indexa municipios e agrupa por distrito', () => {
  const g = gazeteiro.carregar(FIXTURE);
  assert.equal(g.disponivel, true);
  assert.equal(g.municipios.length, 4);

  const porDistrito = gazeteiro.agruparPorDistrito(g.municipios);
  assert.equal(porDistrito.length, 3, 'três distritos distintos no fixture');
});

test('porNomeExato encontra e respeita as caixas', () => {
  const g = gazeteiro.carregar(FIXTURE);
  assert.equal(g.porNome.get('Sintra').distrito, 'Lisboa');
  assert.deepEqual(g.porNome.get('Chaves').caixa.sul, 41.59);
  assert.equal(g.porNome.has('sintra'), false, 'a busca e exacta, com acentos');
});

test('chave normaliza acentos e maiusculas', () => {
  assert.equal(gazeteiro.chave('  Vila  '), gazeteiro.chave('vila'));
  assert.equal(gazeteiro.chave('Bragança'), gazeteiro.chave('Braganca'));
});

test('um municipio sem caixa e aceite, mas fica assinalado', () => {
  const g = gazeteiro.carregar(FIXTURE);
  assert.equal(g.porNome.get('SemCaixa').caixa, null);
  assert.ok(g.municipios.every((m) => 'caixa' in m));
});

test('o caminho do gazeteiro aponta para data/gazeteiro', () => {
  assert.ok(gazeteiro.FICHEIRO.endsWith(path.join('data', 'gazeteiro', 'municipios.json')));
});

test('cada sector tem chave propria para nao perder o rotulo', () => {
  for (const [chave, def] of Object.entries(empresas.SECTORES)) {
    assert.equal(def.chave, chave, `sector ${chave} sem chave correspondente`);
    assert.ok(def.rotulo && def.rotulo.length > 5);
    assert.ok(Array.isArray(def.consulta) && def.consulta.length > 0);
  }
});

test('os 12 sectores/zonas fixas continuam disponiveis como alternativa', () => {
  assert.ok(Object.keys(empresas.ZONAS).length >= 10);
  for (const zona of Object.keys(empresas.ZONAS)) {
    const [oeste, sul, leste, norte] = empresas.ZONAS[zona];
    assert.ok(sul < norte, `${zona}: sul tem de ser menor que norte`);
    assert.ok(oeste < leste, `${zona}: oeste tem de ser menor que leste`);
  }
});

test('a ficha de contacto so usa morada publicada, nunca coordenadas', () => {
  // Regressao: coordenadas como "morada" pareciam um endereco e nao eram.
  const fontes = fs.readFileSync(
    path.join(__dirname, '..', 'src', 'sources', 'empresas.js'), 'utf8');
  assert.ok(
    !/moradaDe\(tags, lat, lon\)/.test(fontes),
    'moradaDe nao pode receber coordenadas',
  );
  assert.ok(/function moradaDe\(tags\)/.test(fontes), 'moradaDe so usa etiquetas addr:*');
});

test('zonas fixas usam a ordem [oeste, sul, leste, norte]', () => {
  // Lisboa: oeste -9.30, sul 38.68, leste -9.05, norte 38.80
  const l = empresas.ZONAS.Lisboa;
  assert.deepEqual(l, [-9.30, 38.68, -9.05, 38.80]);
  const [oeste, sul, leste, norte] = l;
  assert.ok(oeste < leste && sul < norte);
});