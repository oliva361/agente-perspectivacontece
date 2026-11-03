'use strict';

const fs = require('node:fs');
const path = require('node:path');
const http = require('../core/http');
const config = require('../core/config');
const gazeteiro = require('../core/gazeteiro');

/**
 * Pesquisa de empresas para captacao, sobre dados abertos do OpenStreetMap.
 *
 * Duas vias:
 *   - Overpass  : por sector e zona (consulta as etiquetas reais do OSM)
 *   - Nominatim : pelo nome de uma empresa concreta
 *
 * O OpenStreetMap e doacao sob ODbL: os dados podem ser usados livremente,
 * desde que se cite a fonte. Por isso cada contacto guarda a ligacao para o
 * elemento original — e assim o contacto e sempre verificavel.
 */

/*
 * Instancias do Overpass. A principal fica sobrecarregada com facilidade e
 * devolve 504 sem qualquer explicacao — sem replicas, metade das zonas
 * falhava. A segunda costuma estar mais livre.
 */
const INSTANCIAS_OVERPASS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  // overpass.osm.ch foi Tirado de proposito: e um extract so da Suiça. Nao
  // esta em baixo e nao se queixa — responde "0 empresas" a uma pergunta sobre
  // Portugal, e o utilizador via um concelho sem concorrentes que existe.
  // Melhor uma pesquisa que falhe a dizer que falhou do que uma que minta.
];

/**
 * Quanto tempo se espera por uma replica.
 *
 * O Overpass corta a consulta aos 65 segundos de qualquer maneira; esperar
 * 90 nao dava mais resultados, dava so mais demora. Aos 35, uma replica
 * congestionada passa-se a seguinte e o utilizador nao fica a olhar.
 */
const TIMEOUT_REPLICA_MS = 20000;

/**
 * Tempo total de uma pesquisa por zona.
 *
 * Numa zona dividida em 30 celulas, cada pedido pode levar 30 segundos se o
 * OpenStreetMap estiver saturado: sao 15 minutos de espera. Passado este
 * orcamento, a pesquisa devolve o que ja encontrou e diz que esta
 * incompleta. E melhor receber 60 empresas de uma saida parcial do que
 * esperar meia hora por 200.
 */
const ORCAMENTO_MS = 120000;

/**
 * As zonas fixas sao caixas rectangulares enormes — a zona "Centro" tem
 * 1,2 x 1,5 graus. Uma consulta com essa dimensao rebenta o limite de tempo
 * do Overpass de forma quase garantida, e era o que fazia a pesquisa falhar
 * com "indisponivel em todas as replicas".
 *
 * A solucao e a mesma que se usa para tudo o resto: aanvragen kleine stukken
 * en ze een voor een afvragen. Cada celula cabe folgadamente no tempo do
 * servidor, e os resultados juntam-se.
 */
const CELULA_GRAUS = 0.45;
const MAX_CELULAS = 24;

/**
 * Divide uma caixa em celulas quadradas.
 *
 * Devolve a caixa intacta quando ja e pequena. Quando nao cabe no numero de
 * pedidos aceitavel, NAO devolve uma fatia qualquer em silencio: devolve
 * `excesso` com o numero de celulas que seriam precisas, para o chamador
 * poder dizer ao utilizador que a zona e grande demais — e sugerir o
 * pesquisa por concelho, que e rapida e precisa.
 */
function celulas(caixa, { lado = CELULA_GRAUS, maximo = MAX_CELULAS } = {}) {
  const partes = caixaComoArray(caixa);
  if (!partes) return [];
  const [oeste, sul, leste, norte] = partes;

  const altura = norte - sul;
  const largura = leste - oeste;
  const nLat = Math.max(1, Math.ceil(altura / lado));
  const nLon = Math.max(1, Math.ceil(largura / lado));
  const total = nLat * nLon;

  if (total === 1) return [partes];
  if (total > maximo) return { excesso: total, lado, altura, largura };

  const resultado = [];
  const passoLat = altura / nLat;
  const passoLon = largura / nLon;
  for (let i = 0; i < nLat; i += 1) {
    for (let j = 0; j < nLon; j += 1) {
      resultado.push([
        oeste + j * passoLon,
        sul + i * passoLat,
        oeste + (j + 1) * passoLon,
        sul + (i + 1) * passoLat,
      ]);
    }
  }
  return resultado;
}

const NOMINATIM = 'https://nominatim.openstreetmap.org/search';
const CITE = 'OpenStreetMap (ODbL)';

/**
 * Distancia de um ponto ao centro do concelho, em quilometros.
 * Rede de seguranca: uma empresa a 400 km do centro de um concelho nao e
 * desse concelho, e significa que a geocodificacao do gazeteiro correu mal.
 */
