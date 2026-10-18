'use strict';

// Base de dados propria deste ficheiro de testes. Sem isto, os testes
// escrevem na base de verdade e uma segunda corrida falha — que foi o que
// aconteceu com os contactos "Teste" que apareceram na carteira.
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs');
process.env.AGENTE_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'agente-assoc-test-'));

const test = require('node:test');
const assert = require('node:assert');

const {
  extrairCodigoPostal, disponiveis, CONFEDERACOES,
  arranjarEmail, arranjarTelefone, descodificarCfEmail,
  lerRotulos, lerPopup, lerLista, lerCcip,
} = require('../src/sources/associacoes');
const db = require('../src/core/db');
const { qualidade } = require('../src/export/xlsx');

test('extrai codigo postal e localidade do formato das associacoes', () => {
  const r = extrairCodigoPostal('4100-290 PORTO');
  assert.equal(r.codigo_postal, '4100-290');
  assert.equal(r.localidade, 'PORTO');

  const r2 = extrairCodigoPostal('2685-340  PRIOR VELHO');
  assert.equal(r2.localidade, 'PRIOR VELHO');

  assert.equal(extrairCodigoPostal('Rua sem codigo postal'), null);
});

test('as confederacoes estao identificadas', () => {
  const lista = disponiveis();
  assert.ok(lista.length >= 2);
  const apel = lista.find((c) => c.id === 'apel');
  assert.ok(apel, 'a APEL tem de estar disponivel');
  assert.ok(apel.url.startsWith('https://'), 'URL tem de ser absoluta');
  assert.equal(apel.contactosPublicados, true, 'a APEL publica contactos');
  for (const c of CONFEDERACOES) {
    assert.ok(c.nome && c.url && c.setor, `confederacao incompleta: ${c.id}`);
  }
});

test('a selecao para o Excel persiste entre processos', async (t) => {
  t.after(() => {
    for (const id of idsMarcados) {
      // eslint-disable-next-line no-promise-executor-return
    }
    db.closeDb();
  });

  const a = await db.upsertContacto({ nome: 'Selecao Teste A', codigo_postal: '1000' });
  const b = await db.upsertContacto({ nome: 'Selecao Teste B', codigo_postal: '2000' });

  assert.equal(await db.contactosSeleccionados(), 0, 'comeca sem marcas');

  await db.seleccionarContactos([a.id], true);
  assert.equal(await db.contactosSeleccionados(), 1);

  await db.seleccionarContactos([b.id], true);
  assert.equal(await db.contactosSeleccionados(), 2);

  const marcados = await db.contactarSeleccionados();
  assert.equal(marcados.length, 2, 'exporta so as marcadas');
  assert.ok(marcados.every((m) => m.seleccionado === 1));

  await db.seleccionarContactos([a.id], false);
  assert.equal(await db.contactosSeleccionados(), 1);
  idsMarcados.push(b.id);
});

const idsMarcados = [];

/* ---------------- repetidos nao podem partir a pesquisa ---------------- */

test('gravar duas vezes a mesma empresa nao rebenta nem duplica', async () => {
  // Regressao: o ramo do "actualizar" devolvia um id que nao existia e
  // rebentava com "id is not defined". Como a falha acontecia no MEIO do
  // ciclo, a pesquisa parava a meio e a lista ficava a mostrar os resultados
  // antigos — que e o que parecia "aparecer empresas de outra zona".
  const empresa = {
    nome: 'Repeticao Teste, Lda', setor: 'x', morada: 'Rua Teste, 1000-001 Lisboa',
    codigo_postal: '1000-001', localidade: 'Lisboa', telefone: '210000001',
    email: 'geral@repeticao.pt', website: null, fonte: 'teste', origem_pesquisa: 'p1',
  };

  const primeira = await db.upsertContacto(empresa);
  assert.equal(primeira.novo, true);
  assert.ok(primeira.id, 'tem de devolver o id');

  const segunda = await db.upsertContacto(empresa);
  assert.equal(segunda.novo, false);
  assert.equal(segunda.id, primeira.id, 'a mesma empresa, o mesmo id');
  idsMarcados.push(segunda.id);
});

