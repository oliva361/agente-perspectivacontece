'use strict';

const { XMLParser } = require('fast-xml-parser');

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  trimValues: true,
  parseTagValue: false,
  // O RSS do DR usa CDATA em title/description/link.
  cdataPropName: '__cdata',
});

const ENTIDADES = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
  eacute: 'é', ecirc: 'ê', agrave: 'à', atilde: 'ã', otilde: 'õ',
  ccedil: 'ç', uacute: 'ú', aacute: 'á', iacute: 'í', oacute: 'ó',
  uuml: 'ü', laquo: '«', raquo: '»', ldquo: '“', rdquo: '”',
  ndash: '–', mdash: '—', hellip: '…', euro: '€', deg: 'º',
  ordm: 'º', ordf: 'ª', rsquo: '’', lsquo: '‘',
};

/** Os feeds trazem entidades HTML por dentro do CDATA; sem isto sobra "&#8220;" no titulo. */
function descodificarHtml(texto) {
  return String(texto).replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z][a-zA-Z0-9]*);/g, (match, entidade) => {
    if (entidade[0] === '#') {
      const codigo = entidade[1] === 'x' || entidade[1] === 'X'
        ? parseInt(entidade.slice(2), 16)
        : parseInt(entidade.slice(1), 10);
      return Number.isFinite(codigo) ? String.fromCodePoint(codigo) : match;
    }
    const valor = ENTIDADES[entidade.toLowerCase()];
    return valor === undefined ? match : valor;
  });
}

function textOf(node) {
  if (node === null || node === undefined) return '';
  if (typeof node === 'string') return node.trim();
  if (typeof node === 'number') return String(node);
  if (Array.isArray(node)) return textOf(node[0]);
  if (typeof node === 'object') {
    if (node['#text'] !== undefined) return String(node['#text']).trim();
    if (node.__cdata !== undefined) return textOf(node.__cdata);
  }
  return '';
}

function parseRss(xml) {
  const doc = parser.parse(xml);
  const channel = doc?.rss?.channel;
  if (!channel) return { titulo: '', descricao: '', itens: [] };

  let items = channel.item;
  if (!items) items = [];
  if (!Array.isArray(items)) items = [items];

  return {
    titulo: textOf(channel.title),
    descricao: textOf(channel.description),
    itens: items.map((item) => ({
      titulo: descodificarHtml(textOf(item.title)),
      descricao: descodificarHtml(textOf(item.description)),
      link: textOf(item.link),
    })),
  };
}

module.exports = { parseRss, descodificarHtml };