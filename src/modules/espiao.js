'use strict';

const http = require('../core/http');
const db = require('../core/db');
const { pedirJson, contextoEmpresa, ModeloIndisponivel } = require('../core/ia');
const htmlUtil = require('../core/html');

/**
 * Espiao de concorrencia.
 *
 * Trabalha apenas sobre informacao PUBLICA de sites: o que a empresa publica
 * sobre si (servicos, areas de atuacao, noticias). Nao raspa dados pessoais,
 * nao contorna protecoes, nao entra em areas reservadas — apenas le paginas
 * que qualquer pessoa pode abrir no navegador.
 *
 * O valor nao e saber o que fazem os outros. E ver onde eles NAO estao:
 * um servico que ninguem oferece e um servico que se pode vender.
 */

const LIMITE_BYTES = 3 * 1024 * 1024; // 3 MB: acima disto e uma pagina anomala
const TIMEOUT_MS = 25000;

const USER_AGENT =
  'AgentePerspectivacontece/0.1 (+https://perspectivacontece.pt; analise de informacao publica)';

function normalizarUrl(entrada) {
  const bruto = String(entrada || '').trim();
  if (!bruto) throw new Error('Site em branco');

  // Se a pessoa escreve um esquema explicito, tem de ser http ou https.
  // Sem esta verificacao, "ftp://x.pt" virava "https://ftp//x.pt" e a busca
  // ia ao host errado — em silencio, sem erro nenhum.
  const esquema = bruto.match(/^([a-z][a-z0-9+.-]*):/i);
  if (esquema && !['http', 'https'].includes(esquema[1].toLowerCase())) {
    throw new Error(`Esquema nao suportado: ${esquema[1]}. So http e https.`);
  }

  let url;
  try {
    url = new URL(esquema ? bruto : `https://${bruto}`);
  } catch {
    throw new Error(`Endereco invalido: ${entrada}`);
  }
  if (!['http:', 'https:'].includes(url.protocol)) {
    throw new Error('So se acede a http ou https');
  }
  return url;
}

/** Delegado no utilitario partilhado, para nao haver duas implementacoes
 *  de descodificacao de entidades a divergir. */
function htmlParaTexto(html) {
  return htmlUtil.textoLimpo(html);
}
function meta(html, nome) {
  return htmlUtil.meta(html, nome);
}
function tituloDe(html) {
  return htmlUtil.titulo(html);
}
function paginasInternas(html, base) {
  return htmlUtil.paginasInternas(html, base);
}

/** Nomes que parecem servico ("Consultoria", "Formacao", "Auditorias"…). */
const PALAVRAS_SERVICO = [
  'consultoria', 'formacao', 'formacão', 'auditoria', 'certificacao', 'certificação',
  'inspeccao', 'inspecção', 'inspecao', 'diagnostico', 'diagnóstico', 'assessoria',
  'acompanhamento', 'verificacao', 'verificação', 'manutencao', 'manutenção',
  'assistencia tecnica', 'assistencia técnica', 'apoio tecnico', 'apoio técnico',
  'levantamento', 'medicao', 'medição', 'projeto', 'projecto', 'obras',
  'seguranca', 'segurança', 'higiene', 'prevencao', 'prevenção', 'risco',
  'ambiente', 'energia', 'qualidade', 'gestao', 'gestão', 'sustentabilidade',
  'seguranca contra incendio', 'incendio', 'evacuacao', 'formadores', 'consultores',
];

/**
 * Palavras de servico dos temas que o utilizador mandou seguir.
 * Vem de fora porque depende do que cada um quer vigiar: quem escreve
 * " ergonomia" passa a ver "ergonomia" nas capturas dos concorrentes.
 */
function servicosDosTemas(temas) {
  const extra = (Array.isArray(temas) ? temas : [])
    .flatMap((t) => String(t || '').split(','))
    .map((t) => t.trim())
    .filter((t) => t.length >= 3);
  return [...new Set([...PALAVRAS_SERVICO, ...extra])];
}

