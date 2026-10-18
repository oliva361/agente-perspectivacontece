'use strict';

/** CSV separado por ponto e virgula — o que o Excel em portugues espera. */

function escapar(valor) {
  if (valor === null || valor === undefined) return '';
  const texto = String(valor);
  if (/[;"\n\r]/.test(texto)) {
    return `"${texto.replace(/"/g, '""')}"`;
  }
  return texto;
}

const COLUNAS = [
  ['Score', (o) => o.score_relevancia],
  ['Potencial', (o) => o.potencial],
  ['Categoria', (o) => o.categoria],
  ['Tipo', (o) => o.tipo],
  ['Referencia', (o) => o.referencia],
  ['Titulo', (o) => o.titulo],
  ['Entidade', (o) => o.entidade],
  ['Prazo', (o) => o.prazo],
  ['Publicacao', (o) => o.data_publicacao],
  ['Valor EUR', (o) => o.valor_estimado],
  ['Accao sugerida', (o) => o.accao_sugerida],
  ['Justificacao', (o) => o.justificacao],
  ['Fonte', (o) => o.origem],
  ['Link oficial', (o) => o.url],
];

function exportarCsv(itens) {
  // BOM para o Excel reconhecer UTF-8 e nao mostrar acentos a partir.
  const cabecalho = COLUNAS.map(([nome]) => escapar(nome)).join(';');
  const linhas = itens.map((o) => COLUNAS.map(([, getter]) => escapar(getter(o))).join(';'));
  return `﻿${[cabecalho, ...linhas].join('\r\n')}\r\n`;
}

module.exports = { exportarCsv };