'use strict';

/**
 * Corrige os municipios cuja caixa de pesquisa nao serve.
 *
 * Porque e preciso: a pesquisa por concelho usava um RECTANGULO (bbox) tirado
 * do Nominatim. Quando esse rectangulo esta errado, a busca devolve empresas de
 * outro sitio — que e o que se queixava. Ha tres maneiras de correr mal:
 *
 *   1. O resultado do Nominatim foi um PONTO (a cidade), nao o limite do
 *      concelho. A caixa fica do tamanho de uma vila: a busca vem quase vazia.
 *   2. A relacao do OSM inclui mar territorial. A caixa fica gigante e passa
 *      a abranger concelhos inteiros do outro lado do estreito.
 *   3. O ponto ficou resolvido para a freguesia ou para outro sitio com o
 *      mesmo nome. A caixa e completamente outra.
 *
 * Este script NAO refaz o gazeteiro todo: aponta so os suspeitos, mostra-os,
 * e com --corrigir volta a geocodificar apenas esses, preferindo a relacao
 * administrativa certa em vez do primeiro resultado.
 *
 *   node scripts/reparar-gazeteiro.js            # so o diagnostico
 *   node scripts/reparar-gazeteiro.js --corrigir  # corrige os suspeitos
 */

const fs = require('node:fs');
const path = require('node:path');

const FICHEIRO = path.resolve(__dirname, '..', 'data', 'gazeteiro', 'municipios.json');
const CORRIGIR = process.argv.includes('--corrigir');

const NOMINATIM = 'https://nominatim.openstreetmap.org/search';
const PAUSA_MS = 1100;

/* Limiares. Um grau de latitude sao ~111 km; 1 grau^2 e ~12300 km^2. */
const AREA_MINIMA = 0.001;   // ~9 km². O menor concelho de PT tem ~13 km².
const AREA_MAXIMA = 2.0;     // o maior concelho de PT (Castelo Branco) tem 1.26
const AREA_TYPICA = 0.05;

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

function areaDaCaixa(c) {
  if (!c) return null;
  return Math.max(0, c.norte - c.sul) * Math.max(0, c.leste - c.oeste);
}

function eRelacao(url) {
  return /\/relation\/\d+/.test(String(url || ''));
}

/**
 * O que está errado com este município, ou null se está tudo bem.
 *
 * Só se declaram as falhas que se provam pelo numero: e preferível deixar
 * passar uma caixa imperfeita do que obrigar a regeocodificar 45 concelhos
 * certaines. Por isso aqui não se testa se o centro do município está no meio
 * da caixa — os municípios reais são concavos e quase nenhum centro está.
 *
 * O que fica de fora: um município sem relação do OSM continua a funcionar,
 * com a caixa. Não está partido, está menos preciso.
 */
function diagnostico(m) {
  const area = areaDaCaixa(m.caixa);
  if (!m.caixa) return 'sem caixa nenhuma';
  if (area === 0) return 'caixa com area zero — e um ponto, nao um concelho';

  if (area < AREA_MINIMA) {
    return `caixa de ${area.toFixed(5)} graus² — pequena demais para um concelho (e a vila)`;
  }
  if (area > AREA_MAXIMA) {
    return `caixa de ${area.toFixed(2)} graus² — maior do que qualquer concelho português; `
      + 'a relação deve incluir mar territorial';
  }
  return null;
}

/** Aviso que nao justifica refazer: a pesquisa vai usar a caixa, nao a area. */
function aviso(m) {
  return eRelacao(m.fonte_url) ? null : 'sem relação do OSM — a pesquisa usa a caixa, pode apanhar vizinhos';
}

