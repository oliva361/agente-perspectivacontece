'use strict';

const http = require('../core/http');
const htmlUtil = require('../core/html');

/**
 * Preencher o email em falta a partir do site da empresa.
 *
 * O problema: muita empresa vem do OpenStreetMap com site e telefone, mas sem
 * email — o OpenStreetMap não o traz quase nunca. Só que o email está
 * publicado no site da empresa, e é esse que serve para vender.
 *
 * Porquê na app e não um serviço pago: o email está no site porque a empresa
 * o pôs lá para ser contactado. Ler esse site é o mesmo que o Espião faz com
 * a página de um concorrente.
 *
 * Limites que não se negoceiam: um pedido por segundo (o mesmo que o
 * OpenStreetMap exige), no máximo três páginas por empresa e um orçamento de
 * tempo. Sem isso, 500 empresas seriam 1500 pedidos a partir do teu
 * computador.
 */

const TIMEOUT_MS = 12000;

/** Ordem em que se tentam as páginas de contacto de uma empresa. */
const PAGINAS_CONTACTO = [
  '',
  '/contactos',
  '/contacto',
  '/contact',
  '/contacts',
  '/imprensa',
  '/empresa',
  '/sobre',
];

const UA = 'AgentePerspectivacontece/0.1 (+https://perspectivacontece.pt; procura de contacto publicado)';

/**
 * Emails que não servem: correio de formulários genéricos e contas que não são
 * de contacto. Não se descarta — às vezes é o único — mas sabe-se que é.
 */
const EMAIL_SERVE = /^(info|geral|contactos|contacto|comercial|vendas|gerencia|administracao|rh|recrutamento|apoio.?cliente|geral\.?)/i;

/** Pausas para não pedir mais do que um pedido por segundo a um site. */
let ultimaPetic = 0;
async function esperar() {
  const agora = Date.now();
  const falta = 1000 - (agora - ultimaPetic);
  if (falta > 0) await new Promise((r) => setTimeout(r, falta));
  ultimaPetic = Date.now();
}

/** Um email escrito numa página, seja link `mailto:` ou texto solto. */
function emailsDoHtml(bruto) {
  const encontrados = new Set();

  for (const [, mailto] of String(bruto).matchAll(/mailto:([^"'?>\s]+)/gi)) {
    const email = mailto.trim().toLowerCase();
    if (/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(email)) encontrados.add(email);
  }
  // Só se olha ao texto quando não há mailto: um "geral@x.pt" escrito no corpo
  // conta, mas um email dentro de um PDF ou de um script não.
  const texto = htmlUtil.textoLimpo(
    String(bruto).replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' '),
  );
  for (const achado of texto.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g) || []) {
    encontrados.add(achado.toLowerCase());
  }
  return [...encontrados];
}

/** Serve este email para contacto comercial? */
function emailServe(email) {
  if (!email) return false;
  if (/\.(png|jpg|jpeg|gif|webp|svg)$/i.test(email)) return false;
  if (/@(sentry|example|dominiotemporal|localhost|teste)\./i.test(email)) return false;
  // Enderecos automaticos: ninguem os le, e um emailing para eles e tempo perdido.
  if (/^(no-?reply|do-?not-?reply|abuse|postmaster|mailer-daemon|ficheiro|arquivo|screenshot|imagem)@/i.test(email)) return false;
  return true;
}

/**
 * Procura o email de uma empresa, a partir do site que já temos.
 *
 * Devolve `{ email, onde, tentativas }` — `email` é null quando não se
 * encontra, e isso é uma resposta, não uma falha.
 */
async function procurarEmail(website, { maxPaginas = 3, fim = Infinity } = {}) {
  if (!website) return { email: null, onde: null, tentativas: 0, motivo: 'sem-site' };
  let base;
  try {
    base = new URL(/^https?:\/\//i.test(website) ? website : `https://${website}`);
  } catch {
    return { email: null, onde: null, tentativas: 0, motivo: 'endereco-invalido' };
  }

  const vistos = new Set();
  let tentativas = 0;
  let bloqueios = 0;

  for (const caminho of PAGINAS_CONTACTO.slice(0, maxPaginas)) {
    if (Date.now() >= fim) break;
    const url = new URL(caminho || '/', base.origin).toString();
    if (vistos.has(url)) continue;
    vistos.add(url);

    try {
      // eslint-disable-next-line no-await-in-loop
      await esperar();
      // eslint-disable-next-line no-await-in-loop
      const bruto = await http.fetchText(url, { timeoutMs: TIMEOUT_MS, accept: 'text/html' });
      tentativas += 1;

      const emails = emailsDoHtml(bruto).filter(emailServe);
      if (emails.length) {
        // Prefere-se o que serve para contacto comercial; entre dois bons,
        // o mais curto costuma ser o geral.
        const ordem = emails.sort((a, b) => {
          const sa = EMAIL_SERVE.test(a) ? 0 : 1;
          const sb = EMAIL_SERVE.test(b) ? 0 : 1;
          return sa - sb || a.length - b.length;
        });
        return { email: ordem[0], onde: url, tentativas, servico: EMAIL_SERVE.test(ordem[0]) };
      }
    } catch (erro) {
      // Um site que nos barra (403, 429) e um site sem email sao coisas
      // muito diferentes: o primeiro volta a tentar mais logo, o segundo nao.
      if (erro && (erro.status === 403 || erro.status === 429 || erro.status === 503)) bloqueios += 1;
    }
  }

  const motivo = tentativas === 0 ? 'bloqueado' : (bloqueios >= tentativas ? 'bloqueado' : 'sem-email');
  return { email: null, onde: null, tentativas, motivo };
}

/**
 * Passa por várias empresas. Devolve o resumo e os enriched.
 * Para quando o tempo (ou o número) chega: diz o que ficou por fazer.
 */
async function enriquecerEmpresas(contactos, { maxPorEmpresa = 3, limite = 50, orcamentoMs = 120000 } = {}) {
  const fim = Date.now() + orcamentoMs;
  const aEnriquecer = [];

  for (const c of contactos) {
    if (aEnriquecer.length >= limite) break;
    if (Date.now() >= fim) break;
    if (c.website && !c.email) aEnriquecer.push(c);
  }

  const encontrados = [];
  const vistos = [];
  let vistas = 0;
  for (const c of aEnriquecer) {
    if (Date.now() >= fim) break;
    // eslint-disable-next-line no-await-in-loop
    const r = await procurarEmail(c.website, { maxPaginas: maxPorEmpresa, fim });
    vistas += 1;
    vistos.push(r);
    if (r.email) encontrados.push({ ...r, contacto: c });
  }

  const porVer = aEnriquecer.length - vistas;
  const semEmail = vistos.filter((r) => r.motivo === 'sem-email').length;
  const bloqueados = vistos.filter((r) => r.motivo === 'bloqueado').length;

  return {
    encontrados,
    vistas,
    semEmail,
    bloqueados,
    pendentes: porVer,
    semSite: contactos.filter((c) => !c.website && !c.email).length,
    orcamentoEsgotado: Date.now() >= fim,
  };
}

module.exports = { procurarEmail, enriquecerEmpresas, emailsDoHtml, emailServe, PAGINAS_CONTACTO };