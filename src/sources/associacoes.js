'use strict';

const http = require('../core/http');
const { textoLimpo } = require('../core/html');

/**
 * Dados de empresas associadas a confederações e associações setoriais.
 *
 * Porquê isto existe: o OpenStreetMap tem poucas empresas portuguesas e
 * poucos contactos. As associações publicam os seus associados com
 * morada, telefone, email e site — dados que a própria empresa
 * disponibilizou publicamente para contacto.
 *
 * Cada fonte declara COMO está escrita a página. Não há um formato único:
 * a APEL põe cada associado num bloco com <strong>, a CCIAP esconde os dados
 * num "popup" com etiquetas, e a AEPSA escreve uma lista corrida de rótulos.
 * Um parser único não os apanha todos — por isso há três leitores e cada fonte
 * escolhe o seu.
 *
 * Os dados são públicos e visíveis a qualquer pessoa. Cada registo guarda
 * a ligação à página de origem, para que qualquer contacto possa ser
 * verificado antes de ser usado.
 */

const CONFEDERACOES = [
  {
    id: 'apel',
    nome: 'APEL — Associação Portuguesa das Indústrias Alimentares',
    setor: 'Restauracao e alimentacao',
    ambito: 'nacional',
    url: 'https://apel.pt/associados/lista/',
    leitor: 'apel',
    contactosPublicados: true,
  },
  {
    id: 'aepsa',
    nome: 'AEPSA — Empresas Portuguesas do Setor do Ambiente',
    setor: 'Ambiente, aguas e residuos',
    ambito: 'nacional',
    url: 'https://aepsa.pt/lista-associados/',
    leitor: 'rotulos',
    contactosPublicados: true,
  },
  {
    id: 'cciap',
    nome: 'CCIAP — Comercio e Industria de Aveiro',
    setor: 'Comercio, industria e servicos',
    ambito: 'Aveiro',
    url: 'https://cciap.pt/diretorio-de-associados/',
    // O directório da raiz tem muito mais empresas do que a página de um
    // sector: 253 contra 8. Os dois são lidos, e a deduplicação desfaz a
    // repetição do que estiver nos dois.
    paginas: [
      'https://cciap.pt/diretorio-de-associados/',
      'https://cciap.pt/diretorio-de-associados/wholesale-and-retail-trade/',
    ],
    leitor: 'popup',
    contactosPublicados: true,
  },
  {
    id: 'ccip',
    nome: 'CCIP — Comercio e Industria do Porto',
    setor: 'Comercio, industria e servicos',
    ambito: 'Porto',
    url: 'https://www.ccip.pt/pt/associados',
    // O directorio divide-se por sector, e cada sector e uma pagina. Sao
    // dez sectores: mais de 1300 empresas, e dez pedidos em vez de 149.
    paginas: [
      'https://www.ccip.pt/pt/associados/associados/comercio',
      'https://www.ccip.pt/pt/associados/associados/industria',
      'https://www.ccip.pt/pt/associados/associados/servicos',
      'https://www.ccip.pt/pt/associados/associados/contabilidade',
      'https://www.ccip.pt/pt/associados/associados/transportes',
      'https://www.ccip.pt/pt/associados/associados/tecnologias-de-informacao',
      'https://www.ccip.pt/pt/associados/associados/produtos-alimentares-bebidas-e-tabaco',
      'https://www.ccip.pt/pt/associados/associados/atividade-bancaria-e-financeira',
      'https://www.ccip.pt/pt/associados/associados/seguros',
    ],
leitor: 'ccip',
    descobrirPaginas: true,
    // O email do associado abre um formulario: nao ha endereco para ler. O
    // que fica publicado e o nome, a actividade, o site e a pessoa de contacto.
    contactosPublicados: false,
  },
  {
    id: 'aped',
    nome: 'APED — Empresas de Distribuicao',
    setor: 'Comercio e distribuicao',
    ambito: 'nacional',
    url: 'https://aped.pt/associados/',
    leitor: 'lista',
    contatosPublicados: false,
  },
  {
    id: 'apcc',
    nome: 'APCC — Centros Comerciais de Portugal',
    setor: 'Comercio',
    ambito: 'nacional',
    url: 'https://www.apcc.pt/associados/',
    leitor: 'lista',
    contatosPublicados: false,
  },
  {
    id: 'cotec',
    nome: 'COTEC — privadas e distribuidos',
    setor: 'Economia digital e industria',
    ambito: 'nacional',
    url: 'https://cotecportugal.pt/pt/quem-somos/associados/',
    leitor: 'lista',
    contatosPublicados: false,
  },
];