test('com porNome, a mesma empresa com outra grafia nao duplica', async () => {
  const a = await db.upsertContacto(
    { nome: 'Grafia Teste, S.A.', telefone: '210000002', origem_pesquisa: 'assoc A' },
    { porNome: true },
  );
  const b = await db.upsertContacto(
    { nome: 'GRAFIA TESTE', email: 'geral@grafia.pt', origem_pesquisa: 'assoc B' },
    { porNome: true },
  );
  assert.equal(b.novo, false, 'nao cria uma segunda linha');
  assert.equal(b.repetido, true, 'e contada como repetida');
  assert.equal(a.id, b.id);

  const linhas = await db.listarContactos({ pesquisa: 'Grafia Teste', limite: 50 });
  const daEmpresa = linhas.filter((l) => /grafia teste/i.test(l.nome));
  assert.equal(daEmpresa.length, 1, 'uma linha so');
  assert.equal(daEmpresa[0].email, 'geral@grafia.pt', 'guarda o email que faltava');
  idsMarcados.push(a.id);
});

/* ---------------- os leitores das paginas ---------------- */

test('os emails protegidos pela Cloudflare sao lidos', () => {
  // A proteccao nao esconde: o endereco esta no atributo, cifrado com uma XOR
  // de um byte. E o proprio site que o mostra a qualquer visitante.
  assert.equal(descodificarCfEmail('8feae2edeee3eee8eae1fccfeefce0ece0fdfcfae3a1fffb'),
    'embalagens@asocorsul.pt');
  assert.equal(descodificarCfEmail('nao-e-hex'), null);
  assert.equal(descodificarCfEmail(''), null);
});

test('normaliza telefones e emails como as paginas os escrevem', () => {
  assert.equal(arranjarTelefone('+351 219 738 850'), '219 738 850');
  assert.equal(arranjarTelefone('(351) 253 619 441'), '253 619 441');
  assert.equal(arranjarTelefone('Tel.: 219 738 850'), '219 738 850');
  assert.equal(arranjarTelefone('12345'), null, 'too curto para um telefone');

  assert.equal(arranjarEmail('GERAL (at) EMPRESA (dot) PT'), 'geral@empresa.pt');
  assert.equal(arranjarEmail('mailto:geral@empresa.pt'), 'geral@empresa.pt');
  assert.equal(arranjarEmail('sem arroba'), null);
});

test('a pagina de rotulos da a empresa certa com o email certo', () => {
  // Reproduz a estructura da AEPSA: nome num <h5>, dados em linhas com
  // rotulo, e o email escondido dentro de uma tag.
  const html = `<body>
    <div class="card"><h5>EMPRESA UM, LDA.</h5>
      <p>Morada: Rua A, 10<br>1000-001 Lisboa<br>
      Tel. +351 210 000 001<br>
      Email: <span class="__cf_email__" data-cfemail="8feae2edeee3eee8eae1fccfeefce0ece0fdfcfae3a1fffb">[email protected]</span><br>
      Website: <a href="https://empresaum.pt">site</a></p></div>
    <div class="card"><h5>EMPRESA DOIS, S.A.</h5>
      <p>Morada: Rua B, 20<br>4000-001 Porto<br>
      Tel. +351 220 000 002</p></div>
  </body>`;
  const confed = CONFEDERACOES.find((c) => c.id === 'aepsa');
  const out = lerRotulos(html, confed);

  assert.equal(out.length, 2);
  assert.equal(out[0].nome, 'EMPRESA UM, LDA.');
  assert.equal(out[0].email, 'embalagens@asocorsul.pt');
  assert.equal(out[0].telefone, '210 000 001');
  assert.equal(out[0].codigo_postal, '1000-001');
  assert.equal(out[0].website, 'https://empresaum.pt');
  // O email da primeira nao pode saltar para a segunda.
  assert.equal(out[1].nome, 'EMPRESA DOIS, S.A.');
  assert.equal(out[1].email, null);
});

