'use strict';

/**
 * Extracao SEM IA.
 *
 * Nao gasta tokens, nao precisa de chave, nao chama nenhum servico externo.
 * E o que permite ao Leitor ser gratuito: tudo o que se segue sao padroes
 * sobre o texto, deterministicos e verificaveis.
 *
 * O que um humano finds num caderno de encargos em dez minutos — datas,
 * valores, diplomas citados, obrigacoes, penalizacoes — e o que a maquina
 * encontra em segundos. O que exige interpretar ("isto obligou-me a alguma
 * coisa?") continua a ser trabalho da IA, e por isso sao coisas separadas.
 */

/* -------------------- datas e prazos -------------------- */

/**
 * Datas em portugues. Trata de "13 de outubro de 2026", "13/10/2026",
 * "13.10.2026" e "em 2026".
 */
const MESES = {
  janeiro: 1, fevereiro: 2, marco: 3, abril: 4, maio: 5, junho: 6,
  julho: 7, agosto: 8, setembro: 9, outubro: 10, novembro: 11, dezembro: 12,
  jan: 1, fev: 2, mar: 3, abr: 4, mai: 5, jun: 6, jul: 7, ago: 8, set: 9, out: 10, nov: 11, dez: 12,
};

function iso(dia, mes, ano) {
  return `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
}

/** Todas as datas encontradas, com o contexto em que aparecem. */
function extrairDatas(texto) {
  const datas = [];

  // "13 de outubro de 2026"
  const reLongo = /\b(\d{1,2})\s+de\s+([a-zç]+)\s+de\s+(\d{4})\b/gi;
  let m = reLongo.exec(texto);
  while (m) {
    const mes = MESES[m[2].toLowerCase()];
    if (mes) datas.push({ data: iso(+m[1], mes, m[3]), forma: m[0], indice: m.index });
    m = reLongo.exec(texto);
  }

  // ISO "2026-10-03" — muito comum em documentos vindos de sistemas oficiais.
  // Tem de ser testado ANTES do padrao dia/mes/ano, senao "2026-10-03" era
  // lido como dia 2026 (invalido) e descartado.
  const reIso = /\b(\d{4})-(\d{2})-(\d{2})\b/g;
  let mIso = reIso.exec(texto);
  while (mIso) {
    const mes = +mIso[2];
    const dia = +mIso[3];
    if (mes >= 1 && mes <= 12 && dia >= 1 && dia <= 31) {
      datas.push({ data: `${mIso[1]}-${mIso[2]}-${mIso[3]}`, forma: mIso[0], indice: mIso.index });
    }
    mIso = reIso.exec(texto);
  }

  // "13/10/2026" e "13.10.2026"
  const reCurto = /\b(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})\b/g;
  m = reCurto.exec(texto);
  while (m) {
    const dia = +m[1];
    const mes = +m[2];
    const ano = +m[3];
    if (dia >= 1 && dia <= 31 && mes >= 1 && mes <= 12) {
      datas.push({ data: iso(dia, mes, ano), forma: m[0], indice: m.index });
    }
    m = reCurto.exec(texto);
  }

  datas.sort((a, b) => a.indice - b.indice);
  return datas;
}

/** Frases que site's a somar um prazo — as datas com um sinal de obrigacao. */
function extrairPrazos(texto) {
  const sinais = /(prazo|entrega|entreg[aá]|apresenta[çc][ãa]o|submiss[ãa]o|candidatura|proposta|concorr[êe]ncia|h[óo]rio|abertura de respostas|admiss[ãa]o de propostas|execu[çc][ãa]o)/i;
  const datas = extrairDatas(texto);
  const prazos = [];
  const vistos = new Set();

  for (const d of datas) {
    const inicio = Math.max(0, d.indice - 220);
    const janela = texto.slice(inicio, d.indice + 160);
    if (!sinais.test(janela)) continue;
    const chave = `${d.data}|${janela.slice(0, 40)}`;
    if (vistos.has(chave)) continue;
    vistos.add(chave);

    const frase = fraseQueContem(texto, d.indice) || janela;
    const dias = diasAte(d.data);
    prazos.push({
      data: d.data,
      forma: d.forma,
      descricao: frase.slice(0, 240),
      expirado: dias !== null && dias < 0,
      dias_restantes: dias,
      urgente: dias !== null && dias <= 15 && dias >= 0,
    });
  }
  return prazos;
}

function diasAte(dataIso) {
  const alvo = new Date(`${dataIso}T23:59:59`);
  if (Number.isNaN(alvo.getTime())) return null;
  return Math.ceil((alvo - Date.now()) / 86400000);
}

/* -------------------- valores -------------------- */

function extrairValores(texto) {
  const valores = [];
  const vistos = new Set();

  // "207.000,00 EUR", "45 000 euros", "12.500,50€"
  const re = /(\d{1,3}(?:[.\s]\d{3})*(?:,\d{2})?)\s*(?:€|EUR|euros?)?/gi;
  let m = re.exec(texto);
  while (m) {
    const bruto = m[1];
    if (/\d,\d{2}$/.test(bruto) || /EUR|€|euros/i.test(m[0])) {
      const numero = Number(bruto.replace(/\s/g, '').replace(/\./g, '').replace(',', '.'));
      if (Number.isFinite(numero) && numero >= 10) {
        const chave = `${numero}`;
        if (!vistos.has(chave)) {
          vistos.add(chave);
          const inicio = Math.max(0, m.index - 110);
          const contexto = texto.slice(inicio, m.index + m[0].length + 90)
            .replace(/\s+/g, ' ').trim();
          valores.push({
            valor: numero,
            unidade: 'EUR',
            contexto,
            indice: m.index,
          });
        }
      }
    }
    m = re.exec(texto);
  }
  return valores.sort((a, b) => a.indice - b.indice);
}

/* -------------------- diplomas e normas -------------------- */

function extrairDiplomas(texto) {
  const patterns = [
    [/\b(?:Decreto[- ]Lei|DL)\s*n\.?\s*º?\s*([\d]{1,4})[/.\-](\d{2,4})\b/gi, 'Decreto-Lei'],
    [/(?<!Decreto[- ])\bLei\s*n\.?\s*º?\s*([\d]{1,4})[/.\-](\d{2,4})\b/gi, 'Lei'],
    [/\bPortaria\s*n\.?\s*º?\s*([\d]{1,4})[-/]?([\d]{2,4})?(?:\/\d)?\b/gi, 'Portaria'],
    [/\bNP\s*(?:EN|EN\s*ISO)?\s*([\d]{3,5})(?:[:\s]\d{4,5})?/gi, 'Norma'],
    [/\bISO\s*([\d]{4,5})(?::\d{4})?\b/gi, 'ISO'],
    [/\bC[óo]digo do Trabalho\b/gi, 'Código do Trabalho'],
    [/\bRegulamento \(UE\)\s*([\d]{4}[\/\d]+)\b/gi, 'Regulamento UE'],
  ];

  const encontrados = [];
  for (const [re, tipo] of patterns) {
    let m = re.exec(texto);
    while (m) {
      encontrados.push({ tipo, referencia: m[0].replace(/\s+/g, ' ').trim(), indice: m.index });
      m = re.exec(texto);
    }
  }
  // Remove duplicados por referencia, mantendo a primeira ocorrencia.
  const vistos = new Set();
  return encontrados
    .filter((e) => {
      const chave = e.referencia.toLowerCase();
      if (vistos.has(chave)) return false;
      vistos.add(chave);
      return true;
    })
    .sort((a, b) => a.indice - b.indice);
}

/* -------------------- obrigacoes e riscos -------------------- */

function frases(texto, re, limite = 40) {
  const saida = [];
  const partes = texto.split(/(?<=[.;:])\s+/);
  for (const parte of partes) {
    const limpa = parte.replace(/\s+/g, ' ').trim();
    if (limpa.length < 25 || limpa.length > 700) continue;
    if (re.test(limpa)) saida.push(limpa);
    if (saida.length >= limite) break;
  }
  return saida;
}

function extrairObrigacoes(texto) {
  return frases(
    texto,
    /\b(deve|devem|[ée] obrigad\w*|obrigat[oó]ri\w*|tem de|ter[aá] de|incorre|obriga\w*|cumprir|entrega\w*|apresenta\w*|submet\w*|executa\w*|garantir)/i,
  ).map((f) => ({ obrigacao: f, prazo: null, critico: /penaliza[çc]|coima|exclus[ãa]o|desqualifica/i.test(f) }));
}

function extrairRiscos(texto) {
  return frases(
    texto,
    /\b(penali[sz]\w*|coima|multa|indemniza\w*|rescis[aã]o|exclus[aã]o|responsabilidade|garantia|cl[aá]usula|reten[cç][aã]o|subcontrata\w*|cess[aã]o|incumprimento|desigualdade|reserva de direitos|regime jur[ií]?dico)\b/i,
  );
}

function extrairCriterios(texto) {
  return frases(
    texto,
    /\b(aceita[çc][ãa]o|aceite|avalia[çc][ãa]o|verifica[çc][ãa]o|conformidade|auditoria|fiscaliza[çc][ãa]o|relat[óo]rio de|inspec[çc][ãa]o|n[íi]vel de servi[çc]o|garantia de)\b/i,
  );
}

function extrairEntregaveis(texto) {
  return frases(
    texto,
    /\b(entrega|entreg[óó]vel|documenta[çc][ãa]o|relat[óo]rio|plano de seguran[çc]a|mapa|procedimento|s[íi]tese|caderno|plano de autoprote[çc][ãa]o|MAP|SCIE|formul[áa]rio|registo|declara[çc][ãa]o)\b/i,
  );
}

/**
 * As frases que falam dos temas que o utilizador mandou seguir.
 *
 * E o que faz os temas manuais uteis aqui: o leitor gratuito reconhece
 * prazos, valores e diplomas sozinho, mas nao sabe o que e importante para
 * cada um. Com os termos do utilizador, apanha tambem as clausulas sobre o
 * tema — mesmo que nao contenham "deve" nem "penalizacao".
 */
function extrairTemas(texto, temas) {
  const termos = (Array.isArray(temas) ? temas : [])
    .flatMap((t) => String(t || '').split(','))
    .map((t) => t.trim())
    .filter((t) => t.length >= 3);
  if (!termos.length) return [];

  const re = new RegExp(`\\b(${termos.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})\\b`, 'i');
  const saida = [];
  for (const frase of frases(texto, re, 60)) {
    const termo = termos.find((t) => new RegExp(`\\b${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(frase));
    saida.push({ frase, tema: termo });
    if (saida.length >= 25) break;
  }
  return saida;
}