/* ------------------------------------------------------------------ */
/* Normalizacao                                                        */
/* ------------------------------------------------------------------ */

/**
 * O mesmo email escrito de duas maneiras. As paginasassociation copiam
 * "geral (at) empresa.pt" com parenteses e pontos, porque o robot do spam
 * nao le. Sem isto, cada associado contava como contacto novo.
 */
function arranjarEmail(valor) {
  const limpo = String(valor || '').trim().replace(/^mailto:/i, '');
  const arranjado = limpo
    // "(at)" e "[at]" — com parenteses sempre. Sem os exigir, o "at" de
    // "contato.pt" virava um "@" a meio do email.
    .replace(/\s*(?:\(\s*at\s*\)|\[\s*at\s*\])/gi, '@')
    .replace(/\s*(?:\(\s*dot\s*\)|\[\s*dot\s*\])/gi, '.')
    // "( at )" deixa o espaço que estava dentro do parentesis.
    .replace(/\s*@\s*/g, '@')
    .replace(/\s*\.\s*/g, '.')
    .replace(/\s+/g, ' ')
    .trim();
  // O "@" so aparece DEPOIS de desfazer o "(at)" — por isso o teste de
  // Presence vem aqui e no inicio da funcao.
  if (!arranjado.includes('@')) return null;
  return /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(arranjado) ? arranjado.toLowerCase() : null;
}

