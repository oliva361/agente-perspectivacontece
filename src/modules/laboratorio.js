'use strict';

const db = require('../core/db');
const { pedirTexto, pedirJson, contextoEmpresa, ModeloIndisponivel } = require('../core/ia');

/**
 * Laboratorio de conteudos.
 *
 * Uma fonte boa, varios formatos. O objectivo nao e "gerar texto" — e nao
 * repetir. Por isso o arquivo importa tanto quanto a geracao: antes de escrever
 * sobre um tema, o agente le o que ja escreveu sobre ele e o que ja foi
 * publicado, e evita dizer a mesma coisa duas vezes.
 *
 * Ponto de honra: todo o conteudo que sai daqui diz ao cliente para confirmar
 * a interpretacao tecnica na fonte oficial. Conteudo sobre SST sem fonte e
 * risco de auditoria.
 */

const FORMATOS = [
  {
    chave: 'linkedin',
    rotulo: 'Artigo LinkedIn',
    instrucao: 'Artigo de 600 a 900 palavras para LinkedIn, em 3 a 5 paragrafos curtos com subtitulos. '
      + 'Tom de quem explica a um gestor de hotel ou de uma construtora porque isto lhe importa. '
      + 'Sem jargao sem explicacao. Sem emojis a mais. Abre com uma situacao concreta, nao com uma definicao.',
  },
  {
    chave: 'curto',
    rotulo: 'Publicacao curta',
    instrucao: 'Publicacao de 120 a 200 palavras, uma unica ideia, um unico appel a acao. '
      + 'Para Facebook ou Instagram sem hashtag. Direto ao ponto.',
  },
  {
    chave: 'video',
    rotulo: 'Guiao de video',
    instrucao: 'Guiao de video de 90 segundos. Formato: GANCHO (5s) - PROBLEMA (15s) - '
      + 'EXPLICACAO (40s) - O QUE FAZER (25s) - FECHO (5s). Cada bloco com o que se ve no ecrã e o que se diz. '
      + 'Sem imagens, so indications de cena.',
  },
  {
    chave: 'faq',
    rotulo: 'Perguntas frequentes',
    instrucao: '6 a 8 perguntas que um cliente faz sobre este tema, com resposta de 2 a 4 frases cada. '
      + 'Ordena das mais frequentes para as mais especificas. Perguntas como um cliente as faria de verdade.',
  },
  {
    chave: 'comercial',
    rotulo: 'Material comercial',
    instrucao: 'Material de apoio a uma proposta: titulo, o problema que o cliente tem, o que a empresa faz '
      + 'sobre isso (3 a 5 servicos concretos), o que o cliente recebe, e um fecho com chamada a contacto. '
      + 'Pronto a enviar por email ou a levar a uma reuniao.',
  },
];

const SISTEMA = `Escreves conteudos tecnicos para a "${require('../core/company').name}", uma empresa de
consultoria e formacao de seguranca no trabalho em Portugal.

${contextoEmpresa()}

REGRAS INEGOCIÁVEIS:
- Português de Portugal, com acentuação correta.
- Nunca inventes: uma lei, um decreto, um prazo ou um valor que não esteja na fonte. Se precisares
  de citar um diploma que não foi dado, escreve [CONFIRMAR NA FONTE] no sítio.
- Nunca afirmes que algo é obrigatório sem dizer qual é o diploma.
- Escreve para o cliente final (um hoteleiro, um construtor, um gestor), não para um técnico.
- Sem promessas de resultado ("garantimos", "eliminamos todos os riscos"). Diz o que se faz.
- Nunca inventes casos de sucesso, números de clientes ou anos de experiência que não te deram.`;

const SISTEMA_FAQ = `${SISTEMA}

Este formato e um FAQ. Responde em JSON:
{"perguntas":[{"pergunta":"...","resposta":"...","exige_confirmacao":false}]}
Poe "exige_confirmacao": true sempre que a resposta depender de um diploma, prazo ou valor não
dado na fonte.`;

const SISTEMA_ANALISE = `Analisa este conteudo ja gerado e devolve JSON:
{"temas":["temas distintos tratados"],"papeis":["quem e o leitor pretendido"],
"duplicavel":true,"duplicavel_porque":"se repete o que ja foi publicado, diz porque; senao string vazia",
"afirmacoes_sem_fonte":["afirmacoes tecnicas ou legais que carecem de verificacao"],
"sugestao_proximo_tema":"um tema que nao se sobrepoe a este"}`;

/** Resumo do que ja foi escrito — a materia-prima do "nao repetir". */
async function arquivo() {
  const registos = await db.listarConteudos({ limite: 300 });
  const porTema = new Map();
  for (const c of registos) {
    if (!porTema.has(c.tema)) porTema.set(c.tema, []);
    porTema.get(c.tema).push(c);
  }
  return { registos, temas: [...porTema.keys()] };
}

/**
 * Gera conteudos a partir de uma fonte.
 * Devolve { ok, gerados: [{formato, rotulo, texto, ...}] } ou { ok:false, erro }.
 */