/* -------------------- o resultado -------------------- */

/**
 * Analise gratuita de um documento. Nada sai da maquina.
 * Devolve a mesma forma que a analise com IA, para a interface ser igual.
 */
function analisarGratuito(texto, { nomeFicheiro, temas = [] } = {}) {
  const limpo = String(texto || '').trim();
  // 40 caracteres e o ponto a partir do qual ha texto para extrair. Abaixo
  // disso e um titulo solto, nao um documento.
  if (!limpo || limpo.length < 40) {
    return { ok: false, erro: 'Documento sem texto suficiente.' };
  }

  const prazos = extrairPrazos(limpo);
  const valores = extrairValores(limpo);
  const diplomas = extrairDiplomas(limpo);
  const obrigacoes = extrairObrigacoes(limpo);
  const riscos = extrairRiscos(limpo);
  const temasNoTexto = extrairTemas(limpo, temas);

  const hoje = new Date();
  const dataMin = extrairDatas(limpo).reduce((min, d) => (!min || d.data < min ? d.data : min), null);

  return {
    ok: true,
    analise: {
      gratuita: true,
      tipo_documento: adivinharTipo(limpo, diplomas),
      resumo: `Documento de ${limpo.split(/\s+/).length} palavras. `
        + `${prazos.length} prazo(s), ${valores.length} valor(es) e ${diplomas.length} diploma(s) `
        + 'identificados por leitura direta do texto.'
        + (temasNoTexto.length ? ` ${temasNoTexto.length} frase(s) sobre os temas que seguiste.` : ''),
      obrigacoes: obrigacoes.map((o) => ({ ...o })),
      prazos,
      criterios_aceitacao: extrairCriterios(limpo),
      documentos_em_falta: extrairEntregaveis(limpo).slice(0, 15),
      valores: valores.slice(0, 20).map((v) => ({
        descricao: v.contexto, valor: v.valor, unidade: 'EUR', nota: '',
      })),
      riscos_contratuais: riscos,
      exigencias_legais: diplomas.map((d) => `${d.tipo}: ${d.referencia}`),
      // A leitura direta nao interpreta. Dizemos isso em vez de fingir.
      pontos_a_esclarecer: [],
      afirmacoes_que_exigem_fonte: [],
      oportunidades: [],
      temas_no_texto: temasNoTexto,
      datas_encontradas: extrairDatas(limpo).length,
      data_mais_proxima: prazos.length
        ? prazos.reduce((a, b) => (a.dias_restantes < b.dias_restantes ? a : b)).data
        : null,
    },
  };
}

