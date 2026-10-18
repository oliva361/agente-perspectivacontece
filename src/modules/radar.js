'use strict';

const http = require('../core/http');
const { parseRss } = require('../core/rss');
const db = require('../core/db');
const { pedirJson, contextoEmpresa, ModeloIndisponivel } = require('../core/ia');
const { TOPICOS, topicosDe, TEMPOS_DE_APLICACAO, topicosPadraoParaBase, contarActivos, diplomasBaseDoTopico } = require('./topicos-legislacao');

/**
 * Radar de mudancas legislativas.
 *
 * O Diario da Republica nao tem API de pesquisa, so o RSS do dia. Por isso o
 * radar nao e um arquivo de consulta: e um vigilancia que cresce dia a dia,
 * a partir de uma leitura diaria da Serie I. Cada diploma novo e classificado
 * por topico e analisado quanto ao impacto real na atividade.
 *
 * A distincao importante: isto NAO e um concurso a que se concorre. E uma
 * mudanca legal que cria uma oportunidade comercial — avisar os clientes de
 * que a lei mudou e vender actualizacao de conformidade.
 */

const FEED_SERIE_I = 'https://files.dre.pt/rss/serie1.xml';

/**
 * Rede mais larga que a do scan de oportunidades.
 * O scan so guarda o que e claramente SST; o radar apanha tudo o que tem
 * arriscar a affectar, e deixa a IA decidir o que e ruido.
 */
/** O que nao e legislacao: despachos de nomeacao, avisos de taxas, adicoes. */
const EXCLUIR =
  /^(despacho|aviso|declara[çc][ãa]o de retifica[çc][ãa]o) n\.?[ºo] [\dA-Z-]+\/\d{4}/i;

/** Palavras que, sozinhas, indicam que o diploma e sobre outra coisa. */
const SEM_ASSUNTO =
  /taxas? (?:de|do|dos)|fixam-se as taxas|cota[çc][ãa]o|ouro|tabela de taxas|desvaloriza[çc][ãa]o do euro|designa[çc][ãa]o de|cessa[çc][ãa]o de fun|exonerac?|[üu]ltima linha/i;