const PROMPT_SITE = (temas = []) => `Analisa a pagina de uma empresa concorrente e devolve JSON. Trabalhas para uma empresa de consultoria e formacao de seguranca no trabalho em Portugal.

${contextoEmpresa()}
${temas.length ? `\nTEMAS QUE QUEREMOS VER NESTES CONCORRENTES: ${temas.join(', ')}. Procura-os no texto e reporta-os mesmo que a empresa nao os chame servicos.\n` : ''}

Devolve exactamente este JSON:
{
  "nome_empresa": "nome como a empresa se apresenta",
  "posicionamento": "1 frase — a promessa comercial que o site faz, em palavras da empresa",
  "servicos": ["servicos concretos que o site oferece, tal como aparecem"],
  "areas_atuacao": ["setores, clientes ou ambito geografico que o site declara"],
  "certificacoes": ["certificacoes, acreditacoes, normas ISO citadas no site"],
  "argamantas": ["provas sociais: anos de experiencia, numero de clientes, casos"],
  "canais": {"telefone": "", "email": "", "morada": ""},
  "ponto_forte": "1 frase — onde estao claramente a frente",
  "lacuna": "1 frase — o que nao cobrem e um cliente perguntaria porquê",
  "sinais_alerta": ["oportunidades ou ameaças para a nossa empresa"],
  "confianca": 0
}

REGRAS:
- Usa SO o que esta na pagina. Nao completes, nao adivinhes nomes ou servicos.
- O inicio de uma pagina costuma ser menu de navegacao. Isso NAO e motivo para
  desistir: le o texto todo e baseia-te no que aparecer a seguir. Só desiste se
  NAO houver mesmo conteudo de empresa, e nesse caso põe
  "erro": "pagina sem conteudo de empresa" e "confianca": 0.
- Mesmo com pouco conteudo, responde o que conseguires: mesmo so um nome de
  servico solto no menu e melhor do que nada. Baixa a confianca em vez de devolver vazio.
- "lacuna" e o campo mais importante: procura um servico que um cliente de SST esperaria
  e que este site nao menciona.
- confianca 0-100.
- Responde de imediato, sem raciocinio passo-a-passo. So JSON.`;

/**
 * Captura e analisa um site concorrente.
 */
async function analisarSite(entrada, { temas = [] } = {}) {
  const url = normalizarUrl(entrada);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let html;
  let tamanho = 0;
  try {
    const resposta = await fetch(url.href, {
      signal: controller.signal,
      redirect: 'follow',
      headers: { 'User-Agent': USER_AGENT, 'Accept': 'text/html,application/xhtml+xml' },
    });
    if (!resposta.ok) throw new Error(`HTTP ${resposta.status}`);
    const bruto = await resposta.text();
    tamanho = Buffer.byteLength(bruto, 'utf8');
    html = bruto.length > LIMITE_BYTES ? bruto.slice(0, LIMITE_BYTES) : bruto;
  } catch (error) {
    clearTimeout(timer);
    const msg = error.name === 'AbortError'
      ? `Sem resposta em ${TIMEOUT_MS / 1000}s`
      : error.message;
    throw new Error(`Não foi possível ler ${url.hostname}: ${msg}`);
  } finally {
    clearTimeout(timer);
  }

  const texto = htmlParaTexto(html);
  const titulo = tituloDe(html);
  const descricao = meta(html, 'description');

  if (texto.length < 200) {
    return {
      ok: false,
      erro: `${url.hostname} devolveu ${texto.length} caracteres de texto. `
        + 'Pode ser uma pagina gerada por JavaScript — nesse caso o conteúdo só existe no browser.',
    };
  }

  // Heuristica barata antes de gastar a IA: palavras de servico no texto.
  const minusculas = texto.toLowerCase();
  const encontradas = servicosDosTemas(temas).filter((p) => minusculas.includes(p.toLowerCase()));

  let analise = {
    nome_empresa: url.hostname.replace(/^www\./, ''),
    posicionamento: null,
    servicos: encontradas.slice(0, 12),
    areas_atuacao: [],
    certificacoes: [],
    argamantas: [],
    canais: {},
    ponto_forte: null,
    lacuna: null,
    sinais_alerta: [],
    confianca: 0,
    texto_resumo: texto.slice(0, 1200),
  };
  let erroIa = null;

  try {
    const resposta = await pedirJson({
      sistema: PROMPT_SITE(temas),
      usuario: `URL: ${url.href}\nTITULO: ${titulo || '(sem titulo)'}\nDESCRICAO: ${descricao || '(sem descricao)'}\n\nTEXTO DA PAGINA (${texto.length} caracteres):\n${texto.slice(0, 12000)}`,
      maxTokens: 8000,
    });
    if (resposta.ok) {
      const a = resposta.dados;
      analise = {
        nome_empresa: a.nome_empresa || analise.nome_empresa,
        posicionamento: a.posicionamento || null,
        servicos: Array.isArray(a.servicos) ? a.servicos : analise.servicos,
        areas_atuacao: Array.isArray(a.areas_atuacao) ? a.areas_atuacao : [],
        certificacoes: Array.isArray(a.certificacoes) ? a.certificacoes : [],
        argamantas: Array.isArray(a.argamantas) ? a.argamantas : [],
        canais: a.canais && typeof a.canais === 'object' ? a.canais : {},
        ponto_forte: a.ponto_forte || null,
        lacuna: a.lacuna || null,
        sinais_alerta: Array.isArray(a.sinais_alerta) ? a.sinais_alerta : [],
        confianca: Math.max(0, Math.min(100, Number(a.confianca) || 0)),
        erro: a.erro || null,
        sem_conteudo: !!a.erro,
        texto_resumo: texto.slice(0, 1200),
      };
    } else {
      erroIa = resposta.erro;
    }
  } catch (error) {
    if (error instanceof ModeloIndisponivel) erroIa = error.message;
    else erroIa = error.message;
  }

  return {
    ok: true,
    analise,
    meta: {
      url: url.href,
      titulo_pagina: titulo,
      descricao,
      servicos: analise.servicos,
      palavras_chave: encontradas,
      paginas: paginasInternas(html, url),
      tamanho_html: tamanho,
    },
    avisoIa: erroIa,
  };
}

