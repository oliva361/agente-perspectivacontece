'use strict';

const db = require('../core/db');
const config = require('../core/config');
const { filtrar } = require('./extract');
const { classificarLote } = require('./classify');

const fontes = [
  require('../sources/dre-serie2'),
  require('../sources/dre-serie1'),
  require('../sources/base'),
  require('../sources/apoios'),
];

/**
 * Executa um scan completo.
 *
 * Recolhe de todas as fontes, passa o pre-filtro, pede ao modelo para julgar os
 * candidatos e grava o que sobrevive. Nenhuma fonte pode fazer o scan falhar:
 * uma fonte em erro e registada e o resto continua.
 */
async function executarScan({ onProgress = () => {}, onLog = () => {} } = {}) {
  const runId = await db.startRun();
  const t0 = Date.now();
  const relatorio = {
    runId,
    fontes: [],
    recolhidos: 0,
    candidatos: 0,
    novos: 0,
    relevantes: 0,
    erros: 0,
    semIa: !config.hasAiKey(),
    duracaoMs: 0,
    // Poupanca
    reutilizados: 0,
    aClassificar: 0,
    tempoRecolhaMs: 0,
    tempoClassificarMs: 0,
  };

  try {
    const brutos = [];

    /* Recolha em paralelo: as fontes nao dependem umas das outras e o
       BASE responde em segundos mesmo quando falha. Somar esperas uma a uma
       desperdicava tempo. */
    const tRecolha = Date.now();
    const resultados = await Promise.all(
      fontes.map(async (fonte) => {
        try {
          const itens = await fonte.recolher({ log: onLog });
          await db.definirEstadoFonte(fonte.id, { url: fonte.url, ok: true, itens: itens.length });
          return { fonte, itens, erro: null };
        } catch (error) {
          await db.definirEstadoFonte(fonte.id, { url: fonte.url, ok: false, erro: error.message });
          return { fonte, itens: [], erro: error.message };
        }
      }),
    );
    relatorio.tempoRecolhaMs = Date.now() - tRecolha;

    for (const { fonte, itens, erro } of resultados) {
      brutos.push(...itens);
      relatorio.fontes.push({ nome: fonte.nome, id: fonte.id, itens: itens.length, erro });
      if (erro) {
        relatorio.erros += 1;
        onLog(`FALHA em ${fonte.nome}: ${erro}`);
      }
    }
    onProgress({ fase: 'recolha', total: brutos.length });

    relatorio.recolhidos = brutos.length;
    onLog(`${brutos.length} itens recolhidos de ${relatorio.fontes.length} fontes em ${(relatorio.tempoRecolhaMs / 1000).toFixed(1)}s.`);

    // Pre-filtro: separa o ruido antes de gastar tokens.
    const { aceites, rejeitados } = filtrar(brutos, config.scan.prefilterMinScore);
    relatorio.candidatos = aceites.length;
    relatorio.descartadosPrefiltro = rejeitados.length;
    onLog(`Pre-filtro: ${aceites.length} candidatos (${rejeitados.length} descartados).`);

    // Gravar tudo o que passou o pre-filtro, mesmo sem IA. Assim o historico
    // nunca se perde e da para reclassificar mais tarde.
    const jaResolvidos = await db.hashesJaClassificados();
    const aClassificar = [];
    let reutilizados = 0;

    for (const item of aceites) {
      const hash = db.conteudoHash(item);
      if (jaResolvidos.has(hash)) reutilizados += 1;
      const { id, criado } = await db.upsertOportunidade(item);
      if (criado) relatorio.novos += 1;
      if (!jaResolvidos.has(hash)) aClassificar.push({ id, item });
    }

    relatorio.reutilizados = reutilizados;
    relatorio.aClassificar = aClassificar.length;

    if (reutilizados) {
      onLog(`${reutilizados} item(ns) sem mudanca desde a ultima classificacao — reutilizados.`);
    }
    if (!aClassificar.length) {
      onLog('Nada novo a julgar. Pesquisa terminada.');
    }

    /* Classificacao em paralelo. Cada pedido e independente; running-os
       em serie multiplicava a espera pelo numero de lotes. Limita-se a
       concorrencia para nao levar rate-limit dos gratuitos. */
    const tClassificar = Date.now();
    const tamanhoLote = config.scan.aiBatchSize;
    const lotes = [];
    for (let i = 0; i < aClassificar.length; i += tamanhoLote) {
      lotes.push(aClassificar.slice(i, i + tamanhoLote));
    }

    const CONCURRENCIA = 3;
    let feitos = 0;
    for (let i = 0; i < lotes.length; i += CONCURRENCIA) {
      const grupo = lotes.slice(i, i + CONCURRENCIA);
      const classificacoes = await Promise.all(
        grupo.map((lote) => classificarLote(lote.map((g) => g.item), { log: onLog })),
      );

      for (let j = 0; j < grupo.length; j += 1) {
        const lote = grupo[j];
        const mapa = classificacoes[j];

        for (let k = 0; k < lote.length; k += 1) {
          const classificacao = mapa.get(k);
          if (!classificacao) continue;

          if (classificacao.categoria) lote[k].item.categoria = classificacao.categoria;

          if (classificacao.relevante) {
            await db.aplicarClassificacao(lote[k].id, classificacao);
            relatorio.relevantes += 1;
          } else {
            await db.aplicarClassificacao(lote[k].id, {
              ...classificacao,
              score: Math.min(classificacao.score, config.scan.relevanceMinScore - 1),
            });
          }
        }
        feitos += lote.length;
      }
      onProgress({ fase: 'classificacao', feitos, total: aClassificar.length });
    }
    relatorio.tempoClassificarMs = Date.now() - tClassificar;

    relatorio.duracaoMs = Date.now() - t0;
    const estado = relatorio.erros ? 'parcial' : 'ok';
    await db.finishRun(runId, {
      estado,
      resumo: JSON.stringify({
        recolhidos: relatorio.recolhidos,
        candidatos: relatorio.candidatos,
        reutilizados: relatorio.reutilizados,
        relevantes: relatorio.relevantes,
        novos: relatorio.novos,
        semIa: relatorio.semIa,
      }),
    });
    onLog(`Scan concluido em ${(relatorio.duracaoMs / 1000).toFixed(1)}s.`);
    return relatorio;
  } catch (error) {
    relatorio.duracaoMs = Date.now() - t0;
    await db.finishRun(runId, { estado: 'erro', resumo: String(error.message) });
    throw error;
  }
}

module.exports = { executarScan, fontes };