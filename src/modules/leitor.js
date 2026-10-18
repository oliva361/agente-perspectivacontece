'use strict';

const { contextoEmpresa, ModeloIndisponivel } = require('../core/ia');

/**
 * Analise de documentos extensos: cadernos de encargos, regulamentos,
 * contratos, diplomas, especificacoes tecnicas.
 *
 * O objectivo nao e resumir — e encontrar o que te obriga a agir: prazos,
 * criterios que decides mal se nao vires a tempo, valores e clausulas que
 * daham para discussao antes de assinares.
 */

const PROMPT_DOCUMENTO = (temas = []) => `Analisa este documento e devolve JSON. Trabalhas para uma empresa de
consultoria e formacao de seguranca no trabalho em Portugal.

${contextoEmpresa()}
${temas.length ? `TEMAS QUE O UTILIZADOR QUER VER NESTE DOCUMENTO: ${temas.join(', ')}. Repara nestes temas mesmo quando a clausula nao diz "deve" — e o que ele pediu para nao passar despercebido.\n` : ''}
OBJECTIVO: nao resumir. Extrair tudo o que obriga a uma ACCAO ou que UM ERRO CUSTA DINHEIRO.

Devolve exactamente este JSON:
{
  "tipo_documento": "caderno de encargos | contrato | diploma legal | especificacao tecnica | normas | outro",
  "resumo": "2-3 frases: o que e este documento e quem o emitiu",
  "obrigacoes": [
    { "obrigacao": "o que tem de ser feito", "prazo": "YYYY-MM-DD ou texto ou null", "responsavel": "quem", "critico": true }
  ],
  "prazos": [
    { "data": "YYYY-MM-DD ou texto", "descricao": "a que se refere", "urgente": true }
  ],
  "criterios_aceitacao": ["como e que o cliente avalia o trabalho — nota, inspecao, relatorio"],
  "documentos_em_falta": ["o que e preciso entregar e o documento nao diz se e preciso"],
  "valores": [
    { "descricao": "preco base, penalizacao, premio", "valor": 0.0, "unidade": "EUR", "nota": "condicoes relevantes" }
  ],
  "riscos_contratuais": ["clausulas que dao para recusa, indemnizacao, subcontratacao, prazo"],
  "exigencias_legais": ["normas e diplomas referidos: DL, portarias, NP EN"],
  "pontos_a_esclarecer": ["perguntas a fazer ao cliente ANTES de assumir"],
  "afirmacoes_que_exigem_fonte": ["afirmacoes tecnicas que precisam de verificacao numa norma"],
  "oportunidades": ["o que neste documento permite vender ou oferecer a outros clientes"]
}

REGRAS:
- So escreve o que esta no documento. Se nao diz um prazo, escreve null — nunca inventes datas.
- Datas: extrai no formato do documento; so usa YYYY-MM-DD se o documento der a data sem ambiguidade.
- penalizacoes, garantias e obrigacoes de recurso sao sempre criticos.
- Um caderno de encargos que nao diz o que e preciso submeter: diz isso em documentos_em_falta.
- Escreve em portugues de Portugal, sem acentos se o resto do texto nao os tiver.
- Responde de imediato, sem raciocinio passo-a-passo. So JSON.`;

/**
 * Analisa o texto de um documento.
 * Devolve { ok, analise } ou { ok:false, erro }.
 */
async function analisarDocumento({ texto, nomeFicheiro, temas = [] }) {
  if (!texto || texto.trim().length < 50) {
    return { ok: false, erro: 'O documento nao tem texto suficiente para analisar. Se for um PDF digitalizado, o texto nao e extraivel automaticamente.' };
  }

  // Documentos muito longos: envia o inicio e o fim, onde estao os anexos
  // e as clausulas finais. Cortar o meio e melhor que recusar o ficheiro.
  const MAX = 26000;
  let corpo = texto;
  let truncado = false;
  if (texto.length > MAX) {
    const inicio = texto.slice(0, Math.floor(MAX * 0.7));
    const fim = texto.slice(-Math.floor(MAX * 0.3));
    corpo = `${inicio}\n\n[... ${texto.length - MAX} caracteres omitidos ...]\n\n${fim}`;
    truncado = true;
  }

  const resposta = await pedirJsonSemLancar({
    sistema: PROMPT_DOCUMENTO(temas),
    usuario: `FICHEIRO: ${nomeFicheiro || 'desconhecido.pdf'}\n\nTEXTO:\n${corpo}`,
    maxTokens: 12000,
  });

  if (!resposta.ok) return { ok: false, erro: resposta.erro };
  return { ok: true, analise: normalisar(resposta.dados), truncado };
}

// Envolvente para nao lidar com excecoes em cada sitio.
async function pedirJsonSemLancar(args) {
  try {
    // eslint-disable-next-line global-require
    const { pedirJson } = require('../core/ia');
    return await pedirJson(args);
  } catch (error) {
    if (error instanceof ModeloIndisponivel) return { ok: false, erro: error.message };
    throw error;
  }
}

/** Garante que todos os campos existem, mesmo que o modelo os omita. */
function normalisar(dados) {
  const lista = (v) => (Array.isArray(v) ? v : []);
  return {
    tipo_documento: dados.tipo_documento || 'outro',
    resumo: dados.resumo || '',
    obrigacoes: lista(dados.obrigacoes),
    prazos: lista(dados.prazos),
    criterios_aceitacao: lista(dados.criterios_aceitacao),
    documentos_em_falta: lista(dados.documentos_em_falta),
    valores: lista(dados.valores),
    riscos_contratuais: lista(dados.riscos_contratuais),
    exigencias_legais: lista(dados.exigencias_legais),
    pontos_a_esclarecer: lista(dados.pontos_a_esclarecer),
    afirmacoes_que_exigem_fonte: lista(dados.afirmacoes_que_exigem_fonte),
    oportunidades: lista(dados.oportunidades),
  };
}

/** Resumo curto para a lista de documentos ja lidos. */
function resumirParaLista(analise) {
  const partes = [];
  if (analise.tipo_documento && analise.tipo_documento !== 'outro') partes.push(analise.tipo_documento);
  if (analise.prazos?.length) partes.push(`${analise.prazos.length} prazo(s)`);
  if (analise.obrigacoes?.filter((o) => o.critico).length) {
    partes.push(`${analise.obrigacoes.filter((o) => o.critico).length} obrigacao(oes) critica(s)`);
  }
  if (analise.riscos_contratuais?.length) partes.push(`${analise.riscos_contratuais.length} risco(s)`);
  return partes.join(' · ') || 'analisado';
}

module.exports = { analisarDocumento, normalisar, resumirParaLista, PROMPT_DOCUMENTO };