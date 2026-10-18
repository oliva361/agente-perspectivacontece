'use strict';

const config = require('./config');
const profile = require('./company');
const { fetchJson } = require('./http');

/**
 * Ponto unico de chamada ao modelo.
 *
 * As quatro abas novas (radar, espion, leitor, laboratorio) precisam todas
 * de pedir coisas diferentes ao mesmo modelo, com o mesmo perfil de empresa em
 * contexto e o mesmo tratamento de falhas. Centralizar aqui evita quatro
 * copias quase iguais — e um sitio unico onde mexer no comportamento.
 */

/**
 * Contador local de chamadas ao modelo.
 *
 * O plano gratuito da 50 chamadas/dia. Sem isto, um utilizador que gere
 * conteúdos 5 vezes esgota o dia todo e descobre-o na sexta chamada, quando
 * já gastou quatro. Aqui contamos antes de gastar e avisamos.
 *
 * É uma estimativa do nosso lado: o que conta mesmo é o contador do OpenRouter.
 */
const TETO_GRATUITO = 50;
let chamadasHoje = 0;
let diaContagem = new Date().toDateString();

function resetDiario() {
  const hoje = new Date().toDateString();
  if (hoje !== diaContagem) {
    chamadasHoje = 0;
    diaContagem = hoje;
  }
}

function registarChamada() {
  resetDiario();
  chamadasHoje += 1;
}

/** Quanto resta do dia, e se vale a pena avisar. */
function orcamentoModelo() {
  resetDiario();
  const restantes = Math.max(0, TETO_GRATUITO - chamadasHoje);
  return {
    usadas: chamadasHoje,
    teto: TETO_GRATUITO,
    restantes,
    // Dois formatos = duas chamadas. Abaixo de dez, avisar antes de começar.
    kritico: restantes <= 10,
    esgotado: restantes === 0,
  };
}

/**
 * Erro do OpenRouter que precisa de ser explicado, nao mostrado.
 *
 * O caso comum: o plano gratuito tem 50 chamadas por dia. Esgotado, devolve
 * 429 — que parece uma falha passageira e invites a ficar a carregar em retry.
 * Não passa: só repõe à meia-noite, ou se adicionarem créditos.
 */
function explicarErro(mensagem) {
  if (/free-models-per-day|free_tier_daily/i.test(mensagem)) {
    return {
      quota: true,
      mensagem: [
        'O limite gratuito do OpenRouter (50 chamadas por dia) esta esgotado.',
        'Nao adianta esperar uns segundos: so repoe a 01:00.',
        'Para desbloquear 1000 chamadas por dia, adiciona 10 creditos em',
        'https://openrouter.ai/credits.',
      ].join(' '),
    };
  }
  if (/\b429\b/.test(mensagem) || /rate limit/i.test(mensagem)) {
    return {
      quota: true,
      mensagem: [
        'Limite de pedidos ao modelo. Quase sempre e o limite diario gratuito',
        '(50 chamadas por dia) a estourar: so repõe as 01:00.',
        'Se ainda tens, espera; se nao, adiciona creditos em',
        'https://openrouter.ai/credits.',
      ].join(' '),
    };
  }
  if (/402|payment required|insufficient credit/i.test(mensagem)) {
    return {
      quota: true,
      mensagem: 'A conta nao tem saldo. Adiciona creditos em https://openrouter.ai/credits.',
    };
  }
  return { quota: false, mensagem };
}

class ModeloIndisponivel extends Error {
  constructor(mensagem, detalhe) {
    super(mensagem);
    this.name = 'ModeloIndisponivel';
    this.detalhe = detalhe;
  }
}

/** Descricao da empresa, para nao repetir em cada prompt. */
function contextoEmpresa() {
  const servicos = profile.servicos.map((s) => `- ${s}`).join('\n');
  const mercados = profile.mercadosAlvo.map((m) => `- ${m}`).join('\n');
  return `EMPRESA: ${profile.name} — ${profile.tagline}
Sede: ${profile.location}
ALCANCE: ${profile.ambito}
${profile.notaAlcance}
Servicos: ${servicos}
Mercados-alvo: ${mercados}`;
}

/** Limita um texto a N caracteres, cortando em fronteira de palavra. */
function limitar(texto, maximo) {
  const t = String(texto || '');
  if (t.length <= maximo) return t;
  return `${t.slice(0, maximo).replace(/\s+\S*$/, '')}… [texto cortado]`;
}

/** Extrai JSON de uma resposta que pode vir embrulhada em ``` ou com prosa. */
function extrairJson(texto) {
  if (!texto) return null;
  let limpo = String(texto).trim();
  const bloco = limpo.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (bloco) limpo = bloco[1].trim();
  const inicio = limpo.indexOf('{');
  const fim = limpo.lastIndexOf('}');
  if (inicio === -1 || fim === -1) return null;
  try {
    return JSON.parse(limpo.slice(inicio, fim + 1));
  } catch {
    return null;
  }
}

