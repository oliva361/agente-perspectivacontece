'use strict';

/**
 * Topicos de legislacao que o radar vigia.
 *
 * Cada topico tem uma lista de TERMOS (a busca) e um padrao (usado quando nao
 * ha base de dados, por exemplo nos testes). Os termos sao explicitos de
 * proposito: extrai-los das regex dava resultados como "seguranca" partido em
 * silabas, e depois nao batia certo com o texto.
 *
 * O utilizador pode acrescentar topicos proprios — ver `db.topico_radar`.
 */

const TOPICOS_ORIGEM = [
  {
    chave: 'incendios',
    rotulo: 'Seguranca contra incendio',
    termos: [
      'seguranca contra incendio', 'combate a incendio', 'incendio', 'incendios',
      'scie', 'edificios', 'edificio', 'edificacao', 'reabilitacao', 'evacuacao',
      'medidas de autoproteccao', 'autoproteccao', 'arl', 'bombeir', 'servico de socorro',
    ],
    diplomas: ['DL 220/2008', 'DL 48/2019', 'Portaria 1532/2008'],
  },
  {
    chave: 'trabalho',
    rotulo: 'Seguranca e saude no trabalho',
    termos: [
      'seguranca no trabalho', 'seguranca e higiene', 'saude no trabalho',
      'saude ocupacional', 'higiene e seguranca', 'risco profissional',
      'riscos profissionais', 'acidente de trabalho', 'acidentes de trabalho',
      'doenca profissional', 'medicina no trabalho', 'dl 50/2005', 'dl 91/2009', 'dl 103/2003',
    ],
    diplomas: ['Lei 7/2007', 'DL 50/2005', 'DL 91/2009', 'DL 103/2003'],
  },
  {
    chave: 'riscos_fisicos',
    rotulo: 'Riscos fisicos e agentes',
    termos: [
      'ruido', 'vibracoes', 'exposicao profissional', 'agente cancerigeno',
      'agentes cancerigenos', 'agente biologico', 'agentes biologicos', 'radiacao',
      'ultrassom', 'poeiras', 'agentes quimicos', 'pesticidas', 'temperaturas extremas',
    ],
    diplomas: ['DL 286/91', 'DL 626/2004', 'DL 553/2000'],
  },
  {
    chave: 'ergonomia',
    rotulo: 'Ergonomia e organizacao do trabalho',
    termos: [
      'ergonomia', 'ergonomico', 'organizacao do trabalho', 'horas extra',
      'horas extraordinarias', 'tempo de trabalho', 'trabalho temporario',
      'trabalho por turnos', 'descanso semanal', 'feriado', 'contrato de trabalho',
      'remuneracao', 'telecommuting',
    ],
    diplomas: ['Codigo do Trabalho'],
  },
  {
    chave: 'psicossocial',
    rotulo: 'Risco psicossocial, assedio e denuncia',
    termos: [
      'assedio', 'assedio no trabalho', 'risco psicossocial', 'riscos psicossociais',
      'canal de denuncia', 'denuncia', 'whistleblowing', 'regulamento interno',
      'dl 11/2023', 'bem-estar psicossocial', 'consentimento informado',
    ],
    diplomas: ['DL 11/2023'],
  },
  {
    chave: 'formacao',
    rotulo: 'Formacao e qualificacao',
    termos: [
      'formacao profissional', 'formacao', 'capacitacao', 'habilitacoes',
      'qualificacao', 'aprendizagem', 'trabalhabilita', 'cartao profissional',
      'acreditacao', 'certificacao profissional',
    ],
    diplomas: [],
  },
  {
    chave: 'equipamento',
    rotulo: 'Equipamento de trabalho e EPI',
    termos: [
      'equipamento de trabalho', 'equipamento de proteccao individual',
      'equipamentos de proteccao individual', 'epi', 'inspeccao de maquinas',
      'dl 39/94', 'seguranca de maquinas', 'manutencao', 'ferramentas',
    ],
    diplomas: ['DL 39/94', 'DL 6/2011'],
  },
  {
    chave: 'especial',
    rotulo: 'Situacoes especiais',
    termos: [
      'trabalho em altura', 'espacos confinados', 'trabalho isolado',
      'eletricidade', 'trabalhos eletricos', 'estaleiro', 'obra', 'obras',
      'construcao', 'saturacao', 'andaime', 'andaimes', 'grua', 'gruas',
    ],
    diplomas: ['DL 217/2004', 'DL 155/2006', 'DL 11/2008'],
  },
  {
    chave: 'inspecao_act',
    rotulo: 'Inspecao do trabalho e autoridade',
    termos: [
      'inspecao do trabalho', 'autoridade para as condicoes do trabalho',
      'contraordenacao', 'contraordenacoes', 'inspecao', 'atividade de inspecao',
      'fiscalizacao do trabalho',
    ],
    diplomas: [],
  },
];