/** "(351) 253 619 441" -> "253 619 441" */
function arranjarTelefone(valor) {
  const limpo = String(valor || '').trim()
    .replace(/^(tel\.?|telefone|phone|tel)\s*:?/i, '')
    .replace(/\(\s*\d{2,4}\s*\)/, '')     // o indicativo do pais nao e util
    .replace(/^\s*\+?351\s*/i, '')
    .replace(/[^\d\s+]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const digitos = limpo.replace(/\D/g, '');
  return digitos.length >= 7 && digitos.length <= 15 ? limpo : null;
}

/** "4100-290 PORTO" -> { codigo_postal: '4100-290', localidade: 'PORTO' } */
function extrairCodigoPostal(linha) {
  const m = String(linha).match(/(\d{4})[- ]?(\d{3})\s+([A-ZÀ-Ý][A-ZÀ-Ý\s.\-]{2,40})/);
  if (!m) return null;
  return {
    codigo_postal: `${m[1]}-${m[2]}`,
    localidade: m[3].trim().replace(/\s+/g, ' '),
  };
}

/** Codigo postal isolado, sem localidade: "2660-175 Santo Antão do Tojal / Loures" */
function extrairCodigoPostalSozinho(linha) {
  const m = String(linha).match(/(\d{4})-(\d{3})/);
  if (!m) return null;
  const resto = String(linha).replace(/(\d{4})-(\d{3})/, '').replace(/^[\s,–-]+|[\s,–-]+$/g, '').trim();
  return {
    codigo_postal: `${m[1]}-${m[2]}`,
    localidade: /^[A-Za-zÀ-ÿ][\wÀ-ÿ\s.\-/'()]{2,60}$/.test(resto) ? resto.replace(/\s+/g, ' ') : null,
  };
}

/**
 * Os emails que a Cloudflare esconde.
 *
 * A protecção da Cloudflare nao e um segredo: o site publica o email dentro de
 * um `data-cfemail` cifrado com uma XOR de um byte, e mostra-o a qualquer
 * visitante no navegador. Descodificar e o que o proprio site faz — a
 * alternativa seria 46 empresas sem email nenhum.
 */
function descodificarCfEmail(hex) {
  if (!hex || !/^[0-9a-f]{4,}$/i.test(hex) || hex.length % 2 !== 0) return null;
  let bytes;
  try { bytes = Buffer.from(hex, 'hex'); } catch { return null; }
  if (bytes.length < 2) return null;
  const chave = bytes[0];
  let saida = '';
  for (const b of bytes.subarray(1)) saida += String.fromCharCode(b ^ chave);
  return arranjarEmail(saida);
}

function primeiroEmail(texto) {
  // O visivel primeiro: e o mais limpo.
  const visivel = String(texto).match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
  if (visivel) {
    const arranjado = arranjarEmail(visivel[0]);
    if (arranjado) return arranjado;
  }
  // Depois o que vem escondido em "nome (at) empresa (dot) pt".
  const ofuscado = String(texto).match(
    /[a-zA-Z0-9._%+-]+\s*(?:\(at\)|\[at\]|\s{2,})\s*[a-zA-Z0-9.-]+\s*(?:\(dot\)|\[dot\]|\s{2,})\s*[a-zA-Z]{2,}/,
  );
  if (ofuscado) return arranjarEmail(ofuscado[0]);
  return null;
}

function primeiroSite(texto, dominioDaConfed) {
  const candidatos = String(texto).match(/https?:\/\/[^\s"'<>)]+/gi) || [];
  for (const bruto of candidatos) {
    const href = bruto.replace(/[.,;:]+$/, '');
    if (/(facebook|linkedin|twitter|instagram|youtube|yelp)\./i.test(href)) continue;
    let host;
    try { host = new URL(href).hostname.replace(/^www\./, ''); } catch { continue; }
    if (dominioDaConfed && host === dominioDaConfed.replace(/^www\./, '')) continue;
    return href;
  }
  // Sem esquema: "www.empresa.pt" aparece assim em varias paginas. O `>` e as
  // aspas entram nos limites porque o texto chega muitas vezes do meio de uma
  // etiqueta (<a href="…">www.empresa.pt</a>).
  const solto = String(texto).match(/(?:^|[\s(<>"'/])(www\.[a-z0-9-]+\.[a-z]{2,}(?:\/[^\s"'<>)]*)?)/i);
  if (solto && (!dominioDaConfed || !solto[1].includes(dominioDaConfed.replace(/^www\./, '')))) {
    return `https://${solto[1]}`;
  }
  return null;
}

function contactoFinal(campos, confed) {
  const nome = textoLimpo(campos.nome || '').replace(/\s+/g, ' ').trim();
  if (!nome || nome.length < 3) return null;
  // Uma linha de rodapé ou um "Contactos" solto nao e uma empresa.
  if (nome.length > 120) return null;

  const moradaPartes = (campos.moradas || []).filter(Boolean).slice(0, 3);
  const cp = campos.codigo_postal || extrairCodigoPostalSozinho(moradaPartes.join(' '));
  const localidade = campos.localidade
    || (cp && cp.localidade)
    || extrairCodigoPostal(moradaPartes.join(' '))?.localidade
    || null;
  const codigo_postal = campos.codigo_postal_codigo || (cp && cp.codigo_postal) || null;

  const morada = moradaPartes.length
    ? `${moradaPartes.join(', ')}${codigo_postal ? '' : ''}`.trim()
    : null;

  return {
    nome,
    setor: campos.setor || confed.setor,
    morada: morada || null,
    codigo_postal,
    localidade,
    telefone: campos.telefone || null,
    email: campos.email || null,
    website: campos.website || null,
    fonte: `Associacao: ${confed.nome}`,
    fonte_url: confed.url,
    origem_pesquisa: confed.nome,
    latitude: null,
    longitude: null,
  };
}

/* ------------------------------------------------------------------ */
/* Leitor: APEL — cada associado num bloco com <strong>                */
/* ------------------------------------------------------------------ */

function lerApel(html, confed) {
  const contactos = [];
  const partes = html.split(/class="[^"]*row-associado-initial[^"]*"/i).slice(1);
  for (const parte of partes) {
    const corte = parte.split(/class="[^"]*row-associado-initial[^"]*"/i)[0];
    const inicio = corte.search(/<strong/i);
    if (inicio === -1) continue;
    const bloco = corte.slice(inicio).split(/<style/i)[0];

    const nome = (bloco.match(/<strong>([\s\S]*?)<\/strong>/i) || [])[1];
    if (!nome) continue;

    const email = arranjarEmail((bloco.match(/mailto:([^"'>\s]+)/i) || [])[1]);
    const tel = arranjarTelefone((bloco.match(/href="tel:([^"]+)"/i) || [])[1]);

    let site = (bloco.match(/Url:[\s\S]*?href="(https?:\/\/[^"]+)"/i) || [])[1] || null;
    if (site) {
      let hostConfed;
      try { hostConfed = new URL(confed.url).hostname; } catch { hostConfed = null; }
      if (hostConfed && site.includes(hostConfed)) site = null;
    }

    let codigo_postal = null;
    let localidade = null;
    const moradas = [];
    const linhas = bloco
      .replace(/<br\s*\/?>/gi, '\n')
      .split('\n')
      .map((l) => textoLimpo(l).trim())
      .filter(Boolean);

    for (const linha of linhas) {
      const cp = extrairCodigoPostal(linha);
      if (cp && !codigo_postal) {
        codigo_postal = cp.codigo_postal;
        localidade = cp.localidade;
        continue;
      }
      if (/^(tel|telefone|tel\.|email|e-mail|email:|url|site|www\.|http)/i.test(linha)) continue;
      if (linha === textoLimpo(nome).trim()) continue;
      const limpa = linha.replace(/<[^>]*>/g, '').replace(/^[^A-Za-zÀ-Ý0-9]+/, '').trim();
      if (limpa.length >= 4) moradas.push(limpa);
    }

    contactos.push(contactoFinal({
      nome, moradas, codigo_postal, localidade, telefone: tel,
      email, website: site || primeiroSite(bloco, null), setor: confed.setor,
    }, confed));
  }
  return contactos.filter(Boolean);
}

/* ------------------------------------------------------------------ */
/* Leitor: CCIAP — nome num <p class="titulo-associado"> e os dados      */
/* dentro de um popup com etiquetas                                     */
/* ------------------------------------------------------------------ */

const ROTULOS_CCIAP = {
  'trading name': 'nomeAlternativo',
  address: 'morada',
  postcode: 'codigoPostal',
  location: 'localidade',
  country: 'pais',
  telephone: 'telefone',
  tel: 'telefone',
  fax: 'fax',
  'e-mail': 'email',
  email: 'email',
  website: 'website',
};

function lerPopup(html, confed) {
  const contactos = [];
  // Cada associado: o nome vem num <p class="titulo-associado"> e os campos
  // num <div class="popup-info …">. Corta pelo nome e le ate ao seguinte.
  const blocos = html.split(/class="[^"]*titulo-associado[^"]*"/i).slice(1);
  for (const parte of blocos) {
    const corte = parte.split(/class="[^"]*titulo-associado[^"]*"/i)[0];
    // O corte fica a comecar pelo ">" que fecha a <p> do nome.
    const nomeBruto = corte.split('</p>')[0].replace(/^[^>]*>/, '');
    const nome = textoLimpo(nomeBruto).replace(/\s+/g, ' ').trim();
    if (!nome || nome.length < 3) continue;

    const campos = { nome, moradas: [] };
    const padroes = [...corte.matchAll(
      /<span class="titulo-popup-info">\s*([^<:]+):\s*<\/span>\s*([\s\S]*?)<\/p>/gi,
    )];
    for (const [, rotulo, valor] of padroes) {
      const chave = ROTULOS_CCIAP[rotulo.trim().toLowerCase()];
      if (!chave) continue;
      // O texto do campo, e tambem o HTML: o site vem num <a> cujo texto e
      // só "Visit" — o endereço só existe no href.
      const limpo = textoLimpo(valor).replace(/\s+/g, ' ').trim();
      if (!limpo && chave !== 'website') continue;
      if (chave === 'morada') campos.moradas.push(limpo);
      else if (chave === 'codigoPostal') campos.codigo_postal_codigo = limpo;
      else if (chave === 'localidade') campos.localidade = limpo;
      else if (chave === 'telefone') campos.telefone = arranjarTelefone(limpo);
      else if (chave === 'fax' && !campos.telefone) campos.telefone = arranjarTelefone(limpo);
      else if (chave === 'email') campos.email = primeiroEmail(valor);
      else if (chave === 'website') campos.website = primeiroSite(valor, null) || primeiroSite(limpo, null);
      else if (chave === 'nomeAlternativo') campos.nomeAlternativo = limpo;
    }
    contactos.push(contactoFinal(campos, confed));
  }
  return contactos.filter(Boolean);
}

/* ------------------------------------------------------------------ */
/* Leitor: lista corrida de rotulos (AEPSA e parecidas)                */
/* ------------------------------------------------------------------ */

/** Rotulo no inicio da linha, com os dois pontos. */
const ROTULO = /^(morada|address|rua|av\.?|avenida|estrada|tel\.?|telefone|phone|fax|email|e-mail|mail|website|site|www\.?|url|n\.?if|nipc|cae)\s*:?\s*/i;

const ENTIDADES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

/**
 * O texto da pagina com as QUEBRAS DE LINHA.
 *
 * `textoLimpo` junta tudo numa linha so, e era por ai que a leitura da AEPSA
 * falhava: as etiquetas vinham coladas ao nome da empresa seguinte. Aqui cada
 * <br> e cada fecho de bloco viram uma linha, e os emails escondidos pela
 * proteccao da Cloudflare sao posto no sitio onde aparecem.
 */
function textoComLinhas(html) {
  // Corta no <body>: o <head> traz o "og:description", que e uma copia
  // desformatada da lista toda. E nao se tenta fechar as tags de script uma a
  // uma — um script por fechar engolia o resto da pagina.
  const corpo = String(html).slice(String(html).search(/<body\b/i) + 1);

  return corpo
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    // O email protegido vive DENTRO de uma tag
    // (<span class="__cf_email__" data-cfemail="…">[email protected]</span>).
    // Troca-se a tag INTEIRA pelo endereco, no sitio exacto onde ela esta: se
    // se limpassem as etiquetas primeiro, o `[^>]+` levava o email com a tag.
    .replace(
      /<span[^>]*data-cfemail="([0-9a-f]+)"[^>]*>[\s\S]*?<\/span>/gi,
      (_, hex) => descodificarCfEmail(hex) || ' ',
    )
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6]|tr|td)>/gi, '\n')
    // O texto de um link raramente e o endereco: o site escreve "Visit" ou
    // "site". O URL vive no href, que a limpeza de etiquetas apagaria. Junta-se
    // um ao outro antes de limpar.
    .replace(/<a\b[^>]*href="(https?:\/\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/gi,
      (_, href, texto) => `${String(texto).replace(/<[^>]*>/g, ' ')} ${href}`)
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, nome) => ENTIDADES[nome] || ' ')
    .split('\n')
    .map((l) => l.replace(/[ \t\u00a0]+/g, ' ').trim())
    .filter(Boolean)
    .join('\n');
}

/**
 * Paginas de associacoes que escrevem os associados num texto corrido.
 *
 * O nome da empresa vem numa linha propria (um <h5>, um <strong>) e os dados
 * nas linhas seguintes, cada um com o seu rotulo: "Morada:", "Tel.", "Email:",
 * "Website:". Uma linha sem rotulo e, ou o nome da empresa, ou a continuacao
 * da morada.
 */
function lerRotulos(html, confed) {
  const linhas = textoComLinhas(html);
  const quebra = linhas.split('\n');

  // O menu de navegacao tambem esta cheio de linhas sueltas. A lista comeca
  // na linha antes do primeiro "Morada:".
  const i = quebra.findIndex((l) => /\bmorada\s*:/i.test(l));
  if (i === -1) return [];
  const util = quebra.slice(Math.max(0, i - 1));

  const contactos = [];
  let actual = null;

  const fechar = () => {
    if (actual) {
      const c = contactoFinal(actual, confed);
      if (c) contactos.push(c);
    }
    actual = null;
  };

  for (const linha of util) {
    const rotulo = linha.match(ROTULO);

    if (rotulo && actual) {
      const chave = rotulo[1].toLowerCase().replace(/\.+$/, '');
      const valor = linha.slice(rotulo[0].length).trim();
      if (!valor) continue;

      if (['morada', 'address', 'rua', 'av', 'avenida', 'estrada'].includes(chave)) {
        actual.moradas.push(valor);
      } else if (chave.startsWith('tel') || chave === 'phone' || chave === 'fax') {
        const t = arranjarTelefone(valor);
        if (t && !actual.telefone) actual.telefone = t;
      } else if (['email', 'e-mail', 'mail'].includes(chave)) {
        const e = primeiroEmail(valor);
        if (e && !actual.email) actual.email = e;
      } else if (['website', 'site', 'url', 'www'].includes(chave)) {
        const s = primeiroSite(valor, null);
        if (s && !actual.website) actual.website = s;
      }
      continue;
    }

    // Linha so com codigo postal: completa a morada da linha de cima.
    const soCp = extrairCodigoPostalSozinho(linha);
    if (soCp && actual && actual.moradas.length && !actual.codigo_postal_codigo) {
      actual.codigo_postal_codigo = soCp.codigo_postal;
      if (soCp.localidade) actual.localidade = soCp.localidade;
      continue;
    }

    // Continuacao da morada escrita na linha anterior.
    if (actual && !actual.codigo_postal_codigo && !/^[A-ZÀ-Ý]/.test(linha)
      && actual.moradas.length && actual.moradas.length < 3 && !/\d{4}-\d{3}/.test(linha)) {
      actual.moradas.push(linha);
      continue;
    }

    // Nem rotulo nem continuacao: e o nome da empresa.
    if (/[A-ZÀ-Ý]{2,}/.test(linha) && linha.length <= 110) {
      fechar();
      actual = { nome: linha, moradas: [] };
    }
  }
  fechar();
  return contactos;
}

/* ------------------------------------------------------------------ */
/* Leitor: lista de nomes (APED, APCC, COTEC)                          */
/* ------------------------------------------------------------------ */

function lerLista(html, confed) {
  const contactos = [];
  const vistos = new Set();

  // <h3>, <h4>, <strong> ou <li>: o que estas paginas usam de varies
  // maneiras para pôr o nome do associado em evidencia.
  const nomes = [];
  const padrão = /<(h[1-6]|strong|b|li|p)\b[^>]*>([\s\S]{2,120}?)<\/\1>/gi;
  for (const [, tag, bruto] of html.matchAll(padrão)) {
    const nome = textoLimpo(bruto).replace(/\s+/g, ' ').trim();
    if (!nome || nome.length < 3 || nome.length > 90) continue;
    // Filtra o ruido de navegacao e de rodape.
    if (/^(início|inicio|home|associados|contactos|sobre|noticias|registo|login|menu|ver mais|saber mais|leia mais)$/i.test(nome)) continue;
    if (nome.includes('@') || /\d{4}-\d{3}/.test(nome)) continue;
    // Eventos e edições aparecem na mesma lista: "APCC SUMMIT 2025" não é
    // uma empresa, é uma conferência.
    if (/\b(summit|congresso|conferencia|feira|expo|evento|agenda|webinar|premio)\b/i.test(nome)) continue;
    if (/\b20\d{2}\b/.test(nome)) continue;
    // Um nome de empresa tem sufixo legal ou varias palavras maiusculas.
    if (!(/,\s*(LDA|SA|S\.A|S\.A\.|UNIPESSOAL|SUC|U\.I\.)|S\.?A\.?$|LDA\.?$|CRL|ENI|SGPS/i.test(nome)
      || /[A-ZÀ-Ý]{2,}/.test(nome))) continue;
    nomes.push(nome);
  }

  for (const nome of nomes) {
    const chave = nome.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    contactos.push(contactoFinal({ nome, moradas: [] }, confed));
  }
  return contactos;
}

/* ------------------------------------------------------------------ */
/* Leitor: CCIP — cartoes com nome, actividade, site e pessoa de contacto */
/* ------------------------------------------------------------------ */

const ROTULOS_CCIP = {
  actividade: 'atividade',
  'pessoa contacto': 'pessoa',
  'e-mail': 'email',
  email: 'email',
  telefone: 'telefone',
  tel: 'telefone',
  morada: 'morada',
  'código postal': 'codigoPostal',
  'codigo postal': 'codigoPostal',
};

function lerCcip(html, confed) {
  const contactos = [];
  const cartoes = html.split(/class="listing-summary/i).slice(1);

  for (const cartao of cartoes) {
    const nome = textoLimpo(
      (cartao.match(/itemprop="name"[^>]*>([\s\S]*?)<\/span>/i) || [])[1] || '',
    ).replace(/\s+/g, ' ').trim();
    if (!nome || nome.length < 3) continue;

    const campos = { nome, moradas: [], setor: confed.setor };
    const site = (cartao.match(/class="website"[\s\S]*?href="([^"]+)"/i) || [])[1];
    if (site) campos.website = primeiroSite(`<a href="${site}">${site}</a>`, null);

    for (const [, rotulo, valor] of cartao.matchAll(
      /<span class="caption">([^<]+)<\/span>\s*<span class="output">([\s\S]*?)<\/span>/gi,
    )) {
      const chave = ROTULOS_CCIP[textoLimpo(rotulo).toLowerCase()];
      if (!chave) continue;
      const limpo = textoLimpo(valor).replace(/\s+/g, ' ').trim();
      if (!limpo) continue;
      if (chave === 'atividade') campos.setor = limpo;
      else if (chave === 'morada') campos.moradas.push(limpo);
      else if (chave === 'telefone') campos.telefone = arranjarTelefone(limpo);
      else if (chave === 'email') campos.email = primeiroEmail(limpo);
    }

    // O email, quando existe, vem atras de um link que abre um formulario:
    // nao ha endereco para ler. Fica o site, que e onde o contacto se arranja.
    contactos.push(contactoFinal(campos, confed));
  }
  return contactos.filter(Boolean);
}

/** As paginas seguintes que a propria pagina anuncia. */
function paginasDe(html, actual) {
  const bloco = html.match(/class="pagination"[\s\S]*?<\/ul>/i);
  if (!bloco) return [];
  const encontradas = new Set();
  for (const [, href] of bloco[0].matchAll(/href="([^"]+)"/gi)) {
    // So as paginas numeradas ("…/page2") e so as do mesmo sitio. A primeira
    // pagina e a que ja foi lida.
    if (!href.startsWith('/') || href.startsWith('//')) continue;
    // Resolvido contra a pagina actual: e a forma de o endereço ficar com o
    // dominio certo e o check de origem abaixo ter o que comparar.
    const url = new URL(href, actual).toString();
    if (!/\/page\d+$/.test(url)) continue;
    if (url === actual) continue;
    if (!url.startsWith(new URL(actual).origin)) continue;
    encontradas.add(url);
  }
  return [...encontradas];
}

const LEITORES = { apel: lerApel, popup: lerPopup, rotulos: lerRotulos, lista: lerLista, ccip: lerCcip };

/* ------------------------------------------------------------------ */
/* API                                                                 */
/* ------------------------------------------------------------------ */

/**
 * Quantas empresas repetidas a fonte traz, para o log avisar antes de
 * importar. Nao vai a rede: le a pagina e conta.
 */
async function listarAssociados(idOuUrl) {
  const confed = CONFEDERACOES.find((c) => c.id === idOuUrl || c.url === idOuUrl);
  if (!confed) throw new Error(`Confederação desconhecida: ${idOuUrl}`);

  const ler = LEITORES[confed.leitor];
  if (!ler) throw new Error(`A fonte ${confed.id} não tem leitor configurado.`);

  // Uma fonte pode ter a lista partida por varias paginas — o directorio da
  // CCIP tem uma por sector e ainda pagina cada sector. Uma pagina que falhe
  // nao deita as outras fora.
  const paginas = confed.paginas && confed.paginas.length ? confed.paginas : [confed.url];
  const aLer = [...paginas];
  const vistas = new Set();
  const brutos = [];
  const falhas = [];

  while (aLer.length) {
    const pagina = aLer.shift();
    if (vistas.has(pagina)) continue;
    vistas.add(pagina);
    try {
      // eslint-disable-next-line no-await-in-loop
      const html = await http.fetchText(pagina, { timeoutMs: 60000 });
      brutos.push(...ler(html, confed));
      // A paginacao e descoberta na propria pagina em vez de ser escrita a
      // mao: quando o directorio cresce, os numeros mudam e o codigo nao.
      if (confed.descobrirPaginas) {
        for (const seguinte of paginasDe(html, pagina)) {
          if (!vistas.has(seguinte)) aLer.push(seguinte);
        }
      }
    } catch (error) {
      falhas.push(`${pagina}: ${error.message}`);
    }
  }

  if (!brutos.length) {
    throw new Error(`Não consegui ler nenhuma página de ${confed.nome} — ${falhas.join(' | ')}`);
  }

  const vistos = new Set();
  const contactos = [];
  for (const c of brutos) {
    if (!c) continue;
    const chave = `${c.nome.toLowerCase()}|${c.codigo_postal || ''}`;
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    contactos.push(c);
  }

  return { confed, contactos, falhas };
}

/** Lista todas as confederações disponíveis, para a interface. */
function disponiveis() {
  return CONFEDERACOES.map((c) => ({
    id: c.id,
    nome: c.nome,
    setor: c.setor,
    ambito: c.ambito,
    url: c.url,
    contactosPublicados: c.contactosPublicados,
  }));
}

module.exports = {
  listarAssociados, disponiveis, CONFEDERACOES,
  extrairCodigoPostal, arranjarEmail, arranjarTelefone,
  lerLista, lerPopup, lerRotulos, lerApel, lerCcip,
  descodificarCfEmail, textoComLinhas,
};