/**
 * Analisa um site e guarda a captura. Compara com a anterior e diz o que mudou.
 */
async function vigiarSite(entrada, nome, { temas = [] } = {}) {
  const resultado = await analisarSite(entrada, { temas });
  if (!resultado.ok) return resultado;

  const registo = await db.upsertConcorrente({ nome, site: resultado.meta.url });
  const captura = await db.guardarCaptura(registo.id, {
    ...resultado.meta,
    texto_resumo: resultado.analise.texto_resumo,
  });

  return {
    ok: true,
    concorrente: { id: registo.id, novo: registo.novo, chave: registo.chave },
    analise: resultado.analise,
    meta: resultado.meta,
    alteracoes: captura.alteracoes,
    avisoIa: resultado.avisoIa,
  };
}

/** Relatorio comparativo: o que os concorrentes oferecem e o que falta em todos. */
async function relatorioComparativo() {
  const concorrentes = await db.listarConcorrentes();
  if (!concorrentes.length) return { ok: true, vazio: true, concorrentes: [] };

  const dados = [];
  for (const c of concorrentes) {
    // eslint-disable-next-line no-await-in-loop
    const capturas = await db.listarCapturas(c.id, 1);
    if (!capturas.length) continue;
    const cap = capturas[0];
    dados.push({
      id: c.id,
      nome: c.nome,
      site: c.site,
      primeira_captura: c.primeira_captura,
      ultima_captura: c.ultima_captura,
      servicos: cap.servicos,
      palavras_chave: cap.palavras_chave,
      alteracoes: cap.alteracoes,
      paginas: (cap.paginas || []).slice(0, 20),
    });
  }

  // O que ninguem oferece: servicos de SST que a empresa faz e ninguem lista.
  // E o campo mais util do relatorio: um servico ausente de todos os
  // concorrentes e um servico que se pode vender sem competir por preco.
  const profile = require('../core/company');
  const todos = new Set(dados.flatMap((d) => d.servicos || []).map((s) => s.toLowerCase()));
  const nossos = profile.servicos.map((s) => s.split(' - ')[0].split(':')[0].trim());
  const lacunas = nossos.filter((n) => {
    const primeiraPalavra = n.toLowerCase().split(' ')[0];
    return ![...todos].some((t) => t.includes(primeiraPalavra));
  });

  return { ok: true, vazio: false, concorrentes: dados, servicosSemNinguem: lacunas };
}

module.exports = { vigiarSite, analisarSite, relatorioComparativo, normalizarUrl, htmlParaTexto, servicosDosTemas };