function distanciaKm(lat1, lon1, lat2, lon2) {
  if (![lat1, lon1, lat2, lon2].every(Number.isFinite)) return null;
  const R = 6371;
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLon = (lon2 - lon1) * rad;
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

/** Alem desta distancia do centro, o resultado e de outro sitio. */
const DISTANCIA_MAXIMA_KM = 150;

/**
 * A caixa so serve de rede de seguranca; a consulta e feita pela area. Por
 * isso pode ser apertada sem perder nada de preciso.
 *
 * Alguns Concelhos do OpenStreetMap tem a relação desenhada com o mar
 * territorial junto — o do Funchal desce 300 km para sul. Sem limite, essa
 * caixa aceite tudo o que estivesse ali dentro.
 */
const CAIXA_MAXIMA_GRAUS = 0.6;

/** Corta a caixa ao que e plausivel em torno do centro do municipio. */
function caixaUtil(caixa, centro) {
  const partes = caixaComoArray(caixa);
  if (!partes) return null;
  const [oeste, sul, leste, norte] = partes;
  if (!centro) return partes;
  return [
    Math.max(oeste, centro.lon - CAIXA_MAXIMA_GRAUS),
    Math.max(sul, centro.lat - CAIXA_MAXIMA_GRAUS),
    Math.min(leste, centro.lon + CAIXA_MAXIMA_GRAUS),
    Math.min(norte, centro.lat + CAIXA_MAXIMA_GRAUS),
  ];
}

/** Limites da politica de uso do Overpass: <= 1 pesquisa por segundo. */
let ultimaConsulta = 0;
async function esperarEducadamente() {
  const agora = Date.now();
  const falta = 1000 - (agora - ultimaConsulta);
  if (falta > 0) await new Promise((r) => setTimeout(r, falta));
  ultimaConsulta = Date.now();
}

/**
 * Sectores escolhidos para a Perspectivacontece, com as etiquetas OSM que
 * melhor os descrevem. O criterio nao e cobertura — e quem tem mais
 * probabilidade de precisar de seguranca no trabalho.
 */
const SECTORES = {
  /* Pesquisa de fundo. Sem filtro de setor: tudo o que o OpenStreetMap
     identifica como atividade económica ou serviço na zona.

     A lista de etiquetas é larga de propósito. O OpenStreetMap tem poucas
     empresas portuguesas marcadas, e a maior parte do que existe está em
     `craft`, `shop`, `healthcare` ou `landuse` — não em `office`. Quem
     procura clientes não quer uma lista curta e certa; quer a lista toda.

     `["name"]` sem mais nada NÃO entra: apanha cada casa com nome e enche a
     pesquisa de coisas que não são empresas. */
  geral: {
    chave: 'geral',
    rotulo: 'Geral (todos os setores)',
    consulta: [
      'nwr["office"]["name"]',
      'nwr["craft"]["name"]',
      'nwr["shop"]["name"]',
      'nwr["healthcare"]["name"]',
      'nwr["amenity"~"^(clinic|dentist|doctor|pharmacy|veterinary|hospital|school|kindergarten|university|marketplace|fuel|car_wash|charging_station|police|fire_station|townhall)$"]["name"]',
      'nwr["landuse"~"^(industrial|retail|commercial)$"]["name"]',
      'nwr["building"~"^(commercial|retail|industrial)$"]["name"]',
      'nwr["man_made"="works"]["name"]',
      'nwr["industrial"]["name"]',
    ],
  },
  hotelaria: {
    chave: 'hotelaria',
    rotulo: 'Hotelaria e turismos',
    consulta: [
      'nwr["tourism"~"^(hotel|hostel|guest_house|motel|apartment|chalet|alpine_hut)$"]["name"]',
      'nwr["building"="hotel"]["name"]',
      'nwr["amenity"="hostel"]["name"]',
    ],
  },
  construcao: {
    chave: 'construcao',
    rotulo: 'Construcao e obras',
    consulta: [
      'nwr["office"="company"]["name"~"Constru|Obras|Empreit|Engenh|Obras|Pintura|Construç|Imobili"]',
      'nwr["craft"]["name"]',
      'nwr["building"="construction"]["name"]',
      'nwr["landuse"="construction"]["name"]',
      'nwr["shop"~"^(building_materials|doityourself|tile|paint)$"]["name"]',
      'nwr["office"="estate_agent"]["name"]',
    ],
  },
  industria: {
    chave: 'industria',
    rotulo: 'Industria e armazenagem',
    consulta: [
      'nwr["landuse"~"^(industrial|quarry|warehouse)$"]["name"]',
      'nwr["man_made"="works"]["name"]',
      'nwr["industrial"]["name"]',
      'nwr["craft"]["name"]',
      'nwr["building"~"^(industrial|warehouse)$"]["name"]',
      'nwr["shop"="trade"]["name"]',
    ],
  },
  comercio: {
    chave: 'comercio',
    rotulo: 'Comercio e servicos',
    consulta: [
      'nwr["shop"]["name"]',
      'nwr["office"]["name"]',
      'nwr["healthcare"]["name"]',
      'nwr["amenity"~"^(bank|pharmacy|marketplace)$"]["name"]',
      'nwr["building"~"^(commercial|retail)$"]["name"]',
    ],
  },
  restauracao: {
    chave: 'restauracao',
    rotulo: 'Restauracao e alimentacao',
    consulta: [
      'nwr["amenity"~"^(restaurant|cafe|fast_food|bar|pub|ice_cream|deli|food_court)$"]["name"]',
      'nwr["shop"~"^(bakery|confectionery|greengrocer|butcher|cheese|deli|wine)$"]["name"]',
      'nwr["amenity"="marketplace"]["name"]',
    ],
  },
  /* Sector novo: quem tem epis, formaçao, ergonomia e planos de emergencia a
     serio. O perfil da empresa lista "unidades de saude" como mercado. */
  saude: {
    chave: 'saude',
    rotulo: 'Saude e servicosclinicos',
    consulta: [
      'nwr["amenity"~"^(clinic|hospital|dentist|doctor|pharmacy|nursing_home)$"]["name"]',
      'nwr["healthcare"~"^(hospital|clinic|dentist|doctor|pharmacy|laboratory|nursing_home|physiotherapist|psychotherapist)$"]["name"]',
      'nwr["building"="hospital"]["name"]',
      'nwr["office"="company"]["name"~"Clinic|Hospital|Laborat|Saude|Centro|Médic|Medica"]',
    ],
  },
};

/**
 * Zonas de pesquisa, em [oeste, sul, leste, norte].
 *
 * A ordem e a que o utilizador ve primeiro, por isso comeca no pais inteiro
 * e sobe para o detalhe. Vila Franca de Xira e a sede, nao o ambito: ficar
 * primeiro sugeriria que a empresa so trabalhava na AML.
 *
 * Cada caixa e deliberadamente pequena. Uma consulta a Portugal inteiro rebenta
 * sempre o limite de tempo do Overpass (ja foi medido), por isso o levantamento
 * nacional faz-se percorrendo os 308 concelhos — aqui so ha caixas que cabem
 * num unico pedido.
 */
const ZONAS = {
  /* --- Continente: primeiro as grandes areas --- */
  'Grande Lisboa': [-9.55, 38.60, -8.95, 38.98],
  'Grande Porto': [-8.80, 41.00, -8.40, 41.35],
  'Centro': [-9.10, 39.60, -7.90, 41.10],
  Minho: [-8.90, 41.35, -8.10, 42.00],
  'Tras-os-Montes': [-7.00, 40.90, -6.00, 41.90],
  Douro: [-8.00, 40.80, -7.20, 41.30],
  'Beira Interior': [-7.60, 39.90, -6.70, 40.80],
  'Beira Litoral': [-9.00, 39.60, -8.00, 40.50],
  Alentejo: [-8.90, 37.80, -7.20, 39.20],
  Algarve: [-8.95, 36.90, -7.20, 37.60],

  /* --- Capitais de distrito --- */
  Lisboa: [-9.30, 38.68, -9.05, 38.80],
  Porto: [-8.75, 41.05, -8.45, 41.30],
  Coimbra: [-8.55, 40.15, -8.15, 40.45],
  Aveiro: [-8.75, 40.55, -8.45, 40.80],
  Braga: [-8.55, 41.40, -8.20, 41.70],
  Guimaraes: [-8.45, 41.35, -8.25, 41.52],
  'Viana do Castelo': [-8.85, 41.60, -8.60, 41.95],
  'Vila Real': [-7.60, 41.20, -7.25, 41.60],
  Braganca: [-6.80, 41.50, -6.50, 41.95],
  'Castelo Branco': [-7.60, 39.70, -7.20, 40.20],
  Guarda: [-7.60, 40.30, -7.10, 41.00],
  Viseu: [-8.30, 40.50, -7.80, 41.00],
  Leiria: [-9.00, 39.40, -8.50, 40.00],
  Santarem: [-9.10, 38.90, -8.40, 40.00],
  Portalegre: [-7.90, 38.90, -7.20, 39.60],
  Evora: [-8.20, 38.20, -7.60, 38.70],
  Beja: [-8.30, 37.70, -7.80, 38.20],
  Faro: [-8.05, 36.95, -7.75, 37.20],
  Setubal: [-8.95, 38.45, -8.45, 38.60],

  /* --- Sede e arredores --- */
  'Vila Franca de Xira': [-9.05, 38.85, -8.95, 38.98],

  /* --- Regioes autonomas --- */
  Madeira: [-17.30, 32.60, -16.70, 33.20],
  'Madeira - Funchal': [-17.25, 32.62, -16.85, 32.75],
  Acores: [-28.50, 36.90, -25.00, 39.90],
  'Acores - Sao Miguel': [-26.00, 37.65, -25.35, 38.05],
  'Acores - Terceira': [-27.50, 38.60, -26.90, 38.85],
  'Acores - Pico': [-28.60, 38.35, -28.35, 38.60],
};

function etiqueta(tags, ...chaves) {
  for (const chave of chaves) {
    const valor = tags[chave];
    if (valor && typeof valor === 'string' && valor.trim()) return valor.trim();
  }
  return null;
}

/** Tags OSM sao uma ameba: o mesmo dado vive em varias chaves. */
function telefoneDe(tags) {
  const valor = etiqueta(tags, 'phone', 'contact:phone', 'contact:mobile', 'phone:mobile');
  if (!valor) return null;
  return valor.replace(/^tel:/i, '').trim() || null;
}

function emailDe(tags) {
  const valor = etiqueta(tags, 'email', 'contact:email');
  return valor ? valor.replace(/^mailto:/i, '').trim() : null;
}

function siteDe(tags) {
  const valor = etiqueta(tags, 'website', 'contact:website', 'url', 'contact:facebook');
  if (!valor) return null;
  return /^https?:\/\//i.test(valor) ? valor : `https://${valor}`;
}

/**
 * Morada a partir das etiquetas addr:*.
 *
 * Devolve null quando nao ha morada publicada. Antes devolvia coordenadas,
 * que parece uma morada mas nao e: "41.13519, -8.54716" nao serve para
 * enviar correspondencia. As coordenadas ficam na mesma em lat/lon, que e
 * onde servem — no link para o mapa.
 */
function moradaDe(tags) {
  const rua = etiqueta(tags, 'addr:street', 'contact:street');
  const numero = etiqueta(tags, 'addr:housenumber');
  const cp = etiqueta(tags, 'addr:postcode');
  const cidade = etiqueta(tags, 'addr:city', 'addr:town', 'addr:village', 'addr:suburb');

  if (!rua && !cidade) return null;

  const partes = [];
  if (rua) partes.push(numero ? `${rua}, ${numero}` : rua);
  if (cp) partes.push(cp);
  if (cidade) partes.push(cidade);
  return partes.join(', ') || null;
}

function urlDaOSM(tipo, id) {
  return `https://www.openstreetmap.org/${tipo}/${id}`;
}

/**
 * O que a empresa e, segundo as etiquetas do ponto.
 * Numa pesquisa "geral" sem isto, todas as linhas dizem "Geral" — o que nao
 * serve para nada. Aqui traduz-se a etiqueta real: office=company -> empresa,
 * amenity=restaurant -> restaurante, e por ai fora.
 */
const TRADUCAO = {
  office: {
    company: 'Empresa', government: 'Entidade pública', lawyer: 'Advocacia',
    accountant: 'Contabilidade', it: 'Tecnologia', estate_agent: 'Imobiliário',
    insurance: 'Seguros', tax_advisor: 'Consultoria fiscal', architect: 'Arquitetura',
    engineer: 'Engenharia', notary: 'Notariado',
  },
  amenity: {
    restaurant: 'Restaurante', cafe: 'Cafetaria', bar: 'Bar', pub: 'Taberna',
    fast_food: 'Fast food', bank: 'Banco', pharmacy: 'Farmácia', clinic: 'Clínica',
    dentist: 'Clínica dentária', veterinary: 'Veterinário', school: 'Escola',
    kindergarten: 'Creche', university: 'Ensino superior', hotel: 'Hotel',
    hostel: 'Hostel', guest_house: 'Alojamento', police: 'Polícia',
    fire_station: 'Bombeiros', townhall: 'Câmara municipal', place_of_worship: 'Culto',
    fuel: 'Posto de combustível', car_wash: 'Lavagem auto', charging_station: 'Carregamento',
  },
  shop: {
    car: 'Stand de automóveis', car_repair: 'Oficina auto', bakery: 'Padaria',
    butcher: 'Talho', greengrocer: 'Frutaria', supermarket: 'Supermercado',
    convenience: 'Loja de bairro', clothes: 'Roupa', hairdresser: 'Cabeleireiro',
    beauty: 'Beleza', furniture: 'Mobiliário', hardware: 'Material de construção',
    building_materials: 'Material de construção', doityourself: 'Bricolage',
    trade: 'Comércio', mall: 'Centro comercial', department_store: 'Grande superfície',
    optician: 'Óptica', electronics: 'Eletrónica', books: 'Livraria',
    florist: 'Florista', laundry: 'Lavandaria', alcohol: 'Vinhos',
  },
  craft: {
    plumber: 'Canalizador', electrician: 'Eletricista', carpenter: 'Carpintaria',
    painter: 'Pintura', roofer: 'Coberturas', gardener: 'Jardinagem',
    blacksmith: 'Ferraria', mason: 'Alvenaria', cleaner: 'Limpeza',
  },
  tourism: { hotel: 'Hotel', hostel: 'Hostel', guest_house: 'Alojamento', motel: 'Motel', apartment: 'Apartamento' },
  industrial: { factory: 'Fábrica', warehouse: 'Armazém' },
  building: { commercial: 'Comércio', retail: 'Comércio', industrial: 'Indústria' },
};

function sectorDe(tags) {
  for (const chave of ['office', 'amenity', 'shop', 'craft', 'tourism', 'industrial', 'building']) {
    const valor = tags[chave];
    if (!valor) continue;
    const traduzido = (TRADUCAO[chave] || {})[valor];
    if (traduzido) return traduzido;
    // Sem traducao: arruma o valor cru. O OpenStreetMap escreve
    // "metal_construction" e "moving_company" — nao se mostra assim ao cliente.
    if (valor.length > 2) {
      return valor.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
    }
  }
  return null;
}

function elementoParaContacto(elemento, setor, pesquisa) {
  const tags = elemento.tags || {};
  const nome = etiqueta(tags, 'name', 'operator', 'brand');
  // Sem nome nao ha empresa a contactar: um galpao anonimo nao serve.
  if (!nome) return null;

  const lat = elemento.lat ?? elemento.center?.lat ?? null;
  const lon = elemento.lon ?? elemento.center?.lon ?? null;
  const tipo = elemento.type === 'way' ? 'way' : elemento.type === 'relation' ? 'relation' : 'node';

  return {
    nome,
    // Sector real da empresa quando a pesquisa e "geral"; caso contrario,
    // o rotulo da categoria pedida, que e mais util para agrupar.
    setor: setor === 'geral' ? (sectorDe(tags) || 'Geral') : (SECTORES[setor]?.rotulo || setor),
    morada: moradaDe(tags),
    codigo_postal: etiqueta(tags, 'addr:postcode'),
    localidade: etiqueta(tags, 'addr:city', 'addr:town', 'addr:village', 'addr:suburb'),
    telefone: telefoneDe(tags),
    email: emailDe(tags),
    website: siteDe(tags),
    fonte: CITE,
    fonte_url: urlDaOSM(tipo, elemento.id),
    latitude: lat,
    longitude: lon,
    origem_pesquisa: pesquisa,
  };
}

/**
 * Pesquisa por sector dentro de uma zona fixa.
 */
async function porSetor(setor, zona, { limite = 60, temas = [] } = {}) {
  const caixa = ZONAS[zona];
  if (!caixa) throw new Error(`Zona desconhecida: ${zona}`);
  const definicao = SECTORES[setor];
  if (!definicao) throw new Error(`Sector desconhecido: ${setor}`);

  return porCaixa(definicao, {
    caixa,
    limite,
    temas,
    pesquisa: `${definicao.rotulo} — ${zona}`,
  });
}

/**
 * Pesquisa por sector dentro de um municipio do gazeteiro.
 *
 * A consulta e feita pela AREA do OSM (a relacao que define o limite do
 * concelho), nao pela caixa que a envolve. A diferenca nao e academica: um
 * rectangulo de Vila Franca de Xira inclui territorio de Benavila e de
 * Alenquer, e era por ai que a busca devolvia empresas de fora da zona.
 * A area da relacao devolve so quem esta dentro do limite.
 *
 * Quando o gazeteiro nao tem relacao (municipio fora do ficheiro, ou o OSM
 * ainda nao o tem), cai para a caixa — e o log avisa que foi esse o metodo.
 */
async function porMunicipio(setor, municipio, { limite = 60, temas = [] } = {}) {
  const definicao = SECTORES[setor];
  if (!definicao) throw new Error(`Sector desconhecido: ${setor}`);

  const registo = gazeteiro.porNomeExato(municipio);
  if (!registo) throw new Error(`Municipio fora do gazeteiro: ${municipio}`);
  if (!registo.caixa && !registo.relacao) {
    throw new Error(`Sem caixa de coordenadas para ${municipio}. Regenera o gazeteiro.`);
  }

  const resultado = await porCaixa(definicao, {
    caixa: registo.caixa,
    centro: registo.centro,
    relacao: registo.relacao,
    limite,
    temas,
    pesquisa: `${definicao.rotulo} — ${municipio}`,
  });

  return resultado;
}

/** Termos de um tema de pesquisa, limpos para uma regex do Overpass. */
function regexDeTemas(temas) {
  const termos = (Array.isArray(temas) ? temas : [])
    .flatMap((t) => String(t || '').split(','))
    .map((t) => t.trim())
    .filter((t) => t.length >= 3)
    .map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return termos.length ? termos.join('|') : null;
}

/**
 * A caixa na forma [oeste, sul, leste, norte].
 *
 * As zonas fixas ja estao assim (ver ZONAS), mas o gazeteiro guarda a caixa
 * como objecto {sul, norte, oeste, leste}, porque e assim que o Nominatim a
 * devolve. Sem esta conversao, `Array.isArray` dava falso num caminho e
 * verdadeiro no outro, e a pesquisa por concelho caia para o rectangulo sem
 * dar conta.
 */
function caixaComoArray(caixa) {
  if (!caixa) return null;
  if (Array.isArray(caixa)) {
    return caixa.every(Number.isFinite) ? caixa : null;
  }
  const { sul, oeste, norte, leste } = caixa;
  const partes = [oeste, sul, leste, norte];
  return partes.every(Number.isFinite) ? partes : null;
}

/**
 * Constroi a consulta Overpass. Funcao pura: da para testar sem rede.
 *
 * Com `relacao`, a consulta pe-de a AREA que o OSM define para aquele limite:
 *
 *     rel(5400846); map_to_area->.zona; nwr(area.zona)["tourism"="hotel"];
 *
 * Sem `relacao`, usa-se o rectangulo da caixa. E o metodo antigo, e o que
 * trazia empresas de concelhos vizinhos: o rectangulo de Vila Franca de Xira
 * tem territorio de Benavila e de Alenquer dentro de si.
 *
 * Usa-se `map_to_area` em vez de calcular o id da area a mao (3600 x relacao):
 * essa conta depende do offset que o OSM atribui a cada tipo de limite, e o
 * `map_to_area` e a forma documentada de nao errar.
 *
 * `temas` sao os termos dos temas de pesquisa do utilizador e vem acrescentados
 * ao NOME de cada elemento.
 */
function construirConsulta(definicao, {
  relacao = null, caixa = null, temas = [], limite = 60, clausulas = null,
} = {}) {
  let escopo;
  let abertura;
  if (relacao) {
    escopo = 'area.zona';
    abertura = `[out:json][timeout:60];rel(${Number(relacao)});map_to_area->.zona;(`;
  } else {
    const partes = caixaComoArray(caixa);
    if (!partes) {
      throw new Error('Consulta sem relação do OSM e sem caixa: nao ha forma de saber onde procurar.');
    }
    const [oeste, sul, leste, norte] = partes;
    // Overpass espera (sul, oeste, norte, leste).
    escopo = `${sul},${oeste},${norte},${leste}`;
    abertura = '[out:json][timeout:60];(';
  }

  const filtro = (() => {
    const regex = regexDeTemas(temas);
    return regex ? `["name"~"${regex}",i]` : '';
  })();

  const lista = clausulas || definicao.consulta;
  return `${abertura}${lista.map((c) => `${c}${filtro}(${escopo});`).join('')});out center tags ${limite};`;
}

/** Quantas etiquetas cabem num pedido, sem o estrangular. */
const ETIQUETAS_POR_PEDIDO = 3;

/**
 * As consultas de uma zona: uma por grupo de etiquetas, e uma por celula.
 *
 * O sector "geral" tem nove etiquetas. Mandá-las todas num pedido só é uma
 * consulta pesada: o OpenStreetMap passa a demorar minutos e acaba por
 * responder "não cheguei a tempo". Dividir em grupos de três dá pedidos
 * rápidos, e se um falhar só se perde aquele grupo — o resto da pesquisa
 * continua.
 */
function construirConsultas(definicao, opcoes) {
  const { relacao = null, caixa = null, temas = [], limite = 60 } = opcoes;
  const celulasDaZona = relacao || !caixa ? [null] : celulas(caixa);

  const grupos = [];
  const total = definicao.consulta.length;
  for (let i = 0; i < total; i += ETIQUETAS_POR_PEDIDO) {
    grupos.push(definicao.consulta.slice(i, i + ETIQUETAS_POR_PEDIDO));
  }

  if (!Array.isArray(celulasDaZona)) {
    return {
      excesso: {
        celulas: celulasDaZona.excesso,
        grupos: grupos.length,
        // O custo real: cada celula pede os seus grupos.
        pedidos: celulasDaZona.excesso * grupos.length,
        altura: celulasDaZona.altura,
        largura: celulasDaZona.largura,
      },
    };
  }

  const consultas = [];
  for (const celula of celulasDaZona) {
    for (const grupo of grupos) {
      consultas.push(construirConsulta(definicao, {
        relacao,
        caixa: celula,
        temas,
        limite,
        clausulas: grupo,
      }));
    }
  }
  return { consultas, grupos: grupos.length, celulas: celulasDaZona.length };
}

/**
 * Uma consulta ao Overpass, com espera pelas replicas ate uma responder.
 * Devolve os elementos ou a lista do que correu mal.
 */
/**
 * A replica que respondeu da ultima vez vem primeiro.
 *
 * As tres replicas do Overpass nao sao iguais: uma costuma estar saturada
 * enquanto as outras respondem de imediato. Como cada tentativa custa o
 * timeout inteiro, recomecar sempre pela mesma e perder 35 segundos em cada
 * celula era a diferenca entre uma pesquisa de 20 segundos e uma de tres
 * minutos.
 *
 * Nao aumenta a carga de ninguem: o Overpass obriga a um pedido por segundo
 * no total, nao por servidor.
 */
/**
 * A replica que respondeu da ultima vez e a que se comeca a seguinte.
 *
 * A principal (overpass-api.de) e a mais conhecida e a mais sobrecarregada:
 * quando esta em baixo, cada pesquisa comeca por esperar o timeout so para
 * passar a seguinte. Guardar a que respondeu poupa esse tempo em todas as
 * pesquisas seguintes, mesmo depois de fechar a aplicacao.
 */
let replicaPreferida = lerReplicaPreferida();

function ficheiroPreferencia() {
  try {
    return path.join(config.dataDir, 'overpass-replica.json');
  } catch (error) {
    return null;
  }
}

function lerReplicaPreferida() {
  try {
    const ficheiro = ficheiroPreferencia();
    if (!ficheiro || !fs.existsSync(ficheiro)) return 0;
    const guardada = JSON.parse(fs.readFileSync(ficheiro, 'utf8'));
    const i = INSTANCIAS_OVERPASS.indexOf(guardada.instancia);
    return i >= 0 ? i : 0;
  } catch (error) {
    // Preferencia illegivel nao e razao para falhar uma pesquisa.
    return 0;
  }
}

function guardarReplicaPreferida(instancia) {
  try {
    const ficheiro = ficheiroPreferencia();
    if (!ficheiro) return;
    fs.mkdirSync(path.dirname(ficheiro), { recursive: true });
    fs.writeFileSync(ficheiro, JSON.stringify({
      instancia,
      quando: new Date().toISOString(),
    }));
  } catch (error) {
    // Disco cheio ou pasta sem permissao: a pesquisa continua na mesma.
  }
}

async function pedirElementos(consulta, { limite = Infinity } = {}) {
  const corpo = `data=${encodeURIComponent(consulta)}`;
  const problemas = [];

  const tamanho = INSTANCIAS_OVERPASS.length;
  const ordem = INSTANCIAS_OVERPASS
    .map((u, i) => ({ u, i }))
    .sort((a, b) => ((a.i - replicaPreferida + tamanho) % tamanho) - ((b.i - replicaPreferida + tamanho) % tamanho))
    .map((x) => x.u);

  let respondeuComListaVazia = false;

  for (const instancia of ordem) {
    // O orcamento da pesquisa manda nesta espera: e melhor parar do que
    // ficar a reter uma replica publica por mais um minuto.
    const restante = limite - Date.now();
    if (restante <= 0) return { elementos: null, problemas, acabou: true };

    // Uma replica morta nao pode gastar o orcamento inteiro: se espera o
    // timeout completo na primeira, nunca mais ha tempo para tentar a
    // seguinte, e a pesquisa acaba em zero empresas. Fica no maximo com
    // metade do que resta.
    const espera = Math.max(8000, Math.min(TIMEOUT_REPLICA_MS, Math.floor(restante / 2)));

    try {
      // eslint-disable-next-line no-await-in-loop
      await esperarEducadamente();
      // eslint-disable-next-line no-await-in-loop
      const resposta = await http.fetchText(instancia, {
        method: 'POST',
        timeoutMs: espera,
        // Sem repeticoes: uma replica lenta e uma replica morta sao o mesmo
        // problema, e o ciclo das instancias ja tenta as outras. Retentar aqui
        // custava 3x o timeout (uns 105 s) antes de passar a seguinte.
        retries: 0,
        accept: 'application/json',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: corpo,
      });
      const parsed = JSON.parse(resposta);
      if (parsed.remark && /error|timeout/i.test(parsed.remark)) {
        // O Overpass devolve 200 com o erro escrito no `remark`.
        problemas.push(`${new URL(instancia).host}: ${parsed.remark}`);
        continue;
      }

      const elementos = parsed.elements || [];
      if (!elementos.length) {
        // Uma replica desatualizada ou sem cobertura responde "tudo bem" e
        // devolve zero. Aceitar isso como resposta boa fazia a pesquisa
        // inteira parecer vazia. Vazio so vale depois de as outras tambem
        // dizerem que esta vazio.
        respondeuComListaVazia = true;
        problemas.push(`${new URL(instancia).host}: respondeu sem dados`);
        continue;
      }

      replicaPreferida = INSTANCIAS_OVERPASS.indexOf(instancia);
      guardarReplicaPreferida(instancia);
      return { elementos, problemas, acabou: false };
    } catch (error) {
      // Uma replica sobrecarregada devolve HTML em vez de JSON. Nao e erro
      // do utilizador: segue-se para a proxima e so se fala no fim.
      problemas.push(`${new URL(instancia).host}: ${error.message}`);
    }
  }

  // Nenhuma deu dados. Se alguma respondeu, albeit com lista vazia, o
  // resultado e mesmo vazio; se falharam todas, foi indisponibilidade.
  return { elementos: respondeuComListaVazia ? [] : null, problemas, acabou: false };
}

/** Quantos elementos vieram com nome — o que interessa ao utilizador. */
function contagemBruta(elementos) {
  let n = 0;
  for (const e of elementos) if (e && e.tags && e.tags.name) n += 1;
  return n;
}

/** O que falta cobrir, escrito de forma que se entenda. */
function avisoDaCobertura(total, falhadas, porOrcamento) {
  if (!falhadas && !porOrcamento) return null;
  const partes = [];
  if (falhadas) partes.push(`${falhadas} não respondeu`);
  if (porOrcamento) partes.push(`${porOrcamento} ficou por perguntar por falta de tempo`);
  return `Resultado incompleto: de ${total} partes da área, ${partes.join(' e ')}. `
    + 'Tenta outra zona ou um sector mais pequeno, ou volta a tentar daqui a pouco.';
}

/** Nucleo partilhado pelas duas vias. */
async function porCaixa(definicao, { caixa, centro = null, relacao = null, limite, temas, pesquisa }) {
  const caixaLista = caixaComoArray(caixa);
  const temCaixa = Boolean(caixaLista);
  // Sem relacao do OSM so se pode usar o rectangulo — e o log avisa que foi
  // esse o metodo, para ninguem achar que o concelho estava certo.
  const via = relacao && temCaixa ? 'area' : 'caixa';

  // Zona grande demais para um só pedido? Diz-se logo, com a alternativa.
  const { consultas: pedidos, excesso } = construirConsultas(definicao, {
    relacao: via === 'area' ? relacao : null,
    caixa: caixaLista,
    temas,
    limite,
  });

  if (excesso) {
    throw new Error(
      `Esta zona tem ${excesso.altura.toFixed(1)}° por ${excesso.largura.toFixed(1)}° — dariam `
      + `${excesso.pedidos} pedidos ao OpenStreetMap (${excesso.celulas} áreas) e o serviço `
      + 'satura a meio. Usa "Procurar num concelho": é mais rápido e dá só empresas do sítio certo.',
    );
  }

  const elementos = [];
  const problemas = [];
  let celulasFalhadas = 0;
  let porOrcamento = 0;
  let parouPorLimite = 0;
  const fimDoOrcamento = Date.now() + ORCAMENTO_MS;

  for (let indice = 0; indice < pedidos.length; indice += 1) {
    const consulta = pedidos[indice];
    if (Date.now() >= fimDoOrcamento) {
      // Tudo o que ficou por perguntar conta como nao coberto: e o que
      // aconteceu, e dizê-lo é melhor do que devolver metade em silencio.
      porOrcamento += 1;
      continue;
    }
    // eslint-disable-next-line no-await-in-loop
    const r = await pedirElementos(consulta, { limite: fimDoOrcamento });
    if (r.elementos === null) celulasFalhadas += 1;
    if (r.acabou) porOrcamento += 1;
    elementos.push(...(r.elementos || []));
    problemas.push(...r.problemas);

    // Já se cheguei ao que o utilizador pediu? Acaba aqui.
    //
    // Uma zona grande com o sector "geral" dá 8 células x 3 grupos, ou seja
    // 24 pedidos. Fazer os 24 para deitar quase todos fora é gastar minutos
    // sem dar resultado nenhum — foi o que aconteceu com a pesquisa no
    // Algarve, que acabava em zero empresas.
    if (contagemBruta(elementos) >= limite) {
      parouPorLimite = pedidos.length - indice - 1;
      break;
    }
  }

  if (!pedidos.length) {
    throw new Error('Não há onde procurar: a zona não tem coordenadas válidas.');
  }

  // Falharam todas as tentativas? Então é mesmo um erro — mas diz o que
  // tentou e se a falha foi do OpenStreetMap e não da pesquisa.
  if (celulasFalhadas === pedidos.length && !porOrcamento) {
    const detalhe = problemas.slice(0, 3).join(' | ');
    throw new Error(
      `O OpenStreetMap não respondeu a nenhuma das ${pedidos.length} `
      + `${pedidos.length === 1 ? 'área pesquisada' : 'áreas pesquisadas'} `
      + `(${problemas.length} espelhos tentados)`
      + `${detalhe ? ` — ${detalhe}` : ''}. É um serviço público e satura; tenta daqui a pouco. `
      + 'Entretanto, podes analisar o site directamente: escreve o URL na aba Concorrência.',
    );
  }

  // Uma area mal desenhada no OSM (ha relacoes que include mar territorial)
  // da resultados longe do centro. A caixa apertada e a distancia ao centro
  // cortam esse ruido — nunca cortam texto legitimo, porque nao ha empresas no mar.
  const caixaFiltro = caixaUtil(caixaLista, via === 'area' ? centro : null) || caixaLista;
  const [oeste, sul, leste, norte] = caixaFiltro || [];
  const vistos = new Set();
  const contactos = [];
  let descartadosFora = 0;

  for (const elemento of elementos) {
    const contacto = elementoParaContacto(elemento, definicao.chave, pesquisa);
    if (!contacto) continue;

    if (temCaixa && Number.isFinite(contacto.latitude) && Number.isFinite(contacto.longitude)) {
      const dentro = contacto.latitude >= sul && contacto.latitude <= norte
        && contacto.longitude >= oeste && contacto.longitude <= leste;
      if (!dentro) { descartadosFora += 1; continue; }
      if (centro) {
        const d = distanciaKm(contacto.latitude, contacto.longitude, centro.lat, centro.lon);
        if (d !== null && d > DISTANCIA_MAXIMA_KM) { descartadosFora += 1; continue; }
      }
    }

    // O Overpass devolve o mesmo sitio por varias etiquetas; corta duplicados.
    const chave = `${contacto.nome}|${contacto.morada}`;
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    contactos.push(contacto);
    if (contactos.length >= limite) break;
  }

  const naoCobertas = celulasFalhadas + porOrcamento + parouPorLimite;
  return {
    contactos,
    via,
    descartadosFora,
    // Quantos pedidos foram feitos, e em quantas partes da área.
    pedidos: pedidos.length,
    celulas: via === 'area' ? 1 : Math.max(1, Math.round(pedidos.length / Math.max(1, Math.ceil(
      definicao.consulta.length / ETIQUETAS_POR_PEDIDO,
    )))),
    celulasFalhadas: naoCobertas,
    // Verdadeiro quando parte da zona nao respondeu. Dizê-lo é melhor do que
    // mostrar metade dos resultados como se fossem todos.
    parcial: naoCobertas > 0,
    aviso: parouPorLimite
      ? `A procura parou ao chegar às ${limite} empresas que pediste, em ${pedidos.length - parouPorLimite} `
        + `de ${pedidos.length} pedidos. A zona não foi vista toda: esta lista é de uma parte dela.`
        + (via === 'caixa' ? ' Pede mais empresas para abranger mais área.' : '')
      : avisoDaCobertura(pedidos.length, celulasFalhadas, porOrcamento),
  };
}

/** Pesquisa pelo nome de uma empresa concreta. */
async function porNome(termo, { limite = 15 } = {}) {
  const url =
    `${NOMINATIM}?format=jsonv2&limit=${limite}&extratags=1&addressdetails=1`
    + `&countrycodes=pt&q=${encodeURIComponent(termo)}`;

  await esperarEducadamente();
  const resposta = await http.fetchText(url, { timeoutMs: 45000, accept: 'application/json' });

  let dados;
  try {
    dados = JSON.parse(resposta);
  } catch {
    throw new Error('Resposta do Nominatim nao era JSON');
  }

  const pesquisa = `Pesquisa: ${termo}`;
  const contactos = [];

  for (const item of Array.isArray(dados) ? dados : []) {
    const tags = item.extratags || {};
    const nome = item.name || tags.name || tags.operator || tags.brand;
    if (!nome) continue;

    const morada = item.display_name || null;
    contactos.push({
      nome,
      setor: tags.tourism || tags.amenity || tags.shop || 'nao classificado',
      morada,
      codigo_postal: (item.address && (item.address.postcode || '')) || null,
      localidade: (item.address && (item.address.city || item.address.town || item.address.village)) || null,
      telefone: telefoneDe(tags),
      email: emailDe(tags),
      website: siteDe(tags),
      fonte: CITE,
      fonte_url: `https://www.openstreetmap.org/${item.osm_type}/${item.osm_id}`,
      latitude: Number(item.lat),
      longitude: Number(item.lon),
      origem_pesquisa: pesquisa,
    });
  }
  return contactos;
}

module.exports = {
  porSetor,
  porMunicipio,
  porNome,
  construirConsulta,
  construirConsultas,
  distanciaKm,
  regexDeTemas,
  caixaUtil,
  caixaComoArray,
  celulas,
  pedirElementos,
  SECTORES,
  ZONAS,
  DISTANCIA_MAXIMA_KM,
  CAIXA_MAXIMA_GRAUS,
};