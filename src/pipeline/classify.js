'use strict';

const config = require('../core/config');
const profile = require('../core/company');
const { fetchJson } = require('../core/http');

/**
 * Classificacao por LLM.
 *
 * O pre-filtro ja aponta os candidatos. Aqui o modelo le o titulo e a ementa
 * reais e decide: vale a penaomes, qual o potencial, e — o mais importante —
 * o que e que a Perspectivacontece deve fazer com isto.
 *
 * Devolve sempre JSON. Se o modelo falhar, o item nao e descartado: fica com o
 * score do pre-filtro e marcado para revisao.
 */

function systemPrompt() {
  const servicos = profile.servicos.slice(0, 12).map((s) => `- ${s}`).join('\n');
  const mercados = profile.mercadosAlvo.map((m) => `- ${m}`).join('\n');

  return `Classifica oportunidades de negocio para a "${profile.name}", empresa portuguesa de
${profile.tagline}, sede em ${profile.location}.

ALCANCE: ${profile.ambito}
${profile.notaAlcance}

SERVICOS: ${servicos}
MERCADOS-ALVO: ${mercados}

REGRAS:
- Empresa pequena, com operacao em TODO o pais, incluindo Açores e Madeira.
- A DISTANCIA NAO REDUZ A PONTUACAO. Uma oportunidade no Algarve ou nos Açores vale
  tanto como uma em Lisboa, se a empresa tiver forma de servir. So conta como
  penalidade se o obstaculo for logistico real e declarado (prazo impossivel de
  cumprir, exigencia de presenca diaria que nao compensa).
- Trecho mais vendavel: formacao (SBV, SCIE, Medidas de Autoproteccao, evacuacao).
- Segundo mais vendavel e menos competitivo: consultoria documental de conformidade
  (MAP, plano de prevencao, avaliacao de riscos, canal de denuncia, riscos psicossociais).
- "legislacao" NAO e concurso: e uma mudanca legal que da para vender actualizacao de
  conformidade aos clientes atuais.
- Penaliza: execucao de obras, certificacoes ou
  experiencia que a empresa nao tem, e compras de material/equipamento.
- Se a oportunidade for num município ou numa ilha, NAO penalizes por isso.

IMPORTANTE — COMO RESPONDER:
Responde de IMMEDIATO. Nao escrevas raciocinio passo-a-passo, nao analises, nao compares
alternativas. O texto final tem de ser JSON puro com o resultado, sem mais nada.

Escala de score: 0-20 ruido | 20-45 pouco relevante | 45-65 relevante |
65-85 bom negocio | 85-100 excelente. Sem certeza, baixa o score.

Formato (e apenas isto):
{"resultados":[{"indice":0,"relevante":true,"score":0,"potencial":"alto|medio|baixo",
"categoria":"contratacao|legislacao|apoio|parceria|ruido","entidade":null,
"prazo":"YYYY-MM-DD ou null","valor_estimado":0,
"justificacao":"1 frase em portugues","accao_sugerida":"accao concreta e curta"}]}`;
}

function userPrompt(itens) {
  const linhas = itens.map((item, index) => {
    const partes = [`indice: ${index}`, `titulo: ${item.titulo}`];
    if (item.ementa) partes.push(`ementa: ${item.ementa.slice(0, 600)}`);
    if (item.entidade) partes.push(`entidade: ${item.entidade}`);
    if (item.data_publicacao) partes.push(`publicado: ${item.data_publicacao}`);
    return partes.join('\n');
  });
  return `Analisa estes ${itens.length} itens oficiais:\n\n---\n${linhas.join('\n\n---\n')}`;
}

/** Extrai o JSON mesmo que o modelo o embrulhe em ```json ... ``` */
function extrairJson(texto) {
  if (!texto) return null;
  let limpo = texto.trim();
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

/** Reconcilia o resultado do modelo com os indices enviados. */
function reconciliar(parsed, itens) {
  const porIndice = new Map();
  if (!parsed || !Array.isArray(parsed.resultados)) return porIndice;

  for (const r of parsed.resultados) {
    const i = Number(r.indice);
    if (!Number.isInteger(i) || i < 0 || i >= itens.length) continue;

    const score = Math.max(0, Math.min(100, Number(r.score) || 0));
    const relevante = r.relevante !== false && score >= config.scan.relevanceMinScore;

    porIndice.set(i, {
      score,
      relevante,
      potencial: ['alto', 'medio', 'baixo'].includes(r.potencial)
        ? r.potencial
        : score >= 70 ? 'alto' : score >= 50 ? 'medio' : 'baixo',
      categoria: r.categoria || null,
      entidade: r.entidade || null,
      prazo: /^\d{4}-\d{2}-\d{2}$/.test(r.prazo || '') ? r.prazo : null,
      valor_estimado: Number.isFinite(Number(r.valor_estimado)) ? Number(r.valor_estimado) : null,
      justificacao: r.justificacao || null,
      accao_sugerida: r.accao_sugerida || null,
    });
  }
  return porIndice;
}

/**
 * Classifica um lote. Nunca lanca: devolve um Map indice -> classificacao.
 * Itens sem resposta do modelo caem para o score do pre-filtro.
 */
async function classificarLote(itens, { log } = {}) {
  const fallback = (item) => ({
    score: item.score_prefilter ?? 0,
    relevante: (item.score_prefilter ?? 0) >= config.scan.relevanceMinScore,
    potencial: 'medio',
    categoria: item.categoria || null,
    entidade: item.entidade || null,
    prazo: null,
    valor_estimado: Number.isFinite(item.valor_estimado) ? item.valor_estimado : null,
    justificacao: 'Sem classificacao por IA (rever manualmente). Score do pre-filtro por palavras-chave.',
    accao_sugerida: 'Rever manualmente.',
    semIa: true,
  });

  if (!config.hasAiKey()) {
    if (log) log('Sem OPENROUTER_API_KEY: a usar apenas o pre-filtro por palavras-chave.');
    return new Map(itens.map((item, i) => [i, fallback(item)]));
  }

  try {
    const data = await fetchJson(`${config.openrouter.baseUrl}/chat/completions`, {
      method: 'POST',
      timeoutMs: 120000,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.openrouter.apiKey}`,
        'HTTP-Referer': config.openrouter.referer,
        'X-Title': config.openrouter.title,
      },
      body: JSON.stringify({
        model: config.openrouter.model,
        messages: [
          { role: 'system', content: systemPrompt() },
          { role: 'user', content: userPrompt(itens) },
        ],
        // 0 = o mais determinista possivel. Com 0.1 o mesmo item era avaliado
        // com notas muito diferentes entre pesquisas (uma chegou a dar 52 e
        // noutra 15), o que tornava o historico incoerente.
        temperature: 0,
        response_format: { type: 'json_object' },
      }),
    });

    const conteudo = data?.choices?.[0]?.message?.content;
    const reconciliado = reconciliar(extrairJson(conteudo), itens);

    if (!reconciliado.size && log) {
      log('O modelo nao devolveu JSON interpretavel; a usar pre-filtro para este lote.');
    }

    const porIndice = new Map();
    for (let i = 0; i < itens.length; i += 1) {
      porIndice.set(i, reconciliado.get(i) || fallback(itens[i]));
    }
    return porIndice;
  } catch (error) {
    if (log) log(`Erro ao chamar o modelo (${error.message}); a usar pre-filtro para este lote.`);
    return new Map(itens.map((item, i) => [i, fallback(item)]));
  }
}

module.exports = { classificarLote, extrairJson, reconciliar, systemPrompt };