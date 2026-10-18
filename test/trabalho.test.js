'use strict';

// Base de dados propria deste ficheiro.
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs');
process.env.AGENTE_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'agente-trab-test-'));

const test = require('node:test');
const assert = require('node:assert');

const db = require('../src/core/db');
const contactos = require('../src/modules/contactos');

const dbPasta = () => path.dirname(require('../src/core/config').dbPath);

test.after(() => db.closeDb());

/* ---------------- emails publicados nos sites ---------------- */

test('apanha o email que o sitio publica', () => {
  const html = `<a href="mailto:geral@empresa-exemplo.pt">Contacto</a>
    <p>Escreva para comercial@empresa-exemplo.pt</p>`;
  const emails = contactos.emailsDoHtml(html);
  assert.ok(emails.includes('geral@empresa-exemplo.pt'));
  assert.ok(emails.includes('comercial@empresa-exemplo.pt'));
});

test('ignora emails que nao servem para contacto', () => {
  assert.equal(contactos.emailServe('geral@empresa.pt'), true);
  assert.equal(contactos.emailServe('ficheiro@empresa.pt'), false);
  assert.equal(contactos.emailServe('icone@empresa.png'), false, 'uma imagem nao e um email');
  assert.equal(contactos.emailServe('alerta@sentry.io'), false);
  assert.equal(contactos.emailServe(null), false);
});

test('sem site nao ha o que procurar', async () => {
  const r = await contactos.procurarEmail(null);
  assert.equal(r.email, null);
  assert.equal(r.tentativas, 0);
});

test('um endereco invalido da nao e erro', async () => {
  const r = await contactos.procurarEmail('isto não é um endereço');
  assert.equal(r.email, null);
});

/* ---------------- lista de trabalho ---------------- */

async function semear() {
  const a = await db.upsertContacto({
    nome: 'Hotel da-station, Lda', setor: 'Hotelaria e turismos', telefone: '210000001',
    localidade: 'Vila Franca de Xira', origem_pesquisa: 'p1',
  });
  const b = await db.upsertContacto({
    nome: 'Oficina de Serral, Lda', setor: 'Construcao e obras', website: 'https://x.pt',
    origem_pesquisa: 'p1',
  });
  return { a, b };
}

test('a lista de trabalho traz primeiro quem tem telefone', async () => {
  await semear();
  const lista = await db.listaDeTrabalho({ limite: 10 });
  assert.ok(lista.length >= 2);
  assert.equal(lista[0].nome, 'Hotel da-station, Lda', 'o com telefone vai primeiro');
  assert.equal(lista[0].estado_contacto, null);
});

test('a lista filtra por sector, localidade e telefone', async () => {
  assert.equal((await db.listaDeTrabalho({ setor: 'Hotelaria e turismos' })).length, 1);
  assert.equal((await db.listaDeTrabalho({ localidade: 'Vila Franca' })).length, 1);
  assert.equal((await db.listaDeTrabalho({ soComTelefone: true })).length, 1);
});

test('marcar contacta conta e guarda a nota com a data', async () => {
  const { a } = await semear();
  await db.marcarContacto(a.id, 'nao atende', 'não estava');
  const r = await db.marcarContacto(a.id, 'email enviado', 'enviei a proposta');

  assert.equal(r.estado, 'email enviado');
  assert.equal(r.tentativas, 2, 'duas tentativas: uma chamada e um email');

  const linha = (await db.listaDeTrabalho({ limite: 50 })).find((c) => c.id === a.id);
  assert.ok(linha.notas.includes('não estava'));
  assert.ok(linha.notas.includes('enviei a proposta'));
  assert.ok(linha.ultimo_contacto, 'fica a data do último contacto');
});

test('uma empresa fechada sai da lista de trabalho', async () => {
  const { a } = await semear();
  await db.marcarContacto(a.id, 'fechado');
  const lista = await db.listaDeTrabalho({ limite: 50 });
  assert.ok(!lista.some((c) => c.id === a.id), 'não volta a aparecer para ligar');
});

