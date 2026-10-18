'use strict';

const profile = require('../core/company');

/**
 * Pre-filtro deterministico.
 *
 * Corre ANTES do modelo de IA. Serve para duas coisas:
 *   1. nao gastar tokens em ~230 dos ~264 itens diarios do Diario da Republica;
 *   2. funcionar mesmo sem chave de IA configurada.
 *
 * Nao decide o que e oportunidade — apenas separa o ruido do sinal.
 */

/** Remove acentos e pasa a minusculas, para casar "protecção" com "proteccao". */
function normalizar(texto) {
  return String(texto || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function textoNormalizado(item) {
  return normalizar([item.titulo, item.ementa, item.entidade].filter(Boolean).join(' | '));
}

/**
 * Devolve { score, termos[], termoPrincipal, qualificado }.
 *
 * `qualificado` e a condicao de passagem: pelo menos um termo do nucleo de SST.
 * Pontos de contexto (hospital, hotelaria, municipio) NAO qualificam sozinhos —
 * sem esta regra, a compra de material clinico por um hospital entrava na lista
 * de oportunidades.
 */
function avaliar(item) {
  const texto = textoNormalizado(item);
  const encontrados = [];
  const contexto = [];

  const casar = (termo) => {
    const escaped = termo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    // Limite de palavra em termos curtos ('sst', 'map', 'sbv') para evitar falsos positivos.
    return new RegExp(termo.length <= 3 ? `\\b${escaped}\\b` : escaped, 'i').test(texto);
  };

  let somaNucleo = 0;
  for (const [termo, peso] of Object.entries(profile.termos)) {
    if (peso <= 0 || !casar(termo)) continue;
    somaNucleo += peso;
    encontrados.push({ termo, peso });
  }

  let somaContexto = 0;
  for (const [termo, peso] of Object.entries(profile.contexto)) {
    if (!casar(termo)) continue;
    somaContexto += peso;
    contexto.push({ termo, peso });
  }

  encontrados.sort((a, b) => b.peso - a.peso);
  contexto.sort((a, b) => b.peso - a.peso);

  // So e oportunidade se houver materia de SST, e nao so o setor do cliente.
  const qualificado = somaNucleo >= 18;

  let soma = somaNucleo + Math.min(somaContexto, 25);
  let negativo = null;

  if (!qualificado) {
    // Sem materia de SST: ou e ruido, ou fica muito abaixo do limiar.
    soma = Math.min(soma, 25);
    for (const termo of profile.negativos) {
      if (normalizar(termo) && texto.includes(normalizar(termo))) {
        negativo = termo;
        soma -= 25;
        break;
      }
    }
  }

  return {
    score: Math.max(0, Math.min(100, soma)),
    qualificado,
    termos: encontrados.slice(0, 6),
    contexto: contexto.slice(0, 4),
    termoPrincipal: encontrados[0]?.termo || null,
    negativo,
  };
}

function filtrar(itens, minScore) {
  const aceites = [];
  const rejeitados = [];
  for (const item of itens) {
    const avaliacao = avaliar(item);
    if (avaliacao.qualificado && avaliacao.score >= minScore) {
      aceites.push({
        ...item,
        score_prefilter: avaliacao.score,
        termo_principal: avaliacao.termoPrincipal,
      });
    } else {
      rejeitados.push({
        titulo: item.titulo,
        score: avaliacao.score,
        motivo: avaliacao.qualificado ? 'abaixo do limiar' : 'sem materia de SST',
      });
    }
  }
  return { aceites, rejeitados };
}

module.exports = { avaliar, filtrar, normalizar };