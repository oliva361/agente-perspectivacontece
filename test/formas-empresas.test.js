'use strict';

// Rede desligada: o OpenStreetMap e trocado por uma resposta falsa. Assim
// estes testes correm sempre, sem depender do serviço público.

const test = require('node:test');
const assert = require('node:assert');

const http = require('../src/core/http');

/** Duas empresas de hotel em Sintra, como o Overpass as devolveria. */
const OVERPASS_FALSO = JSON.stringify({
  version: 0.6,
  elements: [
    {
      type: 'node',
      id: 101,
      lat: 38.7975,
      lon: -9.3904,
      tags: {
        name: 'Hotel de Teste',
        tourism: 'hotel',
        phone: '+351 210 000 000',
        website: 'https://hotel-testexemplo.pt',
        email: 'geral@hotel-testexemplo.pt',
        'addr:city': 'Sintra',
        'addr:street': 'Rua de Teste',
        'addr:postcode': '2710-000',
      },
    },
    {
      type: 'way',
      id: 102,
      center: { lat: 38.8021, lon: -9.3802 },
      tags: {
        name: 'Pensao de Teste',
        tourism: 'guest_house',
        phone: '+351 219 000 000',
        'addr:town': 'Sintra',
      },
    },
    // Uma coisa sem nome: nao e uma empresa e nao deve aparecer.
    { type: 'node', id: 103, lat: 38.799, lon: -9.391, tags: { highway: 'crossing' } },
  ],
});

let pedidosFeitos = 0;
http.fetchText = async () => {
  pedidosFeitos += 1;
  return OVERPASS_FALSO;
};

const empresas = require('../src/sources/empresas');

/* ------------------------------------------------------------------ */

/**
 * Estas duas regras existem por causa de um erro que o utilizador viu:
 * "encontrados.filter is not a function" na aba Espião.
 *
 * porNome devolve uma lista; porMunicipio e porSetor devolvem um objecto com
 * a lista dentro (contactos), porque tambem trazem avisos e contagens. Os
 * handlers da aplicacao tratam-nos de formas diferentes — e foi essa
 * diferenca que rebentou. Estes testes fixam a forma de cada um para que
 * nenhuma mudanca a torne ambigua outra vez.
 */

test('porNome devolve uma lista de empresas', async () => {
  const r = await empresas.porNome('Hotel de Teste', { limite: 5 });
  assert.ok(Array.isArray(r), 'a lista tem de ser mesmo uma lista');
});

test('porMunicipio devolve um objecto com a lista em contactos', async () => {
  const r = await empresas.porMunicipio('hotelaria', 'Sintra', { limite: 10 });

  assert.ok(!Array.isArray(r), 'esta funcao nao devolve a lista directamente');
  assert.ok(r && typeof r === 'object');
  assert.ok(Array.isArray(r.contactos), 'a lista esta em contactos');
  assert.ok(['area', 'caixa'].includes(r.via), 'diz como pesquisou');

  // A lista traz as empresas com nome; o que nao tem nome nao entra.
  assert.equal(r.contactos.length, 2);
  assert.ok(r.contactos.some((c) => c.nome === 'Hotel de Teste'));
  assert.ok(r.contactos.every((c) => c.nome));

  // E traz avisos, que um handler pode mostrar e o outro esqueceu.
  assert.ok('aviso' in r, 'o aviso da pesquisa parcial e parte do resultado');
  assert.ok('parcial' in r);
});

test('porSetor devolve o mesmo formato que porMunicipio', async () => {
  const r = await empresas.porSetor('hotelaria', 'Grande Lisboa', { limite: 10 });
  assert.ok(r && typeof r === 'object');
  assert.ok(Array.isArray(r.contactos), 'a lista esta em contactos');
});

test('um municipio fora do gazeteiro da erro de leitura, nao de codigo', async () => {
  await assert.rejects(
    () => empresas.porMunicipio('hotelaria', 'FicçãoVille', { limite: 5 }),
    /gazeteiro/i,
    'a mensagem explica o que está errado, em vez de rebentar com um TypeError',
  );
});

test('um sector desconhecido tambem explica-se', async () => {
  await assert.rejects(
    () => empresas.porMunicipio('nao-existe', 'Sintra', { limite: 5 }),
    /Sector desconhecido/,
  );
});

test('os dados do teste batem certo com a resposta falsa', () => {
  assert.ok(pedidosFeitos > 0, 'os testes falaram sem tocar na rede');
});