/**
 * Pede JSON ao modelo.
 *
 * Nao lanca: devolve `null` e deixa o chamador decidir o que fazer. Perder
 * um documento inteiro por causa de uma chamada falhada e pior do que
 * devolver um resultado parcial.
 */
async function pedirJson({ sistema, usuario, temperatura = 0, maxTokens = 4000 }) {
  if (!config.hasAiKey()) {
    throw new ModeloIndisponivel(
      'Sem OPENROUTER_API_KEY. Define a chave no ficheiro .env (node scripts/guardar-chave.js).',
    );
  }

  registarChamada();
  try {
    const dados = await fetchJson(`${config.openrouter.baseUrl}/chat/completions`, {
      method: 'POST',
      timeoutMs: 180000,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.openrouter.apiKey}`,
        'HTTP-Referer': config.openrouter.referer,
        'X-Title': config.openrouter.title,
      },
      body: JSON.stringify({
        model: config.openrouter.model,
        messages: [
          { role: 'system', content: sistema },
          { role: 'user', content: usuario },
        ],
        temperature: temperatura,
        max_tokens: maxTokens,
        response_format: { type: 'json_object' },
      }),
    });

    registarChamada(); // so conta se chegou a ter resposta do modelo
    const escolha = dados?.choices?.[0];
    const conteudo = escolha?.message?.content;

    // Truncamento nao e "JSON invalido". Distinguir os dois muda a resposta:
    // um e aumentar os tokens; o outro e pedir melhor ao modelo.
    if (escolha?.finish_reason === 'length') {
      return {
        ok: false,
        truncado: true,
        erro: `A resposta foi cortada ao fim de ${maxTokens} tokens. Este modelo produziu mais `
          + 'do que o limite pedido — volta a tentar com um limite maior.',
      };
    }

    const json = extrairJson(conteudo);
    if (!json) {
      return { ok: false, erro: 'o modelo nao devolveu JSON interpretavel' };
    }
    return { ok: true, dados: json, bruto: conteudo, tokens: dados?.usage?.completion_tokens };
  } catch (error) {
    return { ok: false, erro: error.message };
  }
}

/** Pede texto simples (nao JSON). Usado para o laboratorio de conteudos. */
async function pedirTexto({ sistema, usuario, temperatura = 0.7, maxTokens = 3000 }) {
  if (!config.hasAiKey()) {
    throw new ModeloIndisponivel(
      'Sem OPENROUTER_API_KEY. Define a chave no ficheiro .env (node scripts/guardar-chave.js).',
    );
  }

  registarChamada();
  registarChamada();
  try {
    const dados = await fetchJson(`${config.openrouter.baseUrl}/chat/completions`, {
      method: 'POST',
      timeoutMs: 180000,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.openrouter.apiKey}`,
        'HTTP-Referer': config.openrouter.referer,
        'X-Title': config.openrouter.title,
      },
      body: JSON.stringify({
        model: config.openrouter.model,
        messages: [
          { role: 'system', content: sistema },
          { role: 'user', content: usuario },
        ],
        temperature: temperatura,
        max_tokens: maxTokens,
      }),
    });
    registarChamada();
    const escolha = dados?.choices?.[0];

    // Este modelo raciocina antes de responder e pode gastar todos os tokens
    // nisso. Sem este teste, devolvia texto vazio sem explicar porquê.
    if (escolha?.finish_reason === 'length') {
      return {
        ok: false,
        truncado: true,
        erro: `O modelo atingiu o limite de ${maxTokens} tokens antes de responder. `
          + 'Volta a tentar com um limite maior.',
      };
    }

    const texto = escolha?.message?.content;
    if (!texto || !texto.trim()) {
      return { ok: false, erro: 'o modelo devolveu uma resposta vazia' };
    }
    return { ok: true, texto: texto.trim() };
  } catch (error) {
    const explicado = explicarErro(error.message);
    return { ok: false, erro: explicado.mensagem, quota: explicado.quota };
  }
}

/**
 * Processa itens em lotes, com ritmo entre pedidos. Os modelos gratuitos
 * limitam a taxa; sem pausas, um lote grande leva a 429.
 */
async function emLotes(itens, tamanhoLote, processar, { pausaMs = 250 } = {}) {
  const resultados = [];
  for (let i = 0; i < itens.length; i += tamanhoLote) {
    const lote = itens.slice(i, i + tamanhoLote);
    // eslint-disable-next-line no-await-in-loop
    const r = await processar(lote, i);
    resultados.push(...r);
    if (i + tamanhoLote < itens.length) {
      // eslint-disable-next-line no-await-in-loop
      await new Promise((s) => setTimeout(s, pausaMs));
    }
  }
  return resultados;
}

module.exports = {
  explicarErro,
  orcamentoModelo,
  registarChamada,
  TETO_GRATUITO,
  pedirJson,
  pedirTexto,
  extrairJson,
  contextoEmpresa,
  limitar,
  emLotes,
  ModeloIndisponivel,
};