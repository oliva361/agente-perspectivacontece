'use strict';

/**
 * Utilitarios de HTML partilhados.
 *
 * Existe porque ja dois sitios precisavam: o leitor de RSS (que traz CDATA
 * com entidades) e o espiao de concorrencia (que recebe paginas de sites
 * reais, com &ccedil;, &atilde;, &eacute;...). Descodificar a mao num deles e
 * deixar o outro com &ccedil; no texto e a forma de a IA receber lixo.
 */

const ENTIDADES = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
  eacute: 'é', ecirc: 'ê', egrave: 'è', euml: 'ë', agrave: 'à', aacute: 'á',
  acirc: 'â', atilde: 'ã', auml: 'ä', aring: 'å', ccedil: 'ç',
  uacute: 'ú', uuml: 'ü', ucirc: 'û', oacute: 'ó', ocirc: 'ô', otilde: 'õ',
  ouml: 'ö', iacute: 'í', iuml: 'ï', ntilde: 'ñ', ordf: 'ª', ordm: 'º',
  laquo: '«', raquo: '»', ldquo: '“', rdquo: '”', lsquo: '‘', rsquo: '’',
  ndash: '–', mdash: '—', hellip: '…', euro: '€', pound: '£',
  deg: '°', middot: '·', bull: '•', trade: '™', reg: '®',
  copy: '©', sect: '§', para: '¶', dagger: '†', permil: '‰',
  shy: '', zwnj: '', zwj: '',
};

const CODIGOS_BASES = { alpha: 1, beta: 2, gamma: 3, delta: 4, epsilon: 5, pi: 3.14159 };

/** Descodifica entidades HTML numericas e nomeadas. */
function descodificar(texto) {
  if (!texto) return '';
  return String(texto).replace(
    /&(#x?[0-9a-fA-F]+|[a-zA-Z][a-zA-Z0-9]*);/g,
    (match, entidade) => {
      if (entidade[0] === '#') {
        const hex = entidade[1] === 'x' || entidade[1] === 'X';
        const codigo = hex ? parseInt(entidade.slice(2), 16) : parseInt(entidade.slice(1), 10);
        if (!Number.isFinite(codigo) || codigo < 0 || codigo > 0x10ffff) return match;
        try {
          return String.fromCodePoint(codigo);
        } catch {
          return match;
        }
      }
      const chave = entidade.toLowerCase();
      if (chave in ENTIDADES) return ENTIDADES[chave];
      // "&ccedil;" vem por vezes sem ponto e virgula.
      if (chave in CODIGOS_BASES) {
        return String.fromCharCode(
          Math.round(CODIGOS_BASES[chave]) + 64,
        );
      }
      return match;
    },
  );
}

/**
 * HTML -> texto legivel por uma pessoa (e por um modelo).
 * Remove o que nao e conteudo e descodifica o que e.
 */
/**
 * HTML -> texto legivel por uma pessoa (e por um modelo).
 *
 * Remove cabecalho, menu e rodape antes do resto: num site tipico sao 60% do
 * texto e nao dizem nada sobre a empresa. Sem isso, o modelo recebia uma pagina
 * de menu e respondia que nao havia conteudo — que era verdade.
 */
function paraTexto(html) {
  if (!html) return '';
  return String(html)
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    // Estrutura sem conteudo de empresa.
    .replace(/<header\b[^>]*>[\s\S]*?<\/header>/gi, ' ')
    .replace(/<footer\b[^>]*>[\s\S]*?<\/footer>/gi, ' ')
    .replace(/<nav\b[^>]*>[\s\S]*?<\/nav>/gi, ' ')
    .replace(/<aside\b[^>]*>[\s\S]*?<\/aside>/gi, ' ')
    .replace(/<form\b[^>]*>[\s\S]*?<\/form>/gi, ' ')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<\/(p|div|li|h[1-6]|tr|td|section|article)>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function textoLimpo(html) {
  return descodificar(paraTexto(html));
}

/** Texto e entidades descodificadas, para uso directo. */
function meta(html, nome) {
  const padroes = [
    new RegExp(`<meta[^>]+name=["']${nome}["'][^>]*content=["']([^"']*)["']`, 'i'),
    new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*name=["']${nome}["']`, 'i'),
    new RegExp(`<meta[^>]+property=["']og:${nome}["'][^>]*content=["']([^"']*)["']`, 'i'),
  ];
  for (const r of padroes) {
    const m = String(html).match(r);
    if (m) {
      const valor = descodificar(m[1]).trim();
      if (valor) return valor;
    }
  }
  return null;
}

function titulo(html) {
  const og = meta(html, 'title');
  if (og) return og;
  const m = String(html).match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  return m ? descodificar(m[1]).replace(/\s+/g, ' ').trim() : null;
}

/** Ligacoes internas do site. */
function paginasInternas(html, base) {
  const vistos = new Set();
  for (const m of String(html).matchAll(/<a[^>]+href=["']([^"'#]+)["']/gi)) {
    try {
      const u = new URL(m[1], base);
      if (u.hostname !== base.hostname) continue;
      if (!['http:', 'https:'].includes(u.protocol)) continue;
      vistos.add(u.pathname.replace(/\/+$/, '') || '/');
    } catch {
      /* ligacao invalida: ignorada */
    }
  }
  return [...vistos].slice(0, 80);
}

module.exports = {
  descodificar, paraTexto, textoLimpo, meta, titulo, paginasInternas,
};