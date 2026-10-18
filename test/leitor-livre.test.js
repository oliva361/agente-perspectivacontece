'use strict';

const test = require('node:test');
const assert = require('node:assert');

const livre = require('../src/modules/leitor-livre');

test('extrai datas nos tres formatos', () => {
  const texto = 'Prazo: 13 de outubro de 2026. Propostas ate 30/09/2026. Firma em 01.12.2026.';
  const datas = livre.extrairDatas(texto).map((d) => d.data);
  assert.ok(datas.includes('2026-10-13'), 'data por extenso');
  assert.ok(datas.includes('2026-09-30'), 'data com barras');
  assert.ok(datas.includes('2026-12-01'), 'data com pontos');
});

test('rejeita datas impossiveis em vez de as aceitar', () => {
  const datas = livre.extrairDatas('99/99/2026 e 45/13/2020').map((d) => d.data);
  assert.equal(datas.length, 0);
});

test('um prazo descreve a frase certa, nao a anterior', () => {
  // Regressao: a versao anterior pegava na ultima frase antes da data, o que
  // trocava a descricao do prazo pela frase vizinha.
  const texto = 'O concorrente deve possuir licenca DGT. Prazo de entrega: 13/10/2026.';
  const prazos = livre.extrairPrazos(texto);
  assert.equal(prazos.length, 1);
  assert.ok(/Prazo de entrega/.test(prazos[0].descricao),
    `esperava "Prazo de entrega", obtive "${prazos[0].descricao}"`);
  assert.ok(!/licenca DGT/.test(prazos[0].descricao), 'nao pode ser a frase vizinha');
});

test('assinala prazos expirados e urgentes', () => {
  const hoje = new Date();
  const passado = new Date(hoje.getTime() - 10 * 86400000).toISOString().slice(0, 10);
  const futuro = new Date(hoje.getTime() + 5 * 86400000).toISOString().slice(0, 10);

  const p1 = livre.extrairPrazos(`Prazo de entrega: ${passado}.`)[0];
  const p2 = livre.extrairPrazos(`Prazo de entrega: ${futuro}.`)[0];

  assert.equal(p1.expirado, true, 'prazo passado tem de estar expirado');
  assert.equal(p2.urgente, true, 'prazo a 5 dias tem de estar urgente');
  assert.equal(p2.expirado, false);
});

test('uma data sem contexto de prazo nao vira prazo', () => {
  // Uma data qualquer no texto nao e um prazo de submissao.
  const prazos = livre.extrairPrazos('A lei foi publicada a 13 de outubro de 2026 e entrou em vigor.');
  assert.equal(prazos.length, 0);
});

test('extrai valores em euros nos formatos portugueses', () => {
  const v = livre.extrairValores('Preco base: 45.000,00 EUR. Outro: 1.250,50€. Mais: 500 euros.');
  const numeros = v.map((x) => x.valor);
  assert.ok(numeros.includes(45000), `esperava 45000, obtive ${numeros}`);
  assert.ok(numeros.includes(1250.5));
  assert.ok(numeros.includes(500));
});

test('nao inventa valores a partir de numeros soltos', () => {
  const v = livre.extrairValores('O contrato tem 3 anexos e 12 paginas.');
  assert.equal(v.length, 0);
});

test('Decreto-Lei nao e contado tambem como Lei', () => {
  // Regressao: "Decreto-Lei n.º 162/2006" casa com o padrao de Lei e
  // devolvia a mesma referencia duas vezes.
  const d = livre.extrairDiplomas('conforme o Decreto-Lei n.º 162/2006 e a Lei n.º 3/2012');
  const refs = d.map((x) => x.referencia);
  assert.ok(refs.includes('Decreto-Lei n.º 162/2006'));
  assert.ok(refs.includes('Lei n.º 3/2012'));
  assert.equal(refs.filter((r) => r.includes('162/2006')).length, 1);
});

test('extrai normas tecnicas', () => {
  const d = livre.extrairDiplomas('conforme a NP EN ISO 45001 e a ISO 9001:2015');
  const tipos = d.map((x) => x.tipo);
  assert.ok(tipos.includes('Norma'));
});

test('deteta riscos mesmo sem acentuacao', () => {
  // Cadernos de encargos vem muitas vezes sem acentos.
  const r = livre.extrairRiscos('A falta de entrega sujeita a penalizacao de 5%. '
    + 'Os trabalhos regem-se pelo regime juridico do contrato publico.');
  assert.ok(r.length >= 2, `esperava 2 riscos, obtive ${r.length}`);
});

test('deteta obrigacoes sem acentuacao', () => {
  const o = livre.extrairObrigacoes('O seguranca deve entregar o relatorio anual. '
    + 'A entidade obrigara-se a manter o plano atualizado.');
  assert.ok(o.length >= 2);
});

test('a analise gratuita nunca devolve datas inventadas', () => {
  const r = livre.analisarGratuito('Prazo de entrega dos relatorios: 13 de outubro de 2026.');
  assert.equal(r.ok, true);
  for (const p of r.analise.prazos) {
    assert.match(p.data, /^\d{4}-\d{2}-\d{2}$/, 'data tem de estar em ISO');
  }
});

test('a analise gratuita diz o que nao sabe fazer', () => {
  const r = livre.analisarGratuito('O trabalho de seguranca no trabalho comeca em 13/10/2026 e dura seis meses no local do cliente.');
  assert.equal(r.analise.gratuita, true);
  // Ler nao e interpretar: estes campos ficam vazios de proposito.
  assert.deepEqual(r.analise.pontos_a_esclarecer, []);
  assert.deepEqual(r.analise.oportunidades, []);
});

test('a analise gratuita recusa documentos sem texto', () => {
  assert.equal(livre.analisarGratuito('curto demais').ok, false);
  assert.equal(livre.analisarGratuito('').ok, false);
});

test('o resumo nao gasta tokens nem chama nada', () => {
  // smoke: a analise tem de ser sincrona e pura
  const r = livre.analisarGratuito('Prazo de entrega: 13/10/2026. Preco base: 45.000,00 EUR.');
  assert.ok(r.analise.resumo.includes('palavras'));
});