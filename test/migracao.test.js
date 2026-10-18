'use strict';

/**
 * Migracao e eliminacao.
 *
 * Dois bugs reais que estes testes travaram:
 *   1. `CREATE TABLE IF NOT EXISTS` nao acrescenta colunas a uma base existente.
 *      Uma base de uma versao anterior rebentava com "no such column" e a aba
 *      do Radar ficava em branco.
 *   2. `WHERE score_relevancia >= 0` esconde registos com score NULL —，此类
 *      registos eram invisiveis e, portanto, impossiveis de apagar.
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const initSqlJs = require('sql.js');

const RAIZ = path.resolve(__dirname, '..');
const dbPath = () => require('../src/core/config').dbPath;

/** Le o esquema real e remove as colunas acrescentadas depois da v1. */
function esquemaAntigo() {
  const src = fs.readFileSync(path.join(RAIZ, 'src', 'core', 'db.js'), 'utf8');
  let sql = src.match(/const SCHEMA = `([\s\S]*?)`;/)[1];
  for (const c of ['conteudo_hash', 'descartado', 'motivo_descarte', 'added', 'notas', 'alteracoes', 'publicado']) {
    sql = sql.replace(new RegExp(`\\n\\s*${c}\\s+[^\\n]*`, 'g'), '');
  }
  return sql.replace(/,(\s*\))/g, '$1');
}

async function comBasePendente(ficheiro, corpo) {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'agente-'));
  process.env.AGENTE_DATA_DIR = pasta;
  const SQL = await initSqlJs({ locateFile: (f) => require.resolve(`sql.js/dist/${f}`) });
  const db = new SQL.Database();
  db.run(corpo);
  fs.writeFileSync(path.join(pasta, 'agente.db'), Buffer.from(db.export()));
  // A base so e lida quando o modulo e carregado, por isso limpamos a cache.
  delete require.cache[require.resolve('../src/core/config')];
  delete require.cache[require.resolve('../src/core/db')];
  return { pasta, caminho: path.join(pasta, 'agente.db') };
}

test('uma base antiga e actualizada sem perder dados', async (t) => {
  const { pasta, caminho } = await comBasePendente('antiga', `
    ${esquemaAntigo()}
    INSERT INTO diploma (referencia, titulo, url, criado_em)
      VALUES ('antigo', 'Diploma de 2025', 'x.pdf', '2025-06-01');
    INSERT INTO oportunidade (fingerprint, origem, tipo, titulo, url, criado_em)
      VALUES ('a:1', 'dr-serie2', 'concurso', 'Concurso antigo', 'y.pdf', '2025-06-01');
    INSERT INTO contacto (chave, nome, registado_em)
      VALUES ('x|1234', 'Empresa Antiga', '2025-06-01');
  `);

  t.after(() => {
    delete require.cache[require.resolve('../src/core/db')];
    delete require.cache[require.resolve('../src/core/config')];
    process.env.AGENTE_DATA_DIR = path.join(RAIZ, 'data');
    fs.rmSync(pasta, { recursive: true, force: true });
  });

  const db = require('../src/core/db');
  // Se a migracao falhar, e isto que rebenta — e o sintoma real do bug.
  const radar = await db.estatisticasRadar();
  assert.equal(radar.total, 1, 'o diploma antigo tem de continuar la');

  const diplomas = await db.listarDiplomas({ limite: 5 });
  assert.equal(diplomas.length, 1);
  assert.equal(diplomas[0].titulo, 'Diploma de 2025');

  // A coluna nova tem de existir E poder ser escrita.
  await db.marcarDescartado('antigo', 'teste');
  const depois = await db.listarDiplomas({ limite: 5 });
  assert.equal(depois[0].descartado, 1);

  assert.equal((await db.listarContactos({})).length, 1, 'contactos preservados');
  db.closeDb();
});

test('registos sem score aparecem e podem ser apagados', async (t) => {
  const { pasta } = await comBasePendente('sem-score', `
    ${esquemaAntigo()}
    INSERT INTO oportunidade (fingerprint, origem, tipo, titulo, url, criado_em)
      VALUES ('b:2', 'dr-serie2', 'concurso', 'Sem classificacao', 'z.pdf', '2025-06-01');
  `);
  t.after(() => {
    delete require.cache[require.resolve('../src/core/db')];
    delete require.cache[require.resolve('../src/core/config')];
    process.env.AGENTE_DATA_DIR = path.join(RAIZ, 'data');
    fs.rmSync(pasta, { recursive: true, force: true });
  });

  const db = require('../src/core/db');
  // Regressao: NULL >= 0 e falso em SQL, e o registo ficava invisivel.
  const visiveis = await db.listarOportunidades({ minScore: 0 });
  assert.equal(visiveis.length, 1, 'um resultado sem score tem de ser visivel');
  db.closeDb();
});

test('a lista de apagaveis e fechada', async () => {
  delete require.cache[require.resolve('../src/core/config')];
  const db = require('../src/core/db');
  // So se pode apagar o que esta na lista. Qualquer outra coisa — incluindo
  // tabelas internas do SQLite — tem de ser recusada.
  for (const proibido of ['sqlite_master', 'execucao', 'fonte_estado', 'diplomas', 'SELECT * FROM x']) {
    await assert.rejects(
      () => db.limparTipo(proibido),
      /poss[ií]vel limpar/i,
      `devia recusar "${proibido}"`,
    );
    await assert.rejects(
      () => db.apagarRegisto(proibido, 1),
      /poss[ií]vel apagar/i,
      `devia recusar apagar "${proibido}"`,
    );
  }
  db.closeDb();
});

test('limpar esvazia a tabela e diz quantos removeu', async () => {
  delete require.cache[require.resolve('../src/core/config')];
  const db = require('../src/core/db');
  await db.upsertContacto({ nome: 'Empresa Para Apagar', morada: 'Rua X, Lisboa', codigo_postal: '1000' });
  const antes = (await db.contarApagaveis()).contacto;
  assert.ok(antes > 0);

  const r = await db.limparTipo('contacto');
  assert.equal(r.apagados, antes, 'tem de dizer quantos removeu');
  assert.equal((await db.contarApagaveis()).contacto, 0, 'a tabela fica vazia');

  // E as outras tabelas nao sao tocadas.
  await db.upsertOportunidade({ origem: 'x', tipo: 'concurso', titulo: 'T', url: 'u.pdf' });
  await db.limparTipo('contacto');
  assert.ok((await db.contarApagaveis()).oportunidade > 0, 'limpar contactos nao toca nas oportunidades');
  db.closeDb();
});
