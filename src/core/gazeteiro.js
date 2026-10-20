'use strict';

const fs = require('node:fs');
const path = require('node:path');
const config = require('./config');

/**
 * Gazeteiro dos concelhos de Portugal continental.
 *
 * Gerado uma vez por scripts/construir-gazeteiro.js e guardado em
 * data/gazeteiro/municipios.json. A app so le — nunca geocodifica em runtime,
 * porque 308 pedidos ao Nominatim levariam ~6 minutos e bateriam limites de
 * taxa a cada arranque.
 *
 * As coordenadas vem do OpenStreetMap (ODbL) e cada municipio guarda a ligacao
 * para o elemento original.
 */

/**
 * O gazeteiro pode estar na pasta de dados (versao do utilizador) ou dentro
 * da app empacotada (versao que viaja na pen). A pasta de dados ganha, para
 * que o utilizador possa actualizar o gazeteiro sem refazer a app.
 */
const CANDIDATOS = [
  path.join(config.dataDir, 'gazeteiro', 'municipios.json'),
  path.resolve(__dirname, '..', '..', 'data', 'gazeteiro', 'municipios.json'),
];

const FICHEIRO = CANDIDATOS.find((ficheiro) => fs.existsSync(ficheiro)) || CANDIDATOS[0];

let cache = null;

/**
 * Devolve { municipios: [...], porNome: Map, distritos: [...] }.
 * Aceita um segundo argumento `caixa` com um municipio ja resolvido, para
 * funciona em testes sem depender do ficheiro.
 */
function carregar(caixaInjetada = null) {
  if (caixaInjetada) return indexar(caixaInjetada);
  if (cache) return cache;

  if (!fs.existsSync(FICHEIRO)) {
    // Sem gazeteiro a app continua a funcionar com as zonas fixas de antes.
    cache = { municipios: [], porNome: new Map(), distritos: [], disponivel: false };
    return cache;
  }

  let bruto;
  try {
    bruto = JSON.parse(fs.readFileSync(FICHEIRO, 'utf8'));
  } catch {
    cache = { municipios: [], porNome: new Map(), distritos: [], disponivel: false };
    return cache;
  }

  cache = indexar(bruto);
  return cache;
}

function indexar(bruto) {
  const municipios = Object.values(bruto || {})
    .filter((m) => m && m.nome)
    .map((m) => ({
      nome: m.nome,
      // As regioes autonomas nao tem distritos — agrupam-se pela regiao.
      distrito: m.distrito || m.regiao || 'sem distrito',
      regiao: m.regiao || 'Continente',
      caixa: m.caixa || null,
      // A relacao do OSM e o limite VERDADEIRO do concelho. Com ela, a
      // pesquisa de empresas usa a area em vez do rectangulo, e deixa de
      // devolver empresas de concelhos vizinhos que cabem na mesma caixa.
      relacao: relacaoDe(m),
      centro: Number.isFinite(m.latitude)
        ? { lat: m.latitude, lon: m.longitude }
        : null,
      fonte_url: m.fonte_url || null,
    }))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt'));

  const porNome = new Map(municipios.map((m) => [m.nome, m]));
  const distritos = [...new Set(municipios.map((m) => m.distrito))].sort((a, b) =>
    a.localeCompare(b, 'pt'));

  return { municipios, porNome, distritos, disponivel: municipios.length > 0 };
}

/** O id numerico da relacao, se a fonte_url for de uma relacao. */
function relacaoDe(m) {
  const explicito = Number(m.relacao);
  if (Number.isInteger(explicito) && explicito > 0) return explicito;
  const daUrl = String(m.fonte_url || '').match(/\/relation\/(\d+)/);
  return daUrl ? Number(daUrl[1]) : null;
}

/**
 * Agrupa uma lista de municipios por distrito.
 * Funcao pura: recebe a lista, devolve a lista. Assim da para testar sem
 * passar pelo ficheiro em disco.
 */
function agruparPorDistrito(municipios) {
  const mapa = new Map();
  for (const m of municipios) {
    if (!mapa.has(m.distrito)) mapa.set(m.distrito, []);
    mapa.get(m.distrito).push(m.nome);
  }
  return [...mapa.entries()]
    .map(([distrito, lista]) => ({ distrito, municipios: lista.sort((a, b) => a.localeCompare(b, 'pt')) }))
    .sort((a, b) => a.distrito.localeCompare(b.distrito, 'pt'));
}

/** Lista de distritos com os respectivos municipios, para a interface. */
function porDistrito() {
  return agruparPorDistrito(carregar().municipios);
}

/** Procura um municipio pelo nome, ignorando maiusculas e acentos. */
function chave(nome) {
  return String(nome || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();
}

function porNomeExato(nome) {
  const { porNome } = carregar();
  return porNome.get(nome) || null;
}

/** Districts agrupados para o IPC — serializavel. */
function paraInterface() {
  return {
    disponivel: carregar().disponivel,
    total: carregar().municipios.length,
    porDistrito: porDistrito(),
  };
}

module.exports = { carregar, agruparPorDistrito, porDistrito, porNomeExato, paraInterface, chave, relacaoDe, FICHEIRO };