async function gerar({ fonte, tema, origem = null, formatosPedidos = ['linkedin', 'curto', 'video', 'faq', 'comercial'] }) {
  const textoFonte = String(fonte || '').trim();
  if (textoFonte.length < 40) {
    return { ok: false, erro: 'A fonte e demasiado curta. Cola o texto completo (minimo 40 caracteres).' };
  }

  const { temas: temasAnteriores, registos } = await arquivo();

  // O que ja se disse sobre este tema — para nao repetir.
  const doTema = registos.filter((c) => c.tema === tema);
  const historico = doTema
    .slice(0, 6)
    .map((c) => `[${c.formato}] ${c.texto.slice(0, 400)}`)
    .join('\n\n');

  let contextoRepeticao = '';
  if (historico) {
    contextoRepeticao = `\n\nJA ESCRIVESTE SOBRE "${tema}" ${doTema.length} VEZ(ES). O que ja foi dito:\n`
      + `${historico}\nNao repitas estas ideias nem o mesmo enquadramento.`;
  }
  if (temasAnteriores.length) {
    contextoRepeticao += `\n\nTEMAS JA TRATADOS NO ARQUIVO (nao repitas): ${temasAnteriores.join(', ')}`;
  }

  const pedidos = FORMATOS.filter((f) => formatosPedidos.includes(f.chave));
  const gerados = [];

  for (const formato of pedidos) {
    const eFaq = formato.chave === 'faq';
    const sistema = eFaq ? SISTEMA_FAQ : SISTEMA;

    let resposta;
    try {
      resposta = eFaq
        // eslint-disable-next-line no-await-in-loop
        ? await pedirJson({
          sistema,
          usuario: `TEMA: ${tema}\n\nFONTE:\n${textoFonte}${contextoRepeticao}`,
          maxTokens: 8000,
        })
        // eslint-disable-next-line no-await-in-loop
        : await pedirTexto({
          sistema,
          usuario: `FORMATO: ${formato.instrucao}\n\nTEMA: ${tema}\n\nFONTE:\n${textoFonte}${contextoRepeticao}`,
          temperatura: 0.6,
          maxTokens: 9000,
        });
    } catch (error) {
      if (error instanceof ModeloIndisponivel) return { ok: false, erro: error.message };
      throw error;
    }

    if (!resposta.ok) {
      gerados.push({ formato: formato.chave, rotulo: formato.rotulo, erro: resposta.erro });
      continue;
    }

    if (eFaq) {
      const perguntas = Array.isArray(resposta.dados.perguntas) ? resposta.dados.perguntas : [];
      const texto = perguntas.map((p) => `**${p.pergunta}**\n\n${p.resposta}`).join('\n\n');
      const semFonte = perguntas
        .filter((p) => p.exige_confirmacao)
        .map((p) => `${p.pergunta} — a resposta depende de um diploma ou prazo a confirmar`);
      // eslint-disable-next-line no-await-in-loop
      const guardado = await db.guardarConteudo({
        fonte: origem || `tema:${tema}`, tema, formato: 'faq', texto, afirmacoes_sem_fonte: semFonte,
      });
      gerados.push({
        id: guardado.id, formato: 'faq', rotulo: formato.rotulo,
        texto, afirmacoes_sem_fonte: semFonte, perguntas,
      });
    } else {
      const texto = resposta.texto.trim();
      // eslint-disable-next-line no-await-in-loop
      const guardado = await db.guardarConteudo({
        fonte: origem || `tema:${tema}`, tema, formato: formato.chave, texto,
        afirmacoes_sem_fonte: extrairMarcadores(texto),
      });
      gerados.push({
        id: guardado.id,
        formato: formato.chave,
        rotulo: formato.rotulo,
        texto,
        afirmacoes_sem_fonte: extrairMarcadores(texto),
      });
    }
  }

  const comErro = gerados.filter((g) => g.erro);
  return {
    ok: true,
    gerados,
    evitadosRepeticao: doTema.length,
    aviso: comErro.length ? `${comErro.length} formato(s) falharam.` : null,
  };
}

/** O modelo marca [CONFIRMAR NA FONTE] onde nao tinha base. */
function extrairMarcadores(texto) {
  const marcadores = new Set();
  const re = /\[(CONFIRMAR[^\]]*)\]/gi;
  let m = re.exec(texto);
  while (m) {
    marcadores.add(m[0].replace(/[[\]]/g, ''));
    m = re.exec(texto);
  }
  // Frases com afirmacao legal forte mas sem citar diploma.
  for (const frase of texto.split(/(?<=[.!?])\s+/)) {
    if (frase.length < 40 || frase.length > 300) continue;
    if (/\b(obrigatorio|obrigatoria|proibido|penalizado|deve obrigatoriamente)\b/i.test(frase)
      && !/\b(dl|lei|portaria|decreto-lei|np en|iso)\b/i.test(frase)) {
      marcadores.add(frase.trim().slice(0, 160));
    }
  }
  return [...marcadores];
}

/** Sugere proximos temas a partir do arquivo — para nao esgotar o assunto. */
async function sugerirProximosTemas({ temas = [] } = {}) {
  const { registos, temas:JaFeitos } = await arquivo();
  if (!JaFeitos.length && !temas.length) return { ok: true, sugestoes: [] };

  try {
    const resposta = await pedirJson({
      sistema: 'Suggere proximos temas de seguranca no trabalho para uma empresa de consultoria e '
        + 'formacao em Portugal. Responde so JSON: {"sugestoes":[{"tema":"...","porque":"1 frase"}]}',
      usuario: `${temas.length ? `TEMAS QUE QUEREMOS ABORDAR: ${temas.join(', ')}\n\n` : ''}`
        + `TEMAS JA TRATADOS: ${JaFeitos.join(', ')}\n\nUltimos conteúdos:\n`
        + `${registos.slice(0, 10).map((c) => `- ${c.tema} (${c.formato})`).join('\n')}`,
      maxTokens: 4000,
    });
    if (!resposta.ok) return { ok: false, erro: resposta.erro };
    return { ok: true, sugestoes: resposta.dados.sugestoes || [] };
  } catch (error) {
    if (error instanceof ModeloIndisponivel) return { ok: false, erro: error.message };
    throw error;
  }
}

module.exports = { gerar, arquivo, sugerirProximosTemas, FORMATOS, extrairMarcadores };