test('o popup da CCIAP le o site que so existe no link', () => {
  const html = `<p class="titulo-associado">Teste Popup, Lda.</p>
    <div class="popup-info associado">
      <p><span class="titulo-popup-info">Address:</span> Rua X, 1</p>
      <p><span class="titulo-popup-info">Postcode:</span> 4705-163</p>
      <p><span class="titulo-popup-info">Location:</span> Braga</p>
      <p><span class="titulo-popup-info">Telephone:</span> (351) 253 619 441</p>
      <p><span class="titulo-popup-info">E-mail:</span> geral@popup.pt</p>
      <p><span class="titulo-popup-info">Website:</span> <a href="http://popup.pt" target="_blank">Visit</a></p>
    </div>`;
  const confed = CONFEDERACOES.find((c) => c.id === 'cciap');
  const out = lerPopup(html, confed);
  assert.equal(out.length, 1);
  assert.equal(out[0].nome, 'Teste Popup, Lda.', 'sem o ">" do corte');
  assert.equal(out[0].email, 'geral@popup.pt');
  assert.equal(out[0].website, 'http://popup.pt', 'o site so existe no href');
  assert.equal(out[0].localidade, 'Braga');
});

test('o cartao da CCIP da o nome, a actividade e o site', () => {
  const html = `<div class="listing-summary ls33" data-link-id="1">
    <h3><a href="/x"><span itemprop="name">TESTE CARTAO, S.A.</span></a></h3>
    <p class="website"><a href="/www.teste.pt" target="_blank">www.teste.pt</a></p>
    <div class="fields">
      <span class="caption">Actividade</span><span class="output">Fabricação de Cerâmicos</span>
      <span class="caption">Pessoa Contacto</span><span class="output">Ana Silva</span>
    </div></div>`;
  const confed = CONFEDERACOES.find((c) => c.id === 'ccip');
  const out = lerCcip(html, confed);
  assert.equal(out.length, 1);
  assert.equal(out[0].nome, 'TESTE CARTAO, S.A.');
  assert.equal(out[0].website, 'https://www.teste.pt', 'o site vem sem esquema no HTML');
  assert.equal(out[0].setor, 'Fabricação de Cerâmicos', 'a actividade e o sector');
});

test('uma fonte com varias paginas declara-as todas', () => {
  // A CCIP divide o directorio por sector — dez sectores, mais de mil empresas.
  // Se a fonte so trouxesse uma pagina, perdiam-se nove fracções.
  const ccip = CONFEDERACOES.find((c) => c.id === 'ccip');
  assert.ok(Array.isArray(ccip.paginas) && ccip.paginas.length === 9, 'nove sectores');
  assert.ok(ccip.descobrirPaginas, 'descobre a paginacao dentro de cada sector');

  // A CCIAP tem um directorio geral e um por sector: os dois entram, e a
  // deduplicacao desfaz a repeticao.
  const cciap = CONFEDERACOES.find((c) => c.id === 'cciap');
  assert.equal(cciap.paginas.length, 2, 'geral e sector');

  for (const c of CONFEDERACOES) {
    assert.ok(c.leitor, `${c.id} sem leitor`);
    assert.ok(c.ambito, `${c.id} sem ambito: a interface mostra onde as empresas estao`);
  }
});

test('da lista de nomes ficam fora os eventos e as anos', () => {
  const html = `<body><ul>
    <li>APCC SUMMIT 2025</li>
    <li>Feira Internacional do sector</li>
    <li>Empresa Boa, Lda</li>
    <li>Contactos</li>
    <li>Empresa Dois, S.A.</li>
  </ul></body>`;
  const confed = CONFEDERACOES.find((c) => c.id === 'apcc');
  const out = lerLista(html, confed).map((c) => c.nome);
  assert.deepEqual(out, ['Empresa Boa, Lda', 'Empresa Dois, S.A.']);
});

test('a qualidade reflete os contactos publicados', () => {
  assert.equal(qualidade({ morada: 'x', telefone: '1', email: 'a@b.pt', website: 'w' }), 'Completo');
  assert.equal(qualidade({ morada: 'x', telefone: '1', email: 'a@b.pt' }), 'Bom');
  assert.equal(qualidade({ morada: 'x', email: 'a@b.pt' }), 'Parcial');
  assert.equal(qualidade({ morada: 'x' }), 'Só morada');
  assert.equal(qualidade({}), 'Só nome');
});