test('estado de contacto desconhecido e recusado', async () => {
  const { a } = await semear();
  await assert.rejects(() => db.marcarContacto(a.id, 'inventado'), /Estado/);
});

test('o resumo conta o trabalho feito', async () => {
  await semear();
  const s = await db.estatisticasTrabalho();
  assert.ok(s.total >= 2);
  assert.ok(s.contactadas >= 1);
  assert.ok(s.porEstado);
});

/* ---------------- copia de seguranca ---------------- */

test('guarda uma copia e sabe onde esta', async () => {
  const { a } = await semear();
  const r = await db.guardarBackup();
  assert.ok(fs.existsSync(r.ficheiro), 'o ficheiro existe');

  const lista = await db.listarBackups();
  assert.ok(lista.some((b) => b.nome === r.nome));
  assert.ok(lista[0].bytes > 0, 'não é um ficheiro vazio');
  assert.ok(lista[0].quando, 'sabe quando foi feita');

  // A cópia tem de ter o que estava na base — é para isso que serve.
  const initSqlJs = require('sql.js');
  const SQL = await initSqlJs();
  const copia = new SQL.Database(fs.readFileSync(r.ficheiro));
  const n = copia.exec('SELECT COUNT(*) FROM contacto')[0].values[0][0];
  assert.ok(n > 0, 'a cópia tem empresas');
  assert.ok(a.id, 'a empresa existia');
});

test('so se repõe uma copia da pasta das copias', async () => {
  // Um caminho vindo do interface não pode apontar para o ficheiro a repor.
  assert.throws(() => db.restaurarBackup('/etc/passwd'), /pasta de segurança/);
  assert.throws(
    () => db.restaurarBackup(path.join(path.dirname(dbPasta()), '..', 'backups-antigas', 'x.db')),
    /pasta de segurança/,
  );
});

/* ---------------- aprender com o resultado ---------------- */

test('marcar uma oportunidade como ganho ou perdido', async () => {
  const base = { tipo: 'oferta', categoria: 'construcao', origem: 'RSS', score_prefilter: 80 };
  await db.upsertOportunidade({ ...base, titulo: 'Teste ganho', url: 'https://x.pt' });
  await db.upsertOportunidade({ ...base, titulo: 'Teste perdido', url: 'https://y.pt', score_prefilter: 70 });
  await db.upsertOportunidade({
    ...base, titulo: 'Teste hotel', url: 'https://z.pt', categoria: 'hotelaria',
  });

  const todas = await db.listarOportunidades({ limite: 50 });
  const porTitulo = (t) => todas.find((o) => o.titulo === t).id;

  await db.marcarResultado(porTitulo('Teste ganho'), 'ganho', 'fechei');
  await db.marcarResultado(porTitulo('Teste perdido'), 'perdido', 'não');
  await db.marcarResultado(porTitulo('Teste hotel'), 'ganho');

  const r = await db.resumoResultados();
  assert.equal(r.marcados, 3);
  assert.equal(r.ganhos, 2);
  assert.equal(r.perdidos, 1);

  // A categoria que deu ganho tem de vir primeiro: é o que o agente aprendeu.
  const construcao = r.porCategoria.find((c) => c.categoria === 'construcao');
  assert.equal(construcao.ganho, 1);
  assert.equal(construcao.perdido, 1);
  const hotelaria = r.porCategoria.find((c) => c.categoria === 'hotelaria');
  assert.equal(hotelaria.ganho, 1);
  assert.equal(r.porCategoria[0].categoria, 'hotelaria', 'a que mais ganhou vem primeiro');
  const rss = r.porOrigem.find((o) => o.origem === 'RSS');
  assert.equal(rss.ganho, 2);
  assert.equal(rss.perdido, 1);
});

test('resultado desconhecido e recusado', async () => {
  await assert.rejects(() => db.marcarResultado(1, 'talvez'), /Resultado/);
});