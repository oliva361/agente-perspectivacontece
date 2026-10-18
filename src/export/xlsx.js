'use strict';

const ExcelJS = require('exceljs');
const fs = require('node:fs');
const path = require('node:path');

/**
 * Exporta a carteira completa para UM ficheiro Excel que e sempre o mesmo.
 *
 * O ficheiro e reescrito do zero a partir da base, nao acumulado no ficheiro.
 * A razao: se o export falhasse a meio, um ficheiro "acumulado" ficaria com
 * linhas a menos e nunca mais se corrigia. Aqui a base e a verdade e o
 * ficheiro e sempre uma imagem completa dela.
 */

const CABECALHOS = [
  { chave: 'nome', cabecalho: 'Empresa', largura: 38 },
  { chave: 'setor', cabecalho: 'Sector', largura: 24 },
  { chave: 'morada', cabecalho: 'Morada', largura: 46 },
  { chave: 'localidade', cabecalho: 'Localidade', largura: 18 },
  { chave: 'telefone', cabecalho: 'Telefone', largura: 20 },
  { chave: 'email', cabecalho: 'Email', largura: 32 },
  { chave: 'website', cabecalho: 'Website', largura: 34 },
  { chave: 'completo', cabecalho: 'Dados', largura: 12, calculado: (c) => qualidade(c) },
  { chave: 'origem_pesquisa', cabecalho: 'Encontrado por', largura: 30 },
  { chave: 'registo', cabecalho: 'Registado em', largura: 14, formatado: (c) => dataCurta(c.registado_em) },
  { chave: 'fonte_url', cabecalho: 'Ver no mapa', largura: 20, link: true },
  { chave: 'notas', cabecalho: 'Notas', largura: 30 },
];

/**
 * "Dados" = o que a empresa oferece, para se poder filtrar no Excel.
 * A morada conta: um contacto sem morada nem telefone nao serve para
 * correspondencia, mesmo que tenha site.
 */
function qualidade(contacto) {
  const n = ['telefone', 'email', 'website'].filter((c) => contacto[c]).length;
  if (!contacto.morada) return 'Só nome';
  if (n === 3) return 'Completo';
  if (n === 2) return 'Bom';
  if (n === 1) return 'Parcial';
  return 'Só morada';
}

function dataCurta(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('pt-PT');
}

async function exportarCarteira(contactos, destino) {
  const livro = new ExcelJS.Workbook();
  livro.creator = 'Agente Perspectivacontece';
  livro.created = new Date();

  const folha = livro.addWorksheet('Carteira');

  folha.columns = CABECALHOS.map((c) => ({
    header: c.cabecalho,
    key: c.chave,
    width: c.width,
  }));

  // Cabecalho fixo e legivel mesmo com milhares de linhas.
  const cab = folha.getRow(1);
  cab.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
  cab.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F6BB8' } };
  cab.alignment = { vertical: 'middle' };
  cab.height = 22;
  folha.views = [{ state: 'frozen', ySplit: 1 }];

  for (const contacto of contactos) {
    const linha = {};
    for (const col of CABECALHOS) {
      if (col.formatado) linha[col.chave] = col.formatado(contacto);
      else if (col.calculado) linha[col.chave] = col.calculado(contacto);
      else linha[col.chave] = contacto[col.chave] || '';
    }
    folha.addRow(linha);
  }

  // Filtros automaticos: e um ficheiro para trabalhar, nao um dump.
  if (contactos.length) {
    folha.autoFilter = {
      from: { row: 1, column: 1 },
      to: { row: 1 + contactos.length, column: CABECALHOS.length },
    };
  }

  folha.getColumn('email').alignment = { wrapText: false };
  for (const [indice, contacto] of contactos.entries()) {
    const i = indice + 2;
    const email = folha.getRow(i).getCell('email');
    if (email.value) {
      email.value = { text: email.value, hyperlink: `mailto:${email.value}` };
      email.font = { color: { argb: 'FF1F6BB8' }, underline: true };
    }
    const site = folha.getRow(i).getCell('website');
    if (site.value) {
      site.value = { text: site.value, hyperlink: site.value };
      site.font = { color: { argb: 'FF1F6BB8' }, underline: true };
    }
    const mapa = folha.getRow(i).getCell('fonte_url');
    if (mapa.value) {
      mapa.value = { text: 'Abrir', hyperlink: mapa.value };
      mapa.font = { color: { argb: 'FF1F6BB8' }, underline: true };
    }
  }

  // Folha de resumo.
  const resumo = livro.addWorksheet('Resumo');
  const comEmail = contactos.filter((c) => c.email).length;
  const comTel = contactos.filter((c) => c.telefone).length;
  const comSite = contactos.filter((c) => c.website).length;

  resumo.columns = [{ width: 30 }, { width: 14 }];
  resumo.addRow(['Carteira de empresas', contactos.length]).font = { bold: true, size: 13 };
  resumo.addRow([]);
  resumo.addRow(['Empresas registadas', contactos.length]);
  resumo.addRow(['Com email', comEmail]);
  resumo.addRow(['Com telefone', comTel]);
  resumo.addRow(['Com website', comSite]);
  resumo.addRow(['Actualizado em', dataCurta(new Date().toISOString())]);
  resumo.addRow([]);
  resumo.addRow(['Fonte dos dados', 'OpenStreetMap (ODbL) — contributors.openstreetmap.org']);
  resumo.addRow(['Aviso', 'Moradas, telefones e websites publicados pelas próprias empresas. '
    + 'Confirma sempre o contacto antes de enviar.']);

  for (const linha of resumo.getRows(1, resumo.rowCount)) {
    linha.alignment = { wrapText: true, vertical: 'top' };
  }

  fs.mkdirSync(path.dirname(destino), { recursive: true });
  await livro.xlsx.writeFile(destino);
  return { caminho: destino, total: contactos.length };
}

module.exports = { exportarCarteira, qualidade };