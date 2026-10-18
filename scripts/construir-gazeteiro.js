'use strict';

/**
 * Constroi o gazeteiro dos 308 municipios de Portugal continental.
 *
 * Corre UMA VEZ; depois o resultado fica em data/gazeteiro/municipios.json e
 * a app nunca mais depende de geocodificar nomes. E deliberately um script
 * separado e nao parte da app: 308 pedidos ao Nominatim sao ~6 minutos e
 * limite de taxa, coisa que nao se faz a cada arranque.
 *
 *   node scripts/construir-gazeteiro.js
 *
 * Retoma de onde parou: quem ja foi resolvido nao e pedido outra vez.
 */

const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..');
const FICHEIRO_NOMES = path.join(RAIZ, 'dados', 'municipios-pt.json');
const PASTA = path.join(RAIZ, 'data', 'gazeteiro');
const FICHEIRO_SAIDA = path.join(PASTA, 'municipios.json');

const NOMINATIM = 'https://nominatim.openstreetmap.org/search';
const CITE = 'OpenStreetMap (ODbL)';
const PAUSA_MS = 1100; // a politica do Nominatim e 1 pedido por segundo

function esperar(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function carregarParciais() {
  if (!fs.existsSync(FICHEIRO_SAIDA)) return {};
  try {
    const bruto = fs.readFileSync(FICHEIRO_SAIDA, 'utf8').trim();
    return bruto ? JSON.parse(bruto) : {};
  } catch {
    return {};
  }
}

function gravar(gazeteiro) {
  fs.mkdirSync(PASTA, { recursive: true });
  fs.writeFileSync(FICHEIRO_SAIDA, JSON.stringify(gazeteiro, null, 1), 'utf8');
}

async function geocodificar(nome) {
  const url =
    `${NOMINATIM}?format=jsonv2&limit=1&countrycodes=pt&addressdetails=1`
    + `&q=${encodeURIComponent(`${nome}, Portugal`)}`;

  const resposta = await fetch(url, {
    headers: {
      'User-Agent': 'AgentePerspectivacontece/0.1 (construcao de gazeteiro; contacto geral@perspectivacontece.pt)',
      'Accept-Language': 'pt-PT,pt;q=0.9',
    },
  });

  if (resposta.status === 429) {
    const erro = new Error('limite de taxa atingido');
    erro.limite = true;
    throw erro;
  }
  if (!resposta.ok) throw new Error(`HTTP ${resposta.status}`);

  const [r] = await resposta.json();
  if (!r) return null;

  // O Nominatim devolve [sul, norte, oeste, leste].
  const bb = r.boundingbox;
  const caixa = bb
    ? { sul: +bb[0], norte: +bb[1], oeste: +bb[2], leste: +bb[3] }
    : null;

  return {
    nome,
    distrito: (r.address && (r.address.county || r.address.state)) || null,
    latitude: +r.lat,
    longitude: +r.lon,
    caixa,
    fonte: CITE,
    fonte_url: `https://www.openstreetmap.org/${r.osm_type}/${r.osm_id}`,
  };
}

(async () => {
  const nomes = JSON.parse(fs.readFileSync(FICHEIRO_NOMES, 'utf8'));
  const gazeteiro = carregarParciais();

  const porFazer = nomes.filter((n) => !gazeteiro[n]);
  console.log(`${nomes.length} municipios no total.`);
  console.log(`${Object.keys(gazeteiro).length} ja resolvidos, ${porFazer.length} por resolver.`);
  console.log('(pode parar com Ctrl+C e retomar mais tarde)\n');

  let fallos = 0;
  for (const [i, nome] of porFazer.entries()) {
    try {
      const resultado = await geocodificar(nome);
      if (resultado) {
        gazeteiro[nome] = resultado;
      } else {
        fallos += 1;
        console.log(`  (${i + 1}/${porFazer.length}) ${nome}: sem resultado`);
      }
    } catch (error) {
      if (error.limite) {
        console.log('\nLimite de taxa do Nominatim. Para aqui — repete o comando mais tarde para retomar.');
        gravar(gazeteiro);
        console.log(`${Object.keys(gazeteiro).length}/${nomes.length} resolvidos.`);
        process.exit(0);
      }
      fallos += 1;
      console.log(`  (${i + 1}/${porFazer.length}) ${nome}: ${error.message}`);
    }

    if ((i + 1) % 10 === 0) {
      gravar(gazeteiro);
      process.stdout.write(`  ${i + 1}/${porFazer.length} pedidos…\r`);
    }
    await esperar(PAUSA_MS);
  }

  gravar(gazeteiro);

  const ok = Object.values(gazeteiro);
  const comCaixa = ok.filter((m) => m.caixa);
  const semDistrito = ok.filter((m) => !m.distrito);
  console.log(`\nConcluido: ${ok.length}/${nomes.length} municipios.`);
  console.log(`Com caixa de pesquisa: ${comCaixa.length}. Sem distrito: ${semDistrito.length}.`);

  const distritos = [...new Set(ok.map((m) => m.distrito).filter(Boolean))].sort();
  console.log(`Distritos encontrados: ${distritos.length}`);
  console.log(`  ${distritos.join(', ')}`);
  process.exit(0);
})();