/** Padroes equivalentes aos termos, para quando a base ainda nao foi usada. */
const PADROES = {
  incendios: /combate a inc[êe]n|seguran[çc]a contra inc[êe]n|scie|autoprote|evacua|arl|bombeir|servi[çc]o de socorro/i,
  trabalho: /seguran[çc]a (?:e |no |da )?trabalho|seguran[çc]a e higiene|sa[úu]de (?:e |no )?trabalho|sa[úu]de ocupacional|higiene (?:e|,) ?seguran[çc]a|risco profissional|acidente de trabalho|doen[çc]a profissional|medicina no trabalho|dl 50\/2005|dl 91\/2009|dl 103\/2003/i,
  riscos_fisicos: /ru[íi]do|vibra[çc][õo]e?s?|exposi[çc][ãa]o profissional|agente[s]? cancer[ií]gen|agente[s]? biol[óo]gic|radi[çc][ãa]o|ultrassom|poeiras|qu[ií]micos?|pesticidas|temperaturas extremas/i,
  ergonomia: /ergonom|organiza[çc][ãa]o do trabalho|horas extraordin[áa]ri|tempo de trabalho|trabalho tempor[áa]rio|trabalho por turnos|descanso|feriado|contrato de trabalho|remunera[çc][ãa]o|telecommuting/i,
  psicossocial: /assed[íi]o|risco[s]? psicossocial|canal de den[úu]ncia|whistleblowing|regulamento interno|dl 11\/2023|bem-estar psicossocial|consentimento informado/i,
  formacao: /forma[çc][ãa]o|capacita[çc][ãa]o|habilita[çc][ão]es|qualifica[çc][ãa]o|aprendizagem|trabalhabilita|cart[ãa]o profissional|acredita[çc][ãa]o/i,
  equipamento: /equipamento[s]? de trabalho|equipamento[s]? de prote[çc][ãa]o individual|\bepi\b|inspec[çc][ãa]o de m[áa]quinas|dl 39\/94|seguran[çc]a de m[áa]quinas|manuten[çc][ãa]o|ferramentas/i,
  especial: /trabalho em altura|espa[çc]os confinados|trabalho isolado|eletricidade|trabalhos el[ée]ctricos|estaleiro|\bobras?\b|constru[çc][ãa]o|s[ãa]tura|andaime?s?|gruas?/i,
  inspecao_act: /inspec[çc][ãa]o do trabalho|autoridade para as condi[çc][õo]es do trabalho|contraordena[çc][õo]e?s?|inspec[çc][ãa]o|atividade de inspec[çc][ãa]o|fiscaliza[çc][ãa]o do trabalho/i,
};

/**
 * Onde se confirma o texto em vigor de um diploma.
 *
 * O Diario da Republica nao tem API nem enderecos por diploma: o endereco de
 * um diploma so existe dentro da base de dados deles, e nao se pode inventar.
 * Por isso a lista que a aplicacao mostra sao REFERENCIAS, e nao resumo do
 * diploma. Quem escreve "o que este diploma muda" e quem tem de ir confirmar.
 */
const PESQUISA_DRE = 'https://diariodarepublica.pt/dr/legislacao-consolidada';

/** Em que abas um tema pode ser usado. O radar e sempre um. */
const ABAS = ['radar', 'empresas', 'espiao', 'leitor', 'lab'];

/**
 * Os diplomas que a aplicacao ja conhecia de cada tema (`diplomas` acima),
 * em ordem de referencia, sem designacao inventada.
 *
 * `nomeDoTopico` aceita o rotulo que o utilizador ve ("Seguranca contra
 * incendio") ou a chave interna ("incendios"), porque o radar guarda os dois.
 */