async function geocodificar(municipio) {
  // O nome sozinho nao chega: "Lagoa, Portugal" da autoestradas. Com o
  // distrito ao lado ja vem a relacao certa — foi o que resolveu Lagoa
  // (Algarve), que estava com a caixa de um poste.
  const base = String(municipio.nome || '').replace(/\s*\(.*\)$/, '');
  const onde = municipio.distrito ? `${base}, ${municipio.distrito}, Portugal` : `${base}, Portugal`;

  // Com limit=8 ha hipoteses para escolher em vez de aceitar a primeira,
  // que e o que traz o erro.
  const url =
    `${NOMINATIM}?format=jsonv2&limit=8&countrycodes=pt&addressdetails=1`
    + `&q=${encodeURIComponent(onde)}`;

  const resposta = await fetch(url, {
    headers: {
      'User-Agent': 'AgentePerspectivacontece/0.1 (reparacao do gazeteiro; contacto geral@perspectivacontece.pt)',
      'Accept-Language': 'pt-PT,pt;q=0.9',
    },
  });
  if (resposta.status === 429) {
    const erro = new Error('limite de taxa');
    erro.limite = true;
    throw erro;
  }
  if (!resposta.ok) throw new Error(`HTTP ${resposta.status}`);

  const resultados = await resposta.json();
  if (!Array.isArray(resultados) || !resultados.length) return null;

  // O jsonv2 do Nominatim nem sempre devolve `class`, por isso a escolha nao
  // depende disso: usa a area. Um ponto (a vila) e uma relacao (o concelho)
  // tem areas muito diferentes.
  const comCaixa = resultados.filter((r) => r.boundingbox);
  const ordenados = comCaixa
    .map((r) => {
      const [sul, norte, oeste, leste] = r.boundingbox.map(Number);
      const caixa = { sul, norte, oeste, leste };
      return { r, caixa, area: areaDaCaixa(caixa) };
    })
    .filter((x) => x.area >= AREA_MINIMA && x.area <= AREA_MAXIMA)
    .sort((a, b) => Math.abs(a.area - AREA_TYPICA) - Math.abs(b.area - AREA_TYPICA));

  const r = (ordenados[0] || {}).r || comCaixa[0];
  if (!r) return null;
  const [sul, norte, oeste, leste] = r.boundingbox.map(Number);
  const caixa = { sul, norte, oeste, leste };

  return {
    nome: municipio.nome,
    distrito: (r.address && (r.address.county || r.address.state)) || municipio.distrito || null,
    latitude: +r.lat,
    longitude: +r.lon,
    caixa,
    fonte: 'OpenStreetMap (ODbL)',
    fonte_url: `https://www.openstreetmap.org/${r.osm_type}/${r.osm_id}`,
  };
}

(async () => {
  if (!fs.existsSync(FICHEIRO)) {
    console.error('Gazeteiro ainda nao construido. Corre primeiro: node scripts/construir-gazeteiro.js');
    process.exit(1);
  }

  const gazeteiro = JSON.parse(fs.readFileSync(FICHEIRO, 'utf8'));
  const suspeitos = Object.values(gazeteiro)
    .map((m) => ({ m, problema: m && m.nome ? diagnostico(m) : null }))
    .filter((x) => x.problema);

  console.log(`${Object.keys(gazeteiro).length} municipios no gazeteiro.`);
  console.log(`${suspeitos.length} com a caixa suspeita.\n`);

  for (const { m, problema } of suspeitos) {
    const area = areaDaCaixa(m.caixa);
    console.log(`  ${m.nome} — ${problema}`);
    console.log(`      ${m.fonte_url || '(sem fonte)'}`
      + `${area ? ` · area ${area.toFixed(4)} graus²` : ''}`);
  }

  const avisos = Object.values(gazeteiro)
    .filter((m) => m && m.nome && !diagnostico(m) && aviso(m));
  if (avisos.length) {
    console.log(`\n${avisos.length} sem relação do OSM (funcionam com a caixa, mas podem apanhar vizinhos):`);
    console.log(`  ${avisos.map((m) => m.nome).join(', ')}`);
  }

  if (!suspeitos.length) {
    console.log('\nNada a corrigir.');
    return;
  }

  if (!CORRIGIR) {
    console.log('\nPara corrigir, repete com --corrigir. Faz pedidos ao Nominatim, com pausa de '
      + `${PAUSA_MS / 1000}s entre eles.`);
    return;
  }

  console.log('\nA corrigir…');
  let corrigidos = 0;
  for (const { m } of suspeitos) {
    try {
      const novo = await geocodificar(m);
      // eslint-disable-next-line no-await-in-loop
      await esperar(PAUSA_MS);
      if (!novo || !novo.caixa) {
        console.log(`  ${m.nome}: sem resultado novo, ficou como estava`);
        continue;
      }
      const area = areaDaCaixa(novo.caixa);
      const melhorou = !diagnostico({ ...novo, fonte_url: novo.fonte_url })
        || area > (areaDaCaixa(m.caixa) || 0);
      if (!melhorou) {
        console.log(`  ${m.nome}: o novo resultado tambem nao serve (area ${area.toFixed(4)}) — ficou como estava`);
        continue;
      }
      gazeteiro[m.nome] = { ...m, ...novo };
      corrigidos += 1;
      console.log(`  ${m.nome}: nova caixa de ${area.toFixed(4)} graus², ${novo.fonte_url}`);
    } catch (error) {
      if (error.limite) {
        console.log('\nLimite de taxa do Nominatim. Para aqui — repete o comando mais tarde.');
        break;
      }
      console.log(`  ${m.nome}: ${error.message}`);
    }
  }

  fs.writeFileSync(FICHEIRO, JSON.stringify(gazeteiro, null, 1), 'utf8');
  console.log(`\n${corrigidos} municipio(s) corrigido(s). Gazeteiro gravado.`);
})();