
/**
 * Scan pela linha de comandos. Util para correr o agente num cron diario:
 *
 *   npm run scan:headless
 *
 * As credenciais vem do .env (ver .env.example).
 */

const { executarScan } = require('../src/pipeline/scan');
const db = require('../src/core/db');

(async () => {
  console.log('=== Agente Perspectivacontece — pesquisa de oportunidades ===\n');
  const relatorio = await executarScan({
    onLog: (msg) => console.log(`  ${msg}`),
    onProgress: () => {},
  });

  console.log('\n--- Resultado ---');
  console.log(`Recolhidos...... ${relatorio.recolhidos}`);
  console.log(`Candidatos...... ${relatorio.candidatos}`);
  console.log(`Reutilizados.... ${relatorio.reutilizados} (texto sem mudanca, nao voltaram a ser avaliados)`);
  console.log(`A classificar... ${relatorio.aClassificar}`);
  console.log(`Relevantes...... ${relatorio.relevantes}`);
  console.log(`Novos........... ${relatorio.novos}`);
  console.log(`Fontes com erro. ${relatorio.erros}`);
  console.log(`Recolha......... ${(relatorio.tempoRecolhaMs / 1000).toFixed(1)}s`);
  console.log(`Classificacao... ${(relatorio.tempoClassificarMs / 1000).toFixed(1)}s`);
  console.log(`Total........... ${(relatorio.duracaoMs / 1000).toFixed(1)}s`);

  const stats = await db.estatisticas();
  console.log(`\nTotal na base... ${stats.total} (${stats.oportunidades} oportunidades)`);

  const topo = await db.listarOportunidades({ minScore: 45, limite: 10 });
  if (topo.length) {
    console.log('\n--- Top 10 ---');
    for (const o of topo) {
      console.log(`[${o.score_relevancia}] ${o.titulo.slice(0, 95)}`);
      if (o.entidade) console.log(`      ${o.entidade}`);
      if (o.accao_sugerida) console.log(`      -> ${o.accao_sugerida}`);
    }
  } else if (relatorio.semIa) {
    console.log('\nNenhuma acima do limiar. Sem chave de IA configurada — so o filtro por palavras contou.');
  } else {
    console.log('\nNenhuma acima do limiar desta vez. A IA foi consultada e nao Considerou nenhum');
    console.log('dos candidatos com pontuacao suficiente. Normal num dia sem oportunidades SST.');
    console.log('Os candidatos continuam guardados: baixa o score minimo para os ver.');
  }

  db.closeDb();
  process.exit(0);
})().catch((error) => {
  console.error('\nFALHOU:', error);
  process.exit(1);
});