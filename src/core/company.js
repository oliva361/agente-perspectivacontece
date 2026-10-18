'use strict';

/**
 * Perfil da Perspectivacontece.
 *
 * Tudo o que o agente considera "oportunidade" deriva daqui: os pesos dos
 * termos, o que eexplicitamente excluido e o contexto que e enviado ao modelo
 * de IA. Ao rever este ficheiro, reves a forma como o agente julga.
 */
const companyProfile = {
  name: 'Perspectivacontece',
  tagline: 'Consultoria e Formacao de Seguranca no Trabalho',
  location: 'Vila Franca de Xira, Lisboa',
  // Isto vai para todos os prompts. Se disser so 'Lisboa', o agente julga
  // oportunidades como se fossem para uma empresa local.
  ambito: 'Opera em todo o territorio nacional: Portugal continental, Açores e Madeira.',
  notaAlcance: 'A distancia nao e um obstaculo. Um municipio em Faro ou uma obra nos Açores '
    + 'é uma oportunidade valida, desde que a empresa tenha capacidade de se deslocar '
    + 'ou de fazer acompanhamento remoto. Nao penalizes oportunidades por serem longe.',
  email: 'geral@perspectivacontece.pt',
  phone: '939 600 278 / 965 746 509',

  servicos: [
    'Consultoria SST e elaboracao/revisao do Mapa de Atividades Preventivas (MAP)',
    'Avaliacao de riscos profissionais',
    'Medidas de Autoproteccao (MAP) - implementacao e verificacao',
    'Plano de prevencao, plano de emergencia e Means of Escape',
    'Inspecoes de maquinas e ferramentas (DL 50/2005, Decreto-Lei 39/94)',
    'Disposicoes administrativas para obras publicas e privadas',
    'Regulamento Interno de Prevencao e Combate ao Assedio',
    'Avaliacao e prevencao de riscos psicossociais',
    'Canal de denuncia (whistleblowing) - Decreto-Lei 111/2023',
    'Primeiros Socorros e combate a incendio',
    'Formacao: Suporte Basico de Vida (SBV), SCIE, Medidas de Autoproteccao',
    'Simulacros e exercicios de evacuacao',
  ],

  mercadosAlvo: [
    'Hotelaria e turismo',
    'Construcao e obras publicas e privadas',
    'Industria e transformacao',
    'Servicos e comercio',
    'SME em geral',
    'Entidades publicas e unidades de saude',
  ],

  /**
   * Terminos com peso. A pontuacao pre-filtro e a soma dos pesos dos termos
   * que aparecem no titulo e na ementa do anuncio.
   */
  termos: {
    // Nucleo — sem estes nada faz sentido
    'seguranca no trabalho': 40,
    'seguranca e higiene': 40,
    'saude ocupacional': 35,
    'higiene e seguranca': 40,
    'seguranca': 14,
    'sst': 30,
    'prevencao': 12,
    'risco': 10,
    'riscos': 10,
    'occupational': 18,

    // Servicos de consultoria
    'consultoria': 18,
    'auditoria': 16,
    'inspecao': 18,
    'inspeccao': 18,
    'verificacao': 12,
    'certificacao': 14,
    'avaliacao': 14,
    'diagnostico': 12,
    'assistencia tecnica': 12,
    'gestao de risco': 20,
    'gestao de riscos': 20,
    'compliance': 18,
    'conformidade': 16,

    // Formacao
    'formacao': 24,
    'formacao profissional': 28,
    'capacitacao': 22,
    'treino': 18,
    'aprendizagem': 14,
    'habilitacoes': 16,
    'cartao profissional': 14,
    'qualificacao': 12,

    // Areas especificas de SST
    'medidas de autoproteccao': 34,
    'medidas de autoprotecao': 34,
    'primeiros socorros': 32,
    'suporte basico de vida': 32,
    'sbv': 26,
    'combate a incendio': 28,
    'incendio': 12,
    'evacuacao': 22,
    'simulacro': 22,
    'exercicio de evacuacao': 22,
    'seguranca contra incendio': 30,
    'scie': 26,
    'assedio': 22,
    'psicossocial': 22,
    'riscos psicossociais': 24,
    'canal de denuncia': 26,
    'whistleblowing': 22,
    'plano de emergencia': 24,
    'plano de prevencao': 26,
    'mapa de atividades preventivas': 30,
    'map': 8,
    'seguranca maquina': 22,
    'seguranca de maquinas': 22,
    'equipamento de trabalho': 20,
    'dl 50/2005': 26,
    'dl 50': 18,
    'trabalho em altura': 22,
    'espacos confinados': 22,
    'ruido': 12,
    'vibracoes': 14,
    'exposicao profissional': 14,
    'medicina no trabalho': 26,
    'saude no trabalho': 30,

    // Fiscalizacao de obra — este sim e um servico de SST, nao um setor
    'fiscalizacao de obra': 16,

    // Termos de comprador e setor nao ficam aqui: vivem em `contexto`.
  },

/**
   * Termos de COMPRADOR/SETOR. Somam pontos, mas NUNCA qualificados sozinhos.
   *
   * Porque: um hospital que compra gaze cirurgica contem "saude" e "unidade local
   * de saude". Sem esta distincao, esses falsos positivos comiam o tempo do
   * utilizador e faziam o agente parecer burro. Para o item passar, e obrigatorio
   * ter pelo menos um termo do nucleo (ver `nucleo`).
   */
  contexto: {
    hotel: 18, hoteis: 18, hotelaria: 20, 'turismo de portugal': 16,
    turismo: 12, restauracao: 10,
    municipio: 14, municipios: 14, 'camara municipal': 14, 'junta de freguesia': 14,
    escola: 14, escolas: 14, ensino: 10, educacao: 10,
    saude: 14, hospital: 16, 'unidade local de saude': 18, 'unidades de saude': 18,
    ips: 12, 'empresa publica': 12, 'administracao publica': 14,
    obra: 12, obras: 12, empreitada: 14, empreitadas: 14,
    construcao: 12, estaleiro: 16,
    'industria': 12, 'fabrica': 12, armazem: 10,
  },

  /**
   * Termios que, isolados, indicam ruido. So penalizam quando nao ha
   * nenhum termo do nucleo no texto.
   */
  negativos: [
    'servicos de limpeza',
    'limpeza e higiene',
    'higiene urbana',
    'seguranca alimentar',
    'seguro de saude',
    'seguro multiriscos',
    'medicamentos',
    'farmaceuticos',
    'transporte de residuos',
    'residuos solidos',
    'saneamento',
    'rede de aguas',
    'canalizacao',
    'fornecimento de combustiveis',
    'combustiveis',
    'carros para lixo',
    'aquecimento central',
    'climatizacao',
    'tintas e vernizes',
    'equipamento de informatica',
    'hardware',
    'software',
    'licencamento de software',
    'telecomunicacoes',
    'rede de dados',
    'manutencao de elevadores',
    'alarme e vigilancia',
    'vigilancia de seguranca',
    'seguranca privada',
  ],

  /**
   * Sinonimos e erros ortograficos corrigidos automaticamente pelo perfil.
   * Usado para limpar texto antes da pesquisa.
   */
  normalizacoes: [
    [/autoprote[çc][ãa]o/gi, 'medidas de autoproteccao'],
    [/seguran[çc]a\s*(?:e|&)\s*higiene/gi, 'seguranca e higiene'],
    [/higiene\s*(?:e|&)\s*seguran[çc]a/gi, 'seguranca e higiene'],
    [/sa[úu]de (?:e|,) ?ocupacional/gi, 'saude ocupacional'],
    [/\bS\.?S\.?T\.?\b/g, 'sst'],
    [/\bSST\b/g, 'sst'],
    [/\bMAP\b/g, 'mapa de atividades preventivas'],
    [/\bSBV\b/g, 'suporte basico de vida'],
    [/\bSCIE\b/g, 'scie'],
    [/\bACT\b/g, 'act'],
    [/\bDL\s*50\/2005\b/g, 'dl 50/2005'],
    [/n\.?[ºo]/g, ' '],
    [/\s+/g, ' '],
  ],
};

module.exports = companyProfile;