function diplomasBaseDoTopico(nomeDoTopico) {
  const alvo = normalizar(nomeDoTopico);
  const topico = TOPICOS_ORIGEM.find((t) => normalizar(t.rotulo) === alvo || t.chave === String(nomeDoTopico));
  if (!topico) return [];
  return (topico.diplomas || []).map((referencia) => ({
    referencia,
    rotulo: topico.rotulo,
    origem: 'base',
    url: null,
    designacao: null,
  }));
}

/** Tira acentos e baixa a caixa, dos dois lados, para a comparacao bater certo. */
function normalizar(texto) {
  return String(texto || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function termosDeTopico(topico) {
  // A base guarda os termos separados por virgula; a lista que vem do radar
  // ja vem partida. Aceitar as duas coisas evita que um caminho devolva zero
  // termos sem ninguem perceber porquê.
  const bruto = Array.isArray(topico.termos)
    ? topico.termos
    : String(topico.termos || '').split(',');
  if (bruto.length && bruto.some((t) => String(t).trim())) {
    return bruto
      .flatMap((t) => String(t).split(','))
      .map((t) => normalizar(t).trim())
      .filter((t) => t.length >= 3);
  }
  return [];
}

/**
 * Devolve os topicos que um texto toca.
 * `lista` vem da base (o que o utilizador configurou). Sem lista, usa os
 * topicos de origem.
 */
function topicosDe(texto, lista = null) {
  const t = normalizar(texto);
  const topicos = lista && lista.length
    ? lista
    : TOPICOS_ORIGEM.map((x) => ({ nome: x.rotulo, termos: x.termos, chave: x.chave }));

  const encontrados = [];
  for (const topico of topicos) {
    if (topico.ativo === 0) continue;
    const termos = termosDeTopico(topico);
    for (const termo of termos) {
      // Termos de uma palavra precisam de limites: "obra" nao casa com "obrador".
      const escaped = termo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const re = termo.includes(' ') ? null : new RegExp(`\\b${escaped}\\b`);
      const bate = re ? re.test(t) : t.includes(termo);
      if (bate) {
        encontrados.push({ chave: topico.nome || topico.chave, rotulo: topico.nome || topico.chave, termo });
        break;
      }
    }
  }
  return encontrados;
}

/** Definicoes de origem no formato que a base de dados espera. */
function topicosPadraoParaBase() {
  return TOPICOS_ORIGEM.map((t) => ({ rotulo: t.rotulo, termos: t.termos, abas: 'radar' }));
}

/**
 * Todos os termos de todos os temas que interessam a uma aba.
 * Cada aba usa os termos a seu modo — o radar para classificar legislacao, as
 * empresas para filtrar nomes, o leitor para procurar no texto.
 */
function termosDaAba(topicos, aba) {
  const alvo = String(aba || '').toLowerCase();
  const usa = topicos || [];
  return usa
    .filter((t) => {
      if (t.ativo === 0) return false;
      const abas = String(t.abasLista || t.abas || 'radar').split(',').map((a) => a.trim());
      return abas.includes(alvo);
    })
    .flatMap((t) => termosDeTopico(t));
}

/** Quantos topicos activos: usado nos registos e no log do radar. */
function contarActivos(lista = null) {
  if (lista) return lista.filter((t) => t.ativo !== 0).length;
  return TOPICOS_ORIGEM.length;
}

const TEMPOS_DE_APLICACAO = [
  { chave: 'imediata', rotulo: 'Entrada em vigor imediata' },
  { chave: 'curto', rotulo: 'Prazo curto (ate 90 dias)' },
  { chave: 'medio', rotulo: 'Prazo medio (3 a 12 meses)' },
  { chave: 'futura', rotulo: 'Entrada futura ou faseada' },
  { chave: 'indefinido', rotulo: 'Sem data indicada no diploma' },
];

module.exports = {
  TOPICOS: TOPICOS_ORIGEM,
  PADROES,
  topicosDe,
  topicosPadraoParaBase,
  normalizar,
  contarActivos,
  diplomasBaseDoTopico,
  termosDaAba,
  TEMPOS_DE_APLICACAO,
  ABAS,
  PESQUISA_DRE,
};