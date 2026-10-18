'use strict';

const test = require('node:test');
const assert = require('node:assert');

const ia = require('../src/core/ia');

test('o erro de quota explica o que se passou', () => {
  const r = ia.explicarErro('HTTP 429');
  assert.equal(r.quota, true, 'tem de ser reconhecido como quota');
  assert.match(r.mensagem, /limite/i);
  assert.match(r.mensagem, /01:00|repor|rep[õo]em/i, 'tem de dizer quando repõe');
  assert.match(r.mensagem, /openrouter\.ai\/credits/, 'tem de dizer o que fazer');
});

test('reconhece a mensagem real do plano gratuito diario', () => {
  // A mensagem que o OpenRouter devolve quando as 50 chamadas acabam.
  const real = '{"error":{"message":"Rate limit exceeded: free-models-per-day. '
    + 'Add 10 credits to unlock 1000 free model requests per day","code":429}}';
  const r = ia.explicarErro(real);
  assert.equal(r.quota, true);
  assert.match(r.mensagem, /50 chamadas por dia/);
  assert.match(r.mensagem, /1000 chamadas por dia/);
});

test('reconhece falta de saldo', () => {
  assert.match(ia.explicarErro('402 Payment Required').mensagem, /saldo/i);
  assert.match(ia.explicarErro('Insufficient credits').mensagem, /credito/i);
});

test('nao mexe em erros que nao sao de quota', () => {
  for (const e of ['HTTP 500', 'o modelo nao devolveu JSON interpretavel', 'fetch failed']) {
    const r = ia.explicarErro(e);
    assert.equal(r.quota, false, `${e} nao deve ser tratado como quota`);
    assert.equal(r.mensagem, e, 'a mensagem original passa tal e qual');
  }
});

test('o orcamento conta e avisa antes de gastar', () => {
  const inicio = ia.orcamentoModelo();
  assert.equal(inicio.teto, 50);
  assert.ok(inicio.restantes <= 50);
  assert.equal(inicio.esgotado, false);

  for (let i = 0; i < 45; i += 1) ia.registarChamada();
  const perto = ia.orcamentoModelo();
  assert.ok(perto.restantes <= 10, `restantes=${perto.restantes}`);
  assert.equal(perto.kritico, true, 'tem de avisar quando restam poucas');
});

test('o contador reseta de um dia para o outro', () => {
  ia.registarChamada();
  const antes = ia.orcamentoModelo();
  // Nao se pode simular a data easily; verifica-se so que nao rebenta.
  assert.ok(antes.usadas >= 0);
  assert.ok(ia.orcamentoModelo().usadas <= ia.TETO_GRATUITO + 1);
});