function parseDataIso(texto) {
  const m = String(texto || '').match(/de\s+(\d{4})-(\d{2})-(\d{2})\s*$/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

/** Recolhe a Serie I e filta o que pode afectar a actividade. */
/**
 * Carrega os topicos da base e garante que os de origem existem.
 * O utilizador pode acrescentar os seus — e o radar passa a vigiar esses
 * temas em conjunto com a seguranca no trabalho.
 */
async function topicosActivos() {
  await db.semearTopicosPadrao(topicosPadraoParaBase());
  return db.listarTopicosRadar();
}

async function recolher() {
  const xml = await http.fetchText(FEED_SERIE_I, { timeoutMs: 45000 });
  const feed = parseRss(xml);
  const topicos = await topicosActivos();

  const candidatos = [];
  // Os descartados tambem sao devueltos, com o motivo. Sem isto, um dia sem
  // legislacao relevante mostrava "2.publicacoes" e um ecrã vazio, sem
  // explicacao — parecia que o radar estava avariado.
  const rejeitados = [];

  for (const item of feed.itens) {
    if (!item.link || !item.titulo) continue;
    const texto = `${item.titulo} ${item.descricao || ''}`;
    const achados = topicosDe(texto, topicos);

    const motivo = achados.length
      ? null
      : SEM_ASSUNTO.test(texto)
        ? 'Portaria de rotina (taxas, designacoes)'
        : 'Sem termo ligado a nenhum topico seguido';
    if (motivo) {
      rejeitados.push({
        referencia: item.titulo.split(' - ')[0].trim(),
        titulo: item.titulo.split(' - ')[0].trim(),
        ementa: (item.descricao || '').trim() || null,
        url: item.link,
        data_publicacao: parseDataIso(item.titulo) || parseDataIso(feed.descricao),
        motivo,
      });
      continue;
    }

    const tituloLimpo = item.titulo.split(' - ')[0].trim();

    candidatos.push({
      referencia: tituloLimpo,
      titulo: tituloLimpo,
      ementa: (item.descricao || '').trim() || null,
      url: item.link,
      data_publicacao: parseDataIso(item.titulo) || parseDataIso(feed.descricao),
      topicos: achados.map((t) => t.chave),
      rotulos_topicos: achados.map((t) => t.rotulo),
    });
  }

  return { candidatos, rejeitados, totalPublicados: feed.itens.length, topicos: topicos.length };
}

const PROMPT_RADAR = `Analisa este diploma publicado no Diario da Republica e avalia o impacto na atividade de uma empresa de consultoria e formacao de seguranca no trabalho em Portugal.

${contextoEmpresa()}

Devolve exactamente este JSON:
{
  "afeta_atividade": true,
  "motivo": "1 frase — porque e que afecta (ou nao) os clientes desta empresa",
  "tipo_ato": "alteracao | diploma novo | revisao | regulamento | norma tecnica | sem relacao",
  "o_que_muda": "2-3 frases, em linguagem corrente — o que muda na pratica",
  "quem_afeta": ["perfis de cliente afetados: hoteleiros, construtoras, industria, municipios..."],
  "servicos_da_empresa_relacionados": ["qual dos servicos da empresa etrlacionado"],
  "data_aplicacao": "YYYY-MM-DD ou null",
  "prazo_aplicacao": "imediata | curto | medio | futura | indefinido",
  "acao_recomendada": "o que a empresa deve fazer, em 1 frase concreta",
  "oportunidade_comercial": "como vender isto aos clientes, ou null se nao houver",
  "confianca": 0,
  "tem_erro": false,
  "erro": "se tem_erro for true, diz o que faltou no diploma para avaliar. Se false, string vazia."
}

REGRAS:
- Se o diploma nao tem relacao com seguranca no trabalho, "afeta_atividade": false e "tipo_ato": "sem relacao". Nao inventes.
- NUNCA inventes uma data de aplicacao. Se o diploma nao a diz, escreve null e "prazo_aplicacao": "indefinido".
- "confianca" e de 0 a 100: quanto tens certeza do que escreveste, lendo apenas a ementa.
- Responde de imediato, sem raciocinio passo-a-passo. So JSON.`;

/** Analisa um diploma com a IA. */
async function analisarDiploma(diploma) {
  let resposta;
  try {
    resposta = await pedirJson({
      sistema: PROMPT_RADAR,
      usuario: `DIPLOMA: ${diploma.titulo}\nPublicacao: ${diploma.data_publicacao || 'nao indicada'}\nEMENTA: ${diploma.ementa || 'sem ementa'}\nURL: ${diploma.url}`,
      maxTokens: 9000,
    });
  } catch (error) {
    if (error instanceof ModeloIndisponivel) return { ok: false, erro: error.message };
    throw error;
  }

  if (!resposta.ok) return { ok: false, erro: resposta.erro };
  const a = resposta.dados;

  const prazos = Object.fromEntries(TEMPOS_DE_APLICACAO.map((t) => [t.chave, true]));
  return {
    ok: true,
    analise: {
      afeta_atividade: a.afeta_atividade !== false,
      motivo: a.motivo || '',
      tipo_ato: a.tipo_ato || 'sem relacao',
      o_que_muda: a.o_que_muda || '',
      quem_afeta: Array.isArray(a.quem_afeta) ? a.quem_afeta : [],
      servicos_relacionados: Array.isArray(a.servicos_da_empresa_relacionados)
        ? a.servicos_da_empresa_relacionados : [],
      data_aplicacao: /^\d{4}-\d{2}-\d{2}$/.test(a.data_aplicacao || '') ? a.data_aplicacao : null,
      prazo_aplicacao: prazos[a.prazo_aplicacao] ? a.prazo_aplicacao : 'indefinido',
      acao_recomendada: a.acao_recomendada || '',
      oportunidade_comercial: a.oportunidade_comercial || null,
      confianca: Math.max(0, Math.min(100, Number(a.confianca) || 0)),
      tem_erro: a.tem_erro === true,
      erro: a.erro || '',
    },
  };
}

/**
 * Corre o radar: recolhe, deduplica contra o historico e analisa o que e novo.
 */
async function correr({ onLog = () => {} } = {}) {
  const relatorio = {
    publicados: 0,
    filtrados: 0,
    novos: 0,
    analises: 0,
    afectam: 0,
    semChave: false,
  };

  try {
    onLog('A ler o Diario da Republica, Serie I…');
    const { candidatos, rejeitados, totalPublicados } = await recolher();
    relatorio.publicados = totalPublicados;
    relatorio.filtrados = candidatos.length;
    relatorio.descartados = rejeitados.length;
    onLog(`A seguir ${contarActivos()} topicos.`);
    onLog(`${totalPublicados} diplomas publicados hoje, ${candidatos.length} a avaliar, `
      + `${rejeitados.length} descartados.`);

    for (const r of rejeitados) {
      // eslint-disable-next-line no-await-in-loop
      await db.guardarDiploma({ ...r, topicos: [], rotulos_topicos: [] });
      // eslint-disable-next-line no-await-in-loop
      await db.marcarDescartado(r.referencia, r.motivo);
    }

    if (!candidatos.length) {
      onLog('Nada novo com relacao com a tua area.', 'ok');
      return relatorio;
    }

    const conhecidos = await db.referenciasLegislacaoConhecidas();
    relatorio.novos = candidatos.filter((c) => !conhecidos.has(c.referencia)).length;
    onLog(`${relatorio.novos} diploma(s) ainda nao vistos.`);

    for (const candidato of candidatos) {
      if (conhecidos.has(candidato.referencia)) continue;
      // eslint-disable-next-line no-await-in-loop
      await db.guardarDiploma(candidato);
      relatorio.analises += 1;
    }

    if (relatorio.novos && !process.env.OPENROUTER_API_KEY) {
      relatorio.semChave = true;
      onLog('Sem chave de IA: os diplomas ficam guardados por analisar.', 'erro');
      return relatorio;
    }

    let indice = 0;
    for (const candidato of candidatos) {
      if (conhecidos.has(candidato.referencia)) continue;
      indice += 1;
      onLog(`A analisar diploma ${indice}: ${candidato.titulo.slice(0, 70)}…`);

      // eslint-disable-next-line no-await-in-loop
      const r = await analisarDiploma(candidato);
      if (!r.ok) {
        onLog(`  falhou: ${r.erro}`, 'erro');
        continue;
      }
      // eslint-disable-next-line no-await-in-loop
      await db.aplicarAnaliseDiploma(candidato.referencia, r.analise);
      if (r.analise.afeta_atividade) relatorio.afectam += 1;
    }

    onLog(`Radar concluido: ${relatorio.afectam} diploma(s) com impacto na tua area.`, 'ok');
    return relatorio;
  } catch (error) {
    onLog(`Erro no radar: ${error.message}`, 'erro');
    throw error;
  }
}

/**
 * Legislacao em vigor de um tema.
 *
 * Junta tres coisas, e cada uma resolve um problema diferente:
 *
 *   - `base`    : os diplomas que a aplicacao ja conhecia do tema. Sao os que
 *                 regem a materia e nunca mudam de sitio. Nao tem designacao
 *                 porque nao se inventa: sao referencias para ir confirmar.
 *   - `guardado`: o que o utilizador juntou a mao a este tema, com o link que
 *                 ele mesmo copiou do Diario da Republica.
*   - `vista`   : os diplomas que o radar ja apanhou no RSS, com o endereco
 *                 oficial. Sao as alteracoes reais, e isso sim e legislation
 *                 actual.
 *
 * Com `topico = null`, devolve tudo agrupado por tema.
 */
async function legislacaoDeTopico(topico = null) {
  const topicos = await topicosActivos();
  const nomes = topico
    ? topicos.filter((t) => t.nome === topico).map((t) => t.nome)
    : topicos.map((t) => t.nome);

  const doUtilizador = await db.listarLegislacaoTema();
  const vistos = await db.listarDiplomas({ limite: 200 });

  const grupos = [];
  for (const nome of nomes) {
    const base = diplomasBaseDoTopico(nome);
    const guardados = doUtilizador
      .filter((l) => l.topico === nome)
      .map((l) => ({
        referencia: l.referencia, designacao: l.designacao, url: l.url,
        origem: 'guardado', rotulo: nome,
      }));
    const vista = vistos
      .filter((d) => (d.rotulos_topicos || []).includes(nome))
      .slice(0, 10)
      .map((d) => ({
        referencia: d.referencia || d.titulo, designacao: d.ementa || null,
        url: d.url, origem: 'vista', rotulo: nome,
        data_publicacao: d.data_publicacao, afeta_atividade: d.afeta_atividade,
      }));

    grupos.push({ topico: nome, base, guardado: guardados, vista });
  }
  return grupos;
}

module.exports = {
  correr, recolher, analisarDiploma, topicosActivos, legislacaoDeTopico, TOPICOS,
  topicosPadrao: topicosPadraoParaBase,
};