function adivinharTipo(texto, diplomas) {
  const temPortaria = diplomas.some((d) => d.tipo === 'Portaria');
  const temDecretoLei = diplomas.some((d) => d.tipo === 'Decreto-Lei');
  const temNorma = diplomas.some((d) => d.tipo === 'Norma' || d.tipo === 'ISO');
  if (/\bproposta|concorr[êe]ncia|adjudica[çc][ãa]o|lote\b/i.test(texto)) return 'caderno de encargos';
  if (/\bcl[áa]usula\s+\d+|contrato\b|rescis[ãa]o\b/i.test(texto) && !temPortaria) return 'contrato';
  if (temNorma && !temDecretoLei) return 'norma tecnica';
  if (temDecretoLei && !/proposta|concorr/i.test(texto)) return 'diploma legal';
  if (temPortaria) return 'regulamento';
  return 'especificacao';
}

module.exports = {
  analisarGratuito,
  extrairDatas,
  extrairPrazos,
  extrairValores,
  extrairDiplomas,
  extrairObrigacoes,
  extrairRiscos,
  extrairCriterios,
  extrairEntregaveis,
  extrairTemas,
  diasAte,
};
/**
 * A frase que contem o caractere no indice.
 * Segmentar por pontuacao e mais fiavel que tentar adivinhar com janelas:
 * uma data no fim de uma frase tem de descrever ESSA frase.
 */
function fraseQueContem(texto, indice) {
  let inicio = 0;
  for (let i = indice - 1; i >= 0; i -= 1) {
    const c = texto[i];
    if (c === '.' || c === ';' || c === '\n') {
      // Um ponto seguido de espaco fecha frase; "n.º 12" nao fecha.
      if (c === '.' && !/[\s]/.test(texto[i + 1] || '')) continue;
      inicio = i + 1;
      break;
    }
  }
  let fim = indice;
  for (let i = indice; i < texto.length; i += 1) {
    const c = texto[i];
    if ((c === '.' || c === ';') && /[\s]/.test(texto[i + 1] || '')) { fim = i + 1; break; }
  }
  return texto.slice(inicio, fim).replace(/\s+/g, ' ').trim();
}
