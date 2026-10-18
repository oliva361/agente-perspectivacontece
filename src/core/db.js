'use strict';

const fs = require('node:fs');
const path = require('node:path');
const initSqlJs = require('sql.js');
const config = require('./config');

/**
 * As abas em que um tema e usado.
 *
 * O radar e sempre um: foi para a serie I que o tema nasceu, e e o unico sitio
 * onde um RSS permite vigiar. Noutras abas so entra se o utilizador disser que
 * sim — senao os termos de legislacao iam aparecer a filtrar nomes de empresa.
 */
const ABAS_CONHECIDAS = ['radar', 'empresas', 'espiao', 'leitor', 'lab'];

const SCHEMA = `
CREATE TABLE IF NOT EXISTS oportunidade (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  fingerprint       TEXT    NOT NULL UNIQUE,
  origem            TEXT    NOT NULL,
  tipo              TEXT    NOT NULL,          -- 'concurso' | 'legislacao' | 'apoio'
  referencia        TEXT,                      -- 'Anuncio de procedimento n.º 1234/2026'
  titulo            TEXT    NOT NULL,
  ementa            TEXT,
  entidade          TEXT,
  categoria         TEXT,                      -- 'contratacao' | 'legislacao' | 'apoio' | 'parceria'
  url               TEXT    NOT NULL,
  data_publicacao   TEXT,
  prazo             TEXT,                      -- ISO date quando deduzido
  valor_estimado    REAL,
  valor_texto       TEXT,
  score_prefilter   INTEGER,
  score_relevancia  INTEGER,
  potencial         TEXT,                      -- 'alto' | 'medio' | 'baixo'
  justificacao      TEXT,
  accao_sugerida    TEXT,
  termo_principal   TEXT,
  conteudo_hash     TEXT,                      -- mudanca no texto = reclassificar
  raw               TEXT,
  visto_em          TEXT,
  criado_em         TEXT    NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_op_score     ON oportunidade(score_relevancia DESC);
CREATE INDEX IF NOT EXISTS idx_op_categoria ON oportunidade(categoria);
CREATE INDEX IF NOT EXISTS idx_op_origem    ON oportunidade(origem);
CREATE INDEX IF NOT EXISTS idx_op_prazo     ON oportunidade(prazo);
CREATE INDEX IF NOT EXISTS idx_op_criado    ON oportunidade(criado_em DESC);

CREATE TABLE IF NOT EXISTS execucao (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  inicio         TEXT NOT NULL,
  fim            TEXT,
  estado         TEXT NOT NULL,       -- 'ok' | 'erro' | 'parcial'
  custo          REAL,
  tokens_entrada INTEGER,
  tokens_saida   INTEGER,
  resumo         TEXT
);

CREATE TABLE IF NOT EXISTS fonte_estado (
  nome        TEXT PRIMARY KEY,
  url         TEXT,
  ultima_ok   TEXT,
  ultimo_erro TEXT,
  itens_total INTEGER DEFAULT 0
);

/**
 * Carteira de empresas para captacao. E uma tabela separada das oportunidades:
 * aqui nao ha "relevancia" nem prazo — e uma lista de contactos que cresce a
 * cada pesquisa e nunca se duplica.
 */
CREATE TABLE IF NOT EXISTS contacto (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  chave          TEXT    NOT NULL UNIQUE,   -- nome normalizado + codigo postal
  nome           TEXT    NOT NULL,
  setor          TEXT,
  morada         TEXT,
  codigo_postal  TEXT,
  localidade     TEXT,
  telefone       TEXT,
  email          TEXT,
  website        TEXT,
  fonte          TEXT,
  fonte_url      TEXT,
  latitude       REAL,
  longitude      REAL,
  origem_pesquisa TEXT,                    -- qual pesquisa o trouxe
  seleccionado   INTEGER DEFAULT 0,        -- marcado para o Excel
  registado_em   TEXT    NOT NULL,
  visto_em       TEXT,
  notas          TEXT
);

CREATE INDEX IF NOT EXISTS idx_ct_chave   ON contacto(chave);
CREATE INDEX IF NOT EXISTS idx_ct_setor   ON contacto(setor);
CREATE INDEX IF NOT EXISTS idx_ct_local   ON contacto(localidade);
CREATE INDEX IF NOT EXISTS idx_ct_registo ON contacto(registado_em DESC);

/* ---- Radar legislativo ---- */

CREATE TABLE IF NOT EXISTS diploma (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  referencia    TEXT NOT NULL UNIQUE,
  titulo        TEXT NOT NULL,
  ementa        TEXT,
  url           TEXT NOT NULL,
  data_publicacao TEXT,
  topicos       TEXT,
  rotulos_topicos TEXT,
  published     INTEGER DEFAULT 1,      -- publicado mas nao analisado
  -- analise pela IA
  afeta_atividade INTEGER,
  motivo        TEXT,
  tipo_ato      TEXT,
  o_que_muda    TEXT,
  quem_afeta    TEXT,                   -- JSON array
  servicos_relacionados TEXT,           -- JSON array
  data_aplicacao TEXT,
  prazo_aplicacao TEXT,
  acao_recomendada TEXT,
  oportunidade_comercial TEXT,
  confianca     INTEGER,
  descartado    INTEGER DEFAULT 0,     -- publicado mas sem relacao com SST
  motivo_descarte TEXT,
  tem_erro      INTEGER DEFAULT 0,
  erro          TEXT,
  visto_em      TEXT,
  criado_em     TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_dp_publicado ON diploma(data_publicacao DESC);
CREATE INDEX IF NOT EXISTS idx_dp_afeta      ON diploma(afeta_atividade);
CREATE INDEX IF NOT EXISTS idx_dp_pendente   ON diploma(published);

/* ---- Topicos que o radar vigia (configuraveis) ---- */

CREATE TABLE IF NOT EXISTS topico_radar (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  nome      TEXT NOT NULL UNIQUE,
  termos    TEXT NOT NULL,              -- separados por virgula
  ativo     INTEGER DEFAULT 1,
  predefinido INTEGER DEFAULT 0,        -- veio com a aplicacao
  -- Em que abas o tema e usado. O radar usa todos; as outras abas so usam os
  -- temas que tenham a sua aba marcada. Vem do pedido de ter os mesmos temas
  -- manuais em todas as abas.
  abas      TEXT DEFAULT 'radar',
  criado_em TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_tr_ativo ON topico_radar(ativo);

/* ---- Legislacao de referencia de cada tema ---- */

CREATE TABLE IF NOT EXISTS legislacao_tema (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  topico      TEXT NOT NULL,
  referencia  TEXT NOT NULL,            -- "DL 50/2005"
  designacao  TEXT,                     -- o que o diploma regula
  url         TEXT,
  criado_em   TEXT NOT NULL,
  UNIQUE(topico, referencia)
);

CREATE INDEX IF NOT EXISTS idx_lt_topico ON legislacao_tema(topico);

/* ---- Espiao de concorrencia ---- */

CREATE TABLE IF NOT EXISTS concorrente (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  chave         TEXT NOT NULL UNIQUE,   -- dominio do site
  nome          TEXT NOT NULL,
  site          TEXT NOT NULL,
  added          TEXT,
  primeira_captura TEXT,
  ultima_captura  TEXT,
  notas         TEXT
);

CREATE TABLE IF NOT EXISTS captura (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  concorrente_id INTEGER NOT NULL,
  data          TEXT NOT NULL,
  titulo_pagina TEXT,
  descricao     TEXT,
  servicos      TEXT,                   -- JSON array
  palavras_chave TEXT,                  -- JSON array
  paginas       TEXT,                   -- JSON array de caminhos
  texto_resumo  TEXT,
  tamanho_html  INTEGER,
  alteracoes    TEXT                    -- JSON: o que mudou desde a captura anterior
);

CREATE INDEX IF NOT EXISTS idx_cap_conc   ON captura(concorrente_id, data DESC);

/* ---- Laboratorio de conteudos ---- */

CREATE TABLE IF NOT EXISTS conteudo (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  fonte         TEXT NOT NULL,          -- tema de origem
  tema          TEXT NOT NULL,
  formato       TEXT NOT NULL,          -- linkedin | curto | video | faq | comercial
  texto         TEXT NOT NULL,
  afirmacoes_sem_fonte TEXT,            -- JSON array
  publicado     INTEGER DEFAULT 0,
  criado_em     TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_ct2_tema    ON conteudo(tema);
CREATE INDEX IF NOT EXISTS idx_ct2_formato ON conteudo(formato);
CREATE INDEX IF NOT EXISTS idx_ct2_criado  ON conteudo(criado_em DESC);

/* ---- Documentos analisados pelo leitor ---- */

CREATE TABLE IF NOT EXISTS documento (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  nome          TEXT NOT NULL,
  caminho       TEXT,
  tamanho       INTEGER,
  paginas       INTEGER,
  tipo_documento TEXT,
  resumo        TEXT,
  analise       TEXT,                   -- JSON completo
  estado        TEXT NOT NULL,          -- ok | erro
  erro          TEXT,
  criado_em     TEXT NOT NULL
);
`;

let dbPromise = null;
let dbRef = null;
let dirty = false;
let flushTimer = null;

/**
 * Grava ao sair, mesmo com erro.
 *
 * O gravador normal usa um temporizador de 400 ms com unref, para nao prender o
 * processo. Sem isto, qualquer `process.exit()` por caminho de erro — um modulo
 * que lanca excecao, um ctrl+c — saia antes de o temporizador correr e
 * perdia-se tudo o que tinha sido escrito. Foi o que aconteceu numa
 * importacao de associados: 54 empresas escritas, nenhuma gravada.
 */
let hooked = false;
function hookedSaida() {
  if (hooked) return;
  hooked = true;
  const aoSair = () => {
    try {
      // Uma copia antes de sair. Tudo o que a aplicacao sabe esta num
      // ficheiro; se ele se estragar, a carteira vai com ele.
      if (dbRef) guardarBackup(dbRef);
    } catch (error) {
      // Sem copia, mas sem perder o que esta gravado.
    }
    try {
      closeDb();
    } catch (error) {
      // Nao ha nada a fazer a esta hora; perder-se-ia mais tempo.
    }
  };
  process.on('exit', aoSair);
  process.on('SIGINT', () => { aoSair(); process.exit(130); });
  process.on('SIGTERM', () => { aoSair(); process.exit(143); });
  process.on('uncaughtException', (erro) => {
    aoSair();
    console.error('[db] excecao nao tratada:', erro && erro.message);
    process.exit(1);
  });
}

function flush(db) {
  if (!db) return;
  const data = db.export();
  const tmp = `${config.dbPath}.tmp`;
  fs.writeFileSync(tmp, Buffer.from(data));
  fs.renameSync(tmp, config.dbPath);
  dirty = false;
}

function scheduleFlush(db) {
  dirty = true;
  if (flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    if (dirty) {
      try {
        flush(db);
      } catch (error) {
        console.error('[db] falha ao gravar:', error.message);
      }
    }
  }, 400);
  if (flushTimer.unref) flushTimer.unref();
}


/**
 * Migracoes.
 *
 * `CREATE TABLE IF NOT EXISTS` nao acrescenta colunas a uma tabela que ja
 * existe. Sem isto, uma base criada numa versao anterior fica com o esquema
 * antigo e qualquer consulta a uma coluna nova rebenta com
 * "no such column" — foi o que aconteceu com `descartado` no diploma.
 *
 * Declarar aqui todas as colunas acrescentadas depois da primeira versao
 * resolve a classe inteira do problema, para sempre.
 */
const COLUNAS_NOVAS = {
  oportunidade: { conteudo_hash: 'TEXT' },
  contacto: {
    notas: 'TEXT',
    seleccionado: 'INTEGER DEFAULT 0',
    // Lista de trabalho: o que ja foi feito e o que resta fazer.
    estado_contacto: 'TEXT',
    tentativas: 'INTEGER DEFAULT 0',
    ultimo_contacto: 'TEXT',
    email_verificado: 'TEXT',
  },
  diploma: { descartado: 'INTEGER DEFAULT 0', motivo_descarte: 'TEXT' },
  // O que aconteceu na realidad: e o unico sinal que diz se o agente serve.
  oportunidade: {
    conteudo_hash: 'TEXT',
    resultado: 'TEXT',
    resultado_nota: 'TEXT',
    resultado_em: 'TEXT',
  },
  topico_radar: { abas: "TEXT DEFAULT 'radar'" },
  concorrente: { added: 'TEXT', notas: 'TEXT' },
  captura: { alteracoes: 'TEXT' },
  conteudo: { publicado: 'INTEGER DEFAULT 0' },
};

function colunasDe(db, tabela) {
  const r = db.exec(`PRAGMA table_info(${tabela})`);
  return r.length ? r[0].values.map((f) => f[1]) : [];
}

function migrar(db) {
  // As chaves de COLUNAS_NOVAS e as colunas em SCHEMA tem de bater certo. Se
  // divergirem, a base abre com "no such column" em silencio ate uma consulta.
  for (const [tabela, colunas] of Object.entries(COLUNAS_NOVAS)) {
    if (!colunasDe(db, tabela).length) continue; // tabela ainda nao existe
    const existentes = colunasDe(db, tabela);
    for (const [nome, tipo] of Object.entries(colunas)) {
      if (existentes.includes(nome)) continue;
      db.run(`ALTER TABLE ${tabela} ADD COLUMN ${nome} ${tipo}`);
    }
  }
  db.run('CREATE INDEX IF NOT EXISTS idx_op_hash ON oportunidade(conteudo_hash)');
  db.run('CREATE INDEX IF NOT EXISTS idx_dp_afeta ON diploma(afeta_atividade)');
  db.run('CREATE INDEX IF NOT EXISTS idx_ct_origem ON contacto(origem_pesquisa)');
  db.run('CREATE INDEX IF NOT EXISTS idx_ct_estado ON contacto(estado_contacto)');
}

async function getDb() {
  if (!dbPromise) {
    dbPromise = (async () => {
      const SQL = await initSqlJs({
        // sql.js procura o .wasm ao lado do modulo; em app Electron empacotado
        // o caminho tem de ser resolvido explicitamente.
        locateFile: (file) => require.resolve(`sql.js/dist/${file}`),
      });
      let db;
      if (fs.existsSync(config.dbPath)) {
        db = new SQL.Database(fs.readFileSync(config.dbPath));
      } else {
        db = new SQL.Database();
      }
      db.run(SCHEMA);
      migrar(db);
      flush(db);
      dbRef = db;
      hookedSaida();
      return db;
    })();
  }
  return dbPromise;
}

/** Garante que nada se perde quando o processo termina. */
function closeDb() {
  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  if (dirty && dbRef) {
    try {
      flush(dbRef);
    } catch (error) {
      console.error('[db] falha ao gravar no fecho:', error.message);
    }
  }
}

/* ------------------------------------------------------------------ */
/* Execucao */
/* ------------------------------------------------------------------ */

async function startRun() {
  const db = await getDb();
  db.run('INSERT INTO execucao (inicio, estado) VALUES (?, ?)', [
    new Date().toISOString(),
    'ok',
  ]);
  scheduleFlush(db);
  const result = db.exec('SELECT last_insert_rowid() AS id');
  return result[0].values[0][0];
}

async function finishRun(runId, { estado = 'ok', custo = 0, entrada = 0, saida = 0, resumo = '' } = {}) {
  const db = await getDb();
  db.run('UPDATE execucao SET fim = ?, estado = ?, custo = ?, tokens_entrada = ?, tokens_saida = ?, resumo = ? WHERE id = ?', [
    new Date().toISOString(),
    estado,
    custo,
    entrada,
    saida,
    resumo,
    runId,
  ]);
  scheduleFlush(db);
}

/* ------------------------------------------------------------------ */
/* Oportunidades                                                       */
/* ------------------------------------------------------------------ */

function normalise(value) {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  return text.length ? text : null;
}

/**
 * Dedupe por fingerprint: mesma referencia oficial em execucoes diferentes
 * nunca deve criar duas linhas.
 */
function fingerprintFor(item) {
  const base = normalise(item.referencia) || normalise(item.titulo) || '';
  return `${item.origem}:${base.toLowerCase().replace(/\s+/g, ' ').trim()}`;
}

/**
 * Resumo do texto que alimenta o modelo. Se nao mudar, o veredicto da IA
 * continua valido — e nao vale a pena pagar para o pedir de novo.
 */
const crypto = require('node:crypto');

function conteudoHash(item) {
  return crypto
    .createHash('sha256')
    .update(
      [item.titulo || '', item.ementa || '', item.entidade || '', item.data_publicacao || '']
        .join('\u0000')
        .normalize('NFC'),
    )
    .digest('hex')
    .slice(0, 32);
}

/**
 * Itens cujo texto e o mesmo do que ja foi classificado, com veredicto.
 * E isto que evita gastar 4 minutos a rejulgar o mesmo anuncio todos os dias.
 */
async function hashesJaClassificados() {
  const db = await getDb();
  const result = db.exec(
    `SELECT conteudo_hash FROM oportunidade
      WHERE score_relevancia IS NOT NULL AND conteudo_hash IS NOT NULL`,
  );
  if (!result.length) return new Set();
  return new Set(result[0].values.map((r) => r[0]));
}

async function upsertOportunidade(item) {
  const db = await getDb();
  const now = new Date().toISOString();
  const fingerprint = fingerprintFor(item);
  const existing = db.exec(
    'SELECT id FROM oportunidade WHERE fingerprint = ? LIMIT 1',
    [fingerprint],
  );

  if (existing.length && existing[0].values.length) {
    const id = existing[0].values[0][0];
    db.run(
      `UPDATE oportunidade
          SET score_prefilter = ?, titulo = ?, ementa = ?, url = ?,
              conteudo_hash = ?, raw = ?, visto_em = ?
        WHERE id = ?`,
      [
        item.score_prefilter ?? null,
        item.titulo,
        normalise(item.ementa),
        item.url,
        conteudoHash(item),
        item.raw ? JSON.stringify(item.raw) : null,
        now,
        id,
      ],
    );
    scheduleFlush(db);
    return { id, criado: false };
  }

  db.run(
    `INSERT INTO oportunidade
      (fingerprint, origem, tipo, referencia, titulo, ementa, entidade, categoria, url,
       data_publicacao, prazo, valor_estimado, valor_texto, score_prefilter,
       potencial, termo_principal, conteudo_hash, raw, visto_em, criado_em)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [
      fingerprint,
      item.origem,
      item.tipo,
      normalise(item.referencia),
      item.titulo,
      normalise(item.ementa),
      normalise(item.entidade),
      item.categoria ?? null,
      item.url,
      normalise(item.data_publicacao),
      normalise(item.prazo),
      Number.isFinite(item.valor_estimado) ? item.valor_estimado : null,
      normalise(item.valor_texto),
      item.score_prefilter ?? null,
      item.potencial ?? null,
      normalise(item.termo_principal),
      conteudoHash(item),
      item.raw ? JSON.stringify(item.raw) : null,
      now,
      now,
    ],
  );
  scheduleFlush(db);

  const inserted = db.exec('SELECT last_insert_rowid() AS id');
  return { id: inserted[0].values[0][0], criado: true };
}

async function aplicarClassificacao(id, classificacao) {
  const db = await getDb();
  db.run(
    `UPDATE oportunidade
        SET score_relevancia = ?, potencial = ?, justificacao = ?, accao_sugerida = ?,
            prazo = COALESCE(?, prazo),
            valor_estimado = COALESCE(?, valor_estimado),
            valor_texto = COALESCE(?, valor_texto),
            entidade = COALESCE(?, entidade)
      WHERE id = ?`,
    [
      classificacao.score ?? null,
      classificacao.potencial ?? null,
      normalise(classificacao.justificacao),
      normalise(classificacao.accao_sugerida),
      normalise(classificacao.prazo),
      Number.isFinite(classificacao.valor_estimado) ? classificacao.valor_estimado : null,
      normalise(classificacao.valor_texto),
      normalise(classificacao.entidade),
      id,
    ],
  );
  scheduleFlush(db);
}

async function listarOportunidades({
  minScore = 0,
  categoria = null,
  origem = null,
  potencial = null,
  recherche = null,
  limite = 300,
} = {}) {
  const db = await getDb();
  // NULL >= 0 e falso em SQL: sem este COALESCE, um resultado guardado mas
  // nunca classificado ficava invisivel — e impossivel de apagar.
  const where = ['COALESCE(score_relevancia, 0) >= ?'];
  const params = [minScore];

  if (categoria) {
    where.push('categoria = ?');
    params.push(categoria);
  }
  if (origem) {
    where.push('origem = ?');
    params.push(origem);
  }
  if (potencial) {
    where.push('potencial = ?');
    params.push(potencial);
  }
  if (recherche) {
    where.push('(titulo LIKE ? OR ementa LIKE ? OR entidade LIKE ? OR justificacao LIKE ?)');
    const like = `%${recherche}%`;
    params.push(like, like, like, like);
  }
  params.push(limite);

  const sql = `SELECT * FROM oportunidade WHERE ${where.join(' AND ')}
               ORDER BY score_relevancia DESC, criado_em DESC LIMIT ?`;
  const result = db.exec(sql, params);
  if (!result.length) return [];

  const columns = result[0].columns;
  return result[0].values.map((row) => {
    const obj = {};
    columns.forEach((col, i) => {
      obj[col] = row[i];
    });
    return obj;
  });
}

async function contarPorCategoria() {
  const db = await getDb();
  const result = db.exec(
    `SELECT categoria, COUNT(*) AS total FROM oportunidade
      WHERE score_relevancia >= 45 GROUP BY categoria ORDER BY total DESC`,
  );
  if (!result.length) return [];
  return result[0].values.map((row) => ({
    categoria: row[0] || 'sem_categoria',
    total: row[1],
  }));
}

async function estatisticas() {
  const db = await getDb();
  const sql = (q) => {
    const r = db.exec(q);
    return r.length ? r[0].values[0][0] : 0;
  };
  return {
    total: sql('SELECT COUNT(*) FROM oportunidade'),
    oportunidades: sql('SELECT COUNT(*) FROM oportunidade WHERE score_relevancia >= 45'),
    alto: sql("SELECT COUNT(*) FROM oportunidade WHERE potencial = 'alto'"),
    semPrazo: sql(
      "SELECT COUNT(*) FROM oportunidade WHERE potencial IN ('alto','medio') AND prazo IS NULL",
    ),
    ultimaExecucao: (() => {
      const r = db.exec('SELECT inicio FROM execucao ORDER BY id DESC LIMIT 1');
      return r.length && r[0].values.length ? r[0].values[0][0] : null;
    })(),
  };
}

async function definirEstadoFonte(nome, { url, ok, erro, itens = 0 }) {
  const db = await getDb();
  const now = new Date().toISOString();
  db.run(
    `INSERT INTO fonte_estado (nome, url, ultima_ok, ultimo_erro, itens_total)
     VALUES (?,?,?,?,?)
     ON CONFLICT(nome) DO UPDATE SET
       url = excluded.url,
       ultima_ok = COALESCE(excluded.ultima_ok, fonte_estado.ultima_ok),
       ultimo_erro = excluded.ultimo_erro,
       itens_total = fonte_estado.itens_total + excluded.itens_total`,
    [nome, url || null, ok ? now : null, erro || null, itens],
  );
  scheduleFlush(db);
}

async function estadoFontes() {
  const db = await getDb();
  const result = db.exec('SELECT nome, url, ultima_ok, ultimo_erro, itens_total FROM fonte_estado ORDER BY nome');
  if (!result.length) return [];
  const columns = result[0].columns;
  return result[0].values.map((row) => {
    const obj = {};
    columns.forEach((col, i) => {
      obj[col] = row[i];
    });
    return obj;
  });
}

/* ------------------------------------------------------------------ */
/* Carteira de empresas para captacao                                  */
/* ------------------------------------------------------------------ */

const ESTADOS_CONTACTO = [
  'a ligar', 'nao atende', 'email enviado', 'proposta enviada',
  'interessado', 'nao interessado', 'fechado',
];

/** Grava o email encontrado no site e o sitio onde foi lido. */
async function guardarEmailEncontrado(id, email, onde) {
  const db = await getDb();
  db.run(
    'UPDATE contacto SET email = ?, email_verificado = ?, visto_em = ? WHERE id = ?',
    [normalise(email), normalise(onde), new Date().toISOString(), Number(id)],
  );
  scheduleFlush(db);
  return { id: Number(id), email, onde };
}

/**
 * A lista de trabalho: quem ligar hoje.
 *
 * Um filtro, não um sistema. "Empresas de hotelaria em Vila Franca de Xira
 * com telefone, em que ainda não liguei" é a pergunta que se faz todas as
 * manhãs — e que a carteira acumulada não responde sozinha.
 */
async function listaDeTrabalho({ setor = null, localidade = null, limite = 50, soComTelefone = false } = {}) {
  const db = await getDb();
  const where = ["(estado_contacto IS NULL OR estado_contacto NOT IN ('fechado','nao interessado'))"];
  const params = [];

  if (setor) { where.push('setor = ?'); params.push(setor); }
  if (localidade) { where.push('localidade LIKE ?'); params.push(`%${localidade}%`); }
  if (soComTelefone) where.push("telefone IS NOT NULL AND telefone != ''");

  params.push(limite);
  const r = db.exec(
    `SELECT * FROM contacto WHERE ${where.join(' AND ')}
     ORDER BY (telefone IS NULL OR telefone = ''), tentativas ASC, nome LIMIT ?`,
    params,
  );
  return linhas(r);
}

async function marcarContacto(id, estado, nota) {
  if (estado && !ESTADOS_CONTACTO.includes(estado)) {
    throw new Error(`Estado desconhecido: ${estado}`);
  }
  const db = await getDb();
  const agora = new Date().toISOString();
  const r = db.exec('SELECT tentativas, notas FROM contacto WHERE id = ?', [Number(id)]);
  const antigo = r.length && r[0].values.length ? { tentativas: r[0].values[0][0], notas: r[0].values[0][1] } : {};
  // As tentativas contam Contactos, não anotações: escrever uma nota não é
  // ligar a alguém outra vez.
  const tentativas = estado ? (antigo.tentativas || 0) + 1 : (antigo.tentativas || 0);
  const notas = nota
    ? [antigo.notas, `${new Date().toISOString().slice(0, 10)} — ${estado}: ${nota}`]
      .filter(Boolean).join('\n')
    : antigo.notas || null;

  db.run(
    'UPDATE contacto SET estado_contacto = ?, tentativas = ?, ultimo_contacto = ?, notas = ? WHERE id = ?',
    [estado || null, tentativas, estado ? agora : null, notas, Number(id)],
  );
  scheduleFlush(db);
  return { id: Number(id), estado, tentativas };
}

async function estatisticasTrabalho() {
  const db = await getDb();
  const um = (q) => {
    const r = db.exec(q);
    return r.length && r[0].values.length ? r[0].values[0][0] : 0;
  };
  const porEstado = {};
  for (const linha of linhas(db.exec(
    "SELECT COALESCE(estado_contacto, 'ainda nao contactada') AS estado, COUNT(*) AS total "
    + 'FROM contacto GROUP BY estado',
  ))) porEstado[linha.estado] = linha.total;

  return {
    total: um('SELECT COUNT(*) FROM contacto'),
    contactadas: um("SELECT COUNT(*) FROM contacto WHERE estado_contacto IS NOT NULL"),
    hoje: um("SELECT COUNT(*) FROM contacto WHERE ultimo_contacto >= date('now')"),
    porEmailSemTelefone: um("SELECT COUNT(*) FROM contacto WHERE email IS NOT NULL AND (telefone IS NULL OR telefone = '')"),
    porEstado,
  };
}

/* ---------------- copia de seguranca ---------------- */

/**
 * Tudo o que a aplicacao sabe esta num ficheiro. Se o ficheiro se corromper,
 * a carteira e o historico vao com ele.
 *
 * A copia e um ficheiro inteiro, nao um exportacao: e o que permite
 * restaurar tal como estava.
 */
const PASTA_BACKUPS = 'backups';
const MAX_BACKUPS = 12;

function pastaBackups() {
  const path = require('node:path');
  return path.join(config.dataDir, PASTA_BACKUPS);
}

function marcaTempo() {
  return new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 13);
}

/**
 * Guarda uma copia. `db` e o que esta em memoria; com `null` copia o ficheiro
 * ja gravado (util para fazer antes de uma operacao arriscada).
 */
async function guardarBackup(db = null) {
  const fs = require('node:fs');
  const path = require('node:path');
  const pasta = pastaBackups();
  fs.mkdirSync(pasta, { recursive: true });

  const destino = path.join(pasta, `agente-${marcaTempo()}.db`);
  // Exporta a base que esta em memoria. Copiar o ficheiro do disco seria
  // copiar uma versao possivelmente mais velha, se ainda nao tivesse sido gravada.
  try {
    const viva = db || await getDb();
    fs.writeFileSync(destino, Buffer.from(viva.export()));
  } catch {
    fs.copyFileSync(config.dbPath, destino);
  }

  // Rotação: as cópias antigas saem. Uma pasta com 200 backups não ajuda ninguém.
  const existentes = fs.readdirSync(pasta)
    .filter((f) => f.startsWith('agente-') && f.endsWith('.db'))
    .sort()
    .reverse();
  for (const velho of existentes.slice(MAX_BACKUPS)) {
    try { fs.unlinkSync(path.join(pasta, velho)); } catch { /* já não existe */ }
  }
  return { ficheiro: destino, nome: path.basename(destino) };
}

function listarBackups() {
  const fs = require('node:fs');
  const path = require('node:path');
  const pasta = pastaBackups();
  if (!fs.existsSync(pasta)) return [];
  return fs.readdirSync(pasta)
    .filter((f) => f.startsWith('agente-') && f.endsWith('.db'))
    .map((f) => {
      const st = fs.statSync(path.join(pasta, f));
      return { nome: f, caminho: path.join(pasta, f), bytes: st.size, quando: st.mtime.toISOString() };
    })
    .sort((a, b) => (a.quando < b.quando ? 1 : -1));
}

/**
 * Repõe uma copia sobre o ficheiro.
 *
 * A base esta em memoria enquanto a aplicacao corre, por isso a reposicao só
 * fica visivel ao arrancar de novo — e e por isso que devolve um aviso em vez
 * de fingir que ja esta feito.
 */
function restaurarBackup(caminho) {
  const fs = require('node:fs');
  const path = require('node:path');
  const pasta = pastaBackups();
  const alvo = path.resolve(String(caminho || ''));
  // Só se repõe o que esta na pasta das copias: um caminho vindo do
  // interface nao pode apontar para o ficheiro que se está a tentar repor.
  // So da para repor o que esta mesmo na pasta. Com o separador a mais no
  // fim, "../backups-antigas/x.db" tambem e recusado.
  const dentro = path.resolve(pasta) + path.sep;
  if (!path.resolve(alvo).startsWith(dentro)) {
    throw new Error('Essa cópia não está na pasta de segurança.');
  }

  closeDb();
  // Uma ultima rede: a copia de agora mesmo, para não se perder o que havia.
  try { fs.copyFileSync(config.dbPath, `${config.dbPath}.antes-de-repor`); } catch { /* primeiro arranque */ }
  fs.copyFileSync(alvo, config.dbPath);
  return { reposto: path.basename(alvo), aviso: 'A base foi reposta. Fecha e abre a aplicação para a ver.' };
}

/* ---------------- o que aconteceu, para o agente aprender ---------------- */

const RESULTADOS = ['ganho', 'perdido', 'a avaliar'];

async function marcarResultado(id, resultado, nota) {
  if (!RESULTADOS.includes(resultado)) throw new Error(`Resultado desconhecido: ${resultado}`);
  const db = await getDb();
  db.run(
    'UPDATE oportunidade SET resultado = ?, resultado_nota = ?, resultado_em = ? WHERE id = ?',
    [resultado, normalise(nota), new Date().toISOString(), Number(id)],
  );
  scheduleFlush(db);
  return { id: Number(id), resultado };
}

/**
 * O que o agente aprendeu: quais as categorias e as fontes que deram
 * resultado, e quais custaram tempo sem dar nada.
 */
async function resumoResultados() {
  const db = await getDb();
  const porCategoria = [];
  for (const linha of linhas(db.exec(
    `SELECT categoria, resultado, COUNT(*) AS total FROM oportunidade
     WHERE resultado IS NOT NULL GROUP BY categoria, resultado`,
  ))) {
    const achado = porCategoria.find((c) => c.categoria === linha.categoria);
    if (achado) achado[linha.resultado] = linha.total;
    else porCategoria.push({ categoria: linha.categoria, [linha.resultado]: linha.total });
  }

  const porOrigem = [];
  for (const linha of linhas(db.exec(
    `SELECT origem, resultado, COUNT(*) AS total FROM oportunidade
     WHERE resultado IS NOT NULL GROUP BY origem, resultado`,
  ))) {
    const achado = porOrigem.find((c) => c.origem === linha.origem);
    if (achado) achado[linha.resultado] = linha.total;
    else porOrigem.push({ origem: linha.origem, [linha.resultado]: linha.total });
  }

  const um = (q) => {
    const r = db.exec(q);
    return r.length && r[0].values.length ? r[0].values[0][0] : 0;
  };

  // Mais ganhos primeiro; a empate, a que melhor responde. Uma categoria com
  // 1 ganho e 2 perdidos e pior do que uma com 1 ganho e 0.
  const porResposta = (a, b) => {
    if ((b.ganho || 0) !== (a.ganho || 0)) return (b.ganho || 0) - (a.ganho || 0);
    const tx = (c) => {
      const total = (c.ganho || 0) + (c.perdido || 0);
      return total ? (c.ganho || 0) / total : 0;
    };
    return tx(b) - tx(a);
  };

  return {
    marcados: um('SELECT COUNT(*) FROM oportunidade WHERE resultado IS NOT NULL'),
    ganhos: um("SELECT COUNT(*) FROM oportunidade WHERE resultado = 'ganho'"),
    perdidos: um("SELECT COUNT(*) FROM oportunidade WHERE resultado = 'perdido'"),
    porCategoria: porCategoria.sort(porResposta),
    porOrigem: porOrigem.sort(porResposta),
  };
}

/* ------------------------------------------------------------------ */
/* Carteira de empresas para captacao                                  */
/* ------------------------------------------------------------------ */

/** "Hotel Travel Park, Lda." e "hotel travel park lda" sao a mesma empresa. */
function chaveContacto(normalizado) {
  return `${normalizarNome(normalizado.nome)}|${
    String(normalizado.codigo_postal || '').replace(/\D/g, '').slice(0, 4)}`;
}

/**
 * O nome de uma empresa sem formas juridicas, acentos ou pontuacao.
 *
 * E o que decide se duas linhas sao a mesma empresa. "AMBIGROUP, SGPS, S.A" e
 * "Ambigroup" tem de dar a mesma coisa, senao a mesma empresa entra na carteira
 * uma vez por cada associacao de onde veio.
 */
function normalizarNome(nome) {
  return String(nome || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\b(lda|lda\.|unipessoal|unipessoal lda|limitada|sociedade|comercial|comercial s\.a\.?)\b/g, ' ')
    .replace(/\b(s\.?a\.?|s\.?a\.?e\.?p\.?|e\.?p\.?|i\.?p\.?e\.?|c\.?r\.?c\.?l\.?|s\.?g\.?p\.?s\.?|sgps|group|grupo|holding)\b/g, ' ')
    .replace(/[.,;:'"()[\]]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Regra de preenchimento: um contacto novo sobrepõe o anterior se trouxer
 * melhor informacao (email, telefone, website), nunca apaga o que ja existe.
 */
function escolherMelhor(novo, antigo) {
  const escolhido = { ...antigo };
  for (const campo of ['setor', 'morada', 'codigo_postal', 'localidade', 'telefone', 'email', 'website']) {
    if (novo[campo] && !antigo[campo]) escolhido[campo] = novo[campo];
  }
  // Email novo e sempre preferido a um email vazio ou igual.
  if (novo.email && novo.email !== antigo.email) escolhido.email = novo.email;
  return escolhido;
}

/**
 * Grava um contacto, sem duplicar.
 *
 * `porNome` e para as importações de associações: ai a mesma empresa aparece
 * muitas vezes com a grafia e o código postal diferentes, e o que se quer é uma
 * linha por empresa e não uma por filial. Com a flag, um contacto cujo nome
 * normalizado já existe entra como actualização em vez de nova linha.
 */
async function upsertContacto(item, { porNome = false } = {}) {
  const db = await getDb();
  const now = new Date().toISOString();
  const nomeBase = normalizarNome(item.nome);

  let existentes = [];
  let chave;
  if (porNome && nomeBase) {
    // Nome primeiro: é o que impede a mesma empresa de entrar cinco vezes
    // vinda de cinco associações diferentes.
    const r = db.exec(
      `SELECT * FROM contacto WHERE chave LIKE ? ESCAPE '\\'
       ORDER BY (codigo_postal IS NULL OR codigo_postal = '') LIMIT 1`,
      [`${nomeBase.replace(/[\\%_]/g, (c) => `\\${c}`)}|%`],
    );
    if (r.length && r[0].values.length) {
      existentes = r;
      chave = r[0].values[0][r[0].columns.indexOf('chave')];
    }
  }

  if (!existentes.length) {
    chave = chaveContacto(item);
    const r = db.exec('SELECT * FROM contacto WHERE chave = ? LIMIT 1', [chave]);
    if (r.length && r[0].values.length) existentes = r;
  }

  if (existentes.length) {
    const colunas = existentes[0].columns;
    const antigo = {};
    colunas.forEach((c, i) => { antigo[c] = existentes[0].values[0][i]; });
    const fundido = escolherMelhor(item, antigo);

    db.run(
      `UPDATE contacto SET setor = ?, morada = ?, codigo_postal = ?, localidade = ?,
              telefone = ?, email = ?, website = ?, latitude = ?, longitude = ?,
              origem_pesquisa = ?, visto_em = ?
       WHERE chave = ?`,
      [
        fundido.setor, fundido.morada, fundido.codigo_postal, fundido.localidade,
        fundido.telefone, fundido.email, fundido.website,
        // `?? null` no fim: sem isto, uma ficha sem coordenadas gravava
        // "undefined" e o sql.js rebentava ao actualizar.
        item.latitude ?? antigo.latitude ?? null,
        item.longitude ?? antigo.longitude ?? null,
        // A origem aponta para onde se conhece melhor esta empresa. Nao se
        // troca a origem de uma ficha que ja tem email e telefone.
        item.email || item.telefone
          ? (item.origem_pesquisa ?? antigo.origem_pesquisa)
          : antigo.origem_pesquisa || item.origem_pesquisa,
        now, chave,
      ],
    );
    scheduleFlush(db);
    // O id vem da linha que se actualizou. Antes vinha de uma variavel que nao
    // existia neste ramo: rebentava com "id is not defined" sempre que a
    // empresa ja estava na carteira — ou seja, na segunda pesquisa em diante.
    return {
      id: antigo.id,
      chave,
      novo: false,
      repetido: Boolean(porNome),
      actualizado: fundido.email !== antigo.email || fundido.telefone !== antigo.telefone,
    };
  }

  db.run(
    `INSERT INTO contacto
      (chave, nome, setor, morada, codigo_postal, localidade, telefone, email, website,
       fonte, fonte_url, latitude, longitude, origem_pesquisa, registado_em, visto_em)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [
      chave,
      normalise(item.nome),
      normalise(item.setor),
      normalise(item.morada),
      normalise(item.codigo_postal),
      normalise(item.localidade),
      normalise(item.telefone),
      normalise(item.email),
      normalise(item.website),
      normalise(item.fonte),
      normalise(item.fonte_url),
      Number.isFinite(item.latitude) ? item.latitude : null,
      Number.isFinite(item.longitude) ? item.longitude : null,
      normalise(item.origem_pesquisa),
      now,
      now,
    ],
  );
  scheduleFlush(db);
  const inserido = db.exec('SELECT last_insert_rowid() AS id');
  return { id: inserido[0].values[0][0], chave, novo: true, actualizado: false };
}

async function listarContactos({ setor = null, pesquisa = null, origem = null, limite = 2000 } = {}) {
  const db = await getDb();
  const where = [];
  const params = [];

  if (setor) { where.push('setor = ?'); params.push(setor); }
  // A origem e a pesquisa que trouxe a empresa. Sem este filtro, a lista
  // mostrava a carteira inteira — ou seja, empresas de outros concelhos, e
  // parecia que a busca pelo concelho tinha errado.
  if (origem) { where.push('origem_pesquisa = ?'); params.push(origem); }
  if (pesquisa) {
    where.push('(nome LIKE ? OR localidade LIKE ? OR email LIKE ? OR morada LIKE ?)');
    const like = `%${pesquisa}%`;
    params.push(like, like, like, like);
  }
  params.push(limite);

  const sql = `SELECT * FROM contacto ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
               ORDER BY nome LIMIT ?`;
  const result = db.exec(sql, params);
  if (!result.length) return [];
  const colunas = result[0].columns;
  return result[0].values.map((linha) => {
    const obj = {};
    colunas.forEach((c, i) => { obj[c] = linha[i]; });
    return obj;
  });
}

/**
 * As pesquisas ja feitas, com o numero de empresas de cada uma.
 * E o que permite escolher "so as de Vila Franca de Xira" em vez de andar a
 * ler a carteira toda.
 */
async function origensContactos() {
  const db = await getDb();
  const r = db.exec(
    `SELECT origem_pesquisa, COUNT(*) AS total FROM contacto
     WHERE origem_pesquisa IS NOT NULL AND origem_pesquisa != ''
     GROUP BY origem_pesquisa ORDER BY total DESC, origem_pesquisa COLLATE NOCASE`,
  );
  return linhas(r);
}

async function estatisticasContactos() {
  const db = await getDb();
  const um = (q) => {
    const r = db.exec(q);
    return r.length ? r[0].values[0][0] : 0;
  };
  return {
    total: um('SELECT COUNT(*) FROM contacto'),
    comEmail: um('SELECT COUNT(*) FROM contacto WHERE email IS NOT NULL'),
    comTelefone: um('SELECT COUNT(*) FROM contacto WHERE telefone IS NOT NULL'),
    comWebsite: um('SELECT COUNT(*) FROM contacto WHERE website IS NOT NULL'),
    porSetor: (() => {
      const r = db.exec('SELECT setor, COUNT(*) FROM contacto GROUP BY setor ORDER BY COUNT(*) DESC');
      return r.length ? r[0].values.map((v) => ({ setor: v[0] || 'sem sector', total: v[1] })) : [];
    })(),
  };
}

module.exports = {
  getDb,
  closeDb,
  flush,
  startRun,
  finishRun,
  upsertOportunidade,
  aplicarClassificacao,
  listarOportunidades,
  contarPorCategoria,
  estatisticas,
  definirEstadoFonte,
  estadoFontes,
  fingerprintFor,
  conteudoHash,
  hashesJaClassificados,
  upsertContacto,
  guardarEmailEncontrado,
  listaDeTrabalho,
  marcarContacto,
  estatisticasTrabalho,
  ESTADOS_CONTACTO,
  guardarBackup,
  listarBackups,
  restaurarBackup,
  pastaBackups,
  marcarResultado,
  resumoResultados,
  RESULTADOS,
  listarContactos,
  origensContactos,
  estatisticasContactos,
  referenciasLegislacaoConhecidas,
  guardarDiploma,
  marcarDescartado,
  aplicarAnaliseDiploma,
  listarDiplomas,
  estatisticasRadar,
  upsertConcorrente,
  guardarCaptura,
  listarConcorrentes,
  listarCapturas,
  guardarConteudo,
  listarConteudos,
  topicosPublicados,
  guardarDocumento,
  listarDocumentos,
  contarApagaveis,
  apagarRegisto,
  limparTipo,
  listarTopicosRadar,
  guardarTopicoRadar,
  alternarTopicoRadar,
  seleccionarContactos,
  contactosSeleccionados,
  contactarSeleccionados,
  apagarTopicoRadar,
  semearTopicosPadrao,
  topicosDaAba,
  guardarLegislacaoTema,
  listarLegislacaoTema,
  apagarLegislacaoTema,
  ABAS_CONHECIDAS,
};
/* ------------------------------------------------------------------ */
/* Radar legislativo                                                    */
/* ------------------------------------------------------------------ */

async function referenciasLegislacaoConhecidas() {
  const db = await getDb();
  const r = db.exec('SELECT referencia FROM diploma');
  return new Set(r.length ? r[0].values.map((v) => v[0]) : []);
}

async function guardarDiploma(d) {
  const db = await getDb();
  const agora = new Date().toISOString();
  const existentes = db.exec('SELECT id FROM diploma WHERE referencia = ? LIMIT 1', [d.referencia]);
  if (existentes.length && existentes[0].values.length) {
    db.run(
      `UPDATE diploma SET titulo = ?, ementa = ?, url = ?, data_publicacao = ?,
              topicos = ?, rotulos_topicos = ?, visto_em = ? WHERE referencia = ?`,
      [d.titulo, d.ementa, d.url, d.data_publicacao,
        JSON.stringify(d.topicos || []), JSON.stringify(d.rotulos_topicos || []), agora, d.referencia],
    );
  } else {
    db.run(
      `INSERT INTO diploma (referencia, titulo, ementa, url, data_publicacao, topicos,
                            rotulos_topicos, published, criado_em, visto_em)
       VALUES (?,?,?,?,?,?,?,1,?,?)`,
      [d.referencia, d.titulo, d.ementa, d.url, d.data_publicacao,
        JSON.stringify(d.topicos || []), JSON.stringify(d.rotulos_topicos || []), agora, agora],
    );
  }
  scheduleFlush(db);
}

async function marcarDescartado(referencia, motivo) {
  const db = await getDb();
  db.run(
    'UPDATE diploma SET descartado = 1, motivo_descarte = ? WHERE referencia = ?',
    [motivo, referencia],
  );
  scheduleFlush(db);
}

async function aplicarAnaliseDiploma(referencia, a) {
  const db = await getDb();
  db.run(
    `UPDATE diploma SET published = 0, afeta_atividade = ?, motivo = ?, tipo_ato = ?,
            o_que_muda = ?, quem_afeta = ?, servicos_relacionados = ?, data_aplicacao = ?,
            prazo_aplicacao = ?, acao_recomendada = ?, oportunidade_comercial = ?,
            confianca = ?, tem_erro = ?, erro = ?, visto_em = ?
     WHERE referencia = ?`,
    [a.afeta_atividade ? 1 : 0, a.motivo, a.tipo_ato, a.o_que_muda,
      JSON.stringify(a.quem_afeta || []), JSON.stringify(a.servicos_relacionados || []),
      a.data_aplicacao, a.prazo_aplicacao, a.acao_recomendada, a.oportunidade_comercial,
      a.confianca, a.tem_erro ? 1 : 0, a.erro, new Date().toISOString(), referencia],
  );
  scheduleFlush(db);
}

function linhas(result) {
  if (!result.length) return [];
  const cols = result[0].columns;
  return result[0].values.map((linha) => {
    const o = {};
    cols.forEach((c, i) => { o[c] = linha[i]; });
    return o;
  });
}

async function listarDiplomas({ soAnalisados = false, soAfecta = false, topico = null, limite = 100 } = {}) {
  const db = await getDb();
  const where = [];
  const params = [];
  if (soAnalisados) where.push('published = 0');
  if (soAfecta) where.push('afeta_atividade = 1');
  if (topico) { where.push('topicos LIKE ?'); params.push(`%${topico}%`); }
  params.push(limite);

  return linhas(db.exec(
    `SELECT * FROM diploma ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
     ORDER BY data_publicacao DESC, id DESC LIMIT ?`, params,
  )).map((d) => ({
    ...d,
    topicos: d.topicos ? JSON.parse(d.topicos) : [],
    rotulos_topicos: d.rotulos_topicos ? JSON.parse(d.rotulos_topicos) : [],
    quem_afeta: d.quem_afeta ? JSON.parse(d.quem_afeta) : [],
    servicos_relacionados: d.servicos_relacionados ? JSON.parse(d.servicos_relacionados) : [],
  }));
}

async function estatisticasRadar() {
  const db = await getDb();
  const um = (q) => { const r = db.exec(q); return r.length ? r[0].values[0][0] : 0; };
  return {
    total: um('SELECT COUNT(*) FROM diploma'),
    descartados: um('SELECT COUNT(*) FROM diploma WHERE descartado = 1'),
    porAnalisar: um('SELECT COUNT(*) FROM diploma WHERE published = 1'),
    afectan: um('SELECT COUNT(*) FROM diploma WHERE afeta_atividade = 1'),
    comPrazoCurto: um("SELECT COUNT(*) FROM diploma WHERE prazo_aplicacao IN ('imediata','curto')"),
    comOportunidade: um("SELECT COUNT(*) FROM diploma WHERE oportunidade_comercial IS NOT NULL AND oportunidade_comercial != ''"),
  };
}

async function topicosPublicados() {
  const db = await getDb();
  const r = db.exec('SELECT rotulos_topicos, topicos FROM diploma WHERE topicos IS NOT NULL');
  const contagem = new Map();
  for (const linha of linhas(r)) {
    const rotulos = linha.rotulos_topicos ? JSON.parse(linha.rotulos_topicos) : [];
    const chaves = linha.topicos ? JSON.parse(linha.topicos) : [];
    rotulos.forEach((rot, i) => {
      const chave = chaves[i] || rot;
      contagem.set(chave, { rotulo: rot, total: (contagem.get(chave)?.total || 0) + 1 });
    });
  }
  return [...contagem.values()].sort((a, b) => b.total - a.total);
}

/* ------------------------------------------------------------------ */
/* Espiao de concorrencia                                              */
/* ------------------------------------------------------------------ */

async function upsertConcorrente({ nome, site }) {
  const db = await getDb();
  const chave = String(site || '').toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, '');
  const agora = new Date().toISOString();
  const ex = db.exec('SELECT id FROM concorrente WHERE chave = ?', [chave]);
  if (ex.length && ex[0].values.length) return { id: ex[0].values[0][0], novo: false, chave };
  db.run(
    `INSERT INTO concorrente (chave, nome, site, added, primeira_captura) VALUES (?,?,?,?,?)`,
    [chave, nome || chave, site, agora, agora],
  );
  scheduleFlush(db);
  const r = db.exec('SELECT last_insert_rowid() AS id');
  return { id: r[0].values[0][0], novo: true, chave };
}

/** Guarda uma captura e calcula o que mudou desde a anterior. */
async function guardarCaptura(concorrenteId, dados) {
  const db = await getDb();
  const agora = new Date().toISOString();

  const anterior = db.exec(
    'SELECT * FROM captura WHERE concorrente_id = ? ORDER BY data DESC LIMIT 1',
    [concorrenteId],
  );
  const prev = anterior.length && anterior[0].values.length ? linhas(anterior)[0] : null;

  let alteracoes = null;
  if (prev) {
    const antes = prev.servicos ? JSON.parse(prev.servicos) : [];
    const agoraServicos = dados.servicos || [];
    const novos = agoraServicos.filter((s) => !antes.includes(s));
    const removidos = antes.filter((s) => !agoraServicos.includes(s));
    const antesTitulo = prev.titulo_pagina || '';
    if (novos.length || removidos.length || (dados.titulo_pagina && dados.titulo_pagina !== antesTitulo)) {
      alteracoes = { novos, removidos, titulo_alterado: dados.titulo_pagina !== antesTitulo, de: prev.data };
    }
  }

  db.run(
    `INSERT INTO captura (concorrente_id, data, titulo_pagina, descricao, servicos,
                          palavras_chave, paginas, texto_resumo, tamanho_html, alteracoes)
     VALUES (?,?,?,?,?,?,?,?,?,?)`,
    [concorrenteId, agora, dados.titulo_pagina || null, dados.descricao || null,
      JSON.stringify(dados.servicos || []), JSON.stringify(dados.palavras_chave || []),
      JSON.stringify(dados.paginas || []), dados.texto_resumo || null,
      dados.tamanho_html || null, alteracoes ? JSON.stringify(alteracoes) : null],
  );
  db.run('UPDATE concorrente SET ultima_captura = ? WHERE id = ?', [agora, concorrenteId]);
  scheduleFlush(db);

  const r = db.exec('SELECT last_insert_rowid() AS id');
  return { id: r[0].values[0][0], alteracoes };
}

async function listarConcorrentes() {
  const db = await getDb();
  return linhas(db.exec('SELECT * FROM concorrente ORDER BY nome'));
}

async function listarCapturas(concorrenteId, limite = 20) {
  const db = await getDb();
  return linhas(db.exec(
    'SELECT * FROM captura WHERE concorrente_id = ? ORDER BY data DESC LIMIT ?',
    [concorrenteId, limite],
  )).map((c) => ({
    ...c,
    servicos: c.servicos ? JSON.parse(c.servicos) : [],
    palavras_chave: c.palavras_chave ? JSON.parse(c.palavras_chave) : [],
    paginas: c.paginas ? JSON.parse(c.paginas) : [],
    alteracoes: c.alteracoes ? JSON.parse(c.alteracoes) : null,
  }));
}

/* ------------------------------------------------------------------ */
/* Laboratorio de conteudos                                            */
/* ------------------------------------------------------------------ */

async function guardarConteudo({ fonte, tema, formato, texto, afirmacoes_sem_fonte = [] }) {
  const db = await getDb();
  db.run(
    `INSERT INTO conteudo (fonte, tema, formato, texto, afirmacoes_sem_fonte, criado_em)
     VALUES (?,?,?,?,?,?)`,
    // `fonte` e NOT NULL no esquema, e bases antigas continuam assim — nao se
    // pode alterar isso sem reescrever a base. Garante-se um valor.
    [normalise(fonte) || `tema:${tema}`, tema, formato, texto,
      JSON.stringify(afirmacoes_sem_fonte), new Date().toISOString()],
  );
  scheduleFlush(db);
  const r = db.exec('SELECT last_insert_rowid() AS id');
  return { id: r[0].values[0][0] };
}

async function listarConteudos({ formato = null, limite = 200 } = {}) {
  const db = await getDb();
  const where = [];
  const params = [];
  if (formato) { where.push('formato = ?'); params.push(formato); }
  params.push(limite);
  return linhas(db.exec(
    `SELECT * FROM conteudo ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
     ORDER BY criado_em DESC LIMIT ?`, params,
  )).map((c) => ({
    ...c,
    afirmacoes_sem_fonte: c.afirmacoes_sem_fonte ? JSON.parse(c.afirmacoes_sem_fonte) : [],
  }));
}

/* ------------------------------------------------------------------ */
/* Documentos do leitor                                                */
/* ------------------------------------------------------------------ */

async function guardarDocumento({ nome, caminho, tamanho, paginas, tipo_documento, resumo, analise, estado, erro }) {
  const db = await getDb();
  db.run(
    `INSERT INTO documento (nome, caminho, tamanho, paginas, tipo_documento, resumo,
                            analise, estado, erro, criado_em)
     VALUES (?,?,?,?,?,?,?,?,?,?)`,
    [nome, caminho || null, tamanho || null, paginas || null, tipo_documento || null,
      resumo || null, analise ? JSON.stringify(analise) : null, estado, erro || null,
      new Date().toISOString()],
  );
  scheduleFlush(db);
  const r = db.exec('SELECT last_insert_rowid() AS id');
  return { id: r[0].values[0][0] };
}

async function listarDocumentos(limite = 50) {
  const db = await getDb();
  return linhas(db.exec('SELECT * FROM documento ORDER BY criado_em DESC LIMIT ?', [limite]))
    .map((d) => ({ ...d, analise: d.analise ? JSON.parse(d.analise) : null }));
}

/* ------------------------------------------------------------------ */
/* Apagar resultados                                                   */
/* ------------------------------------------------------------------ */

/**
 * Tabelas em que e permitido apagar. E uma lista fechada de proposito: o
 * nome da tabela vem da interface, e sem isto um bug (ou uma injecao)
 * apagaria a base errada. Nada aqui toca em `execucao` nem em `fonte_estado`.
 */
const APAGAVEIS = {
  oportunidade: { tabela: 'oportunidade', rotulo: 'oportunidades' },
  contacto: { tabela: 'contacto', rotulo: 'empresas da carteira' },
  diploma: { tabela: 'diploma', rotulo: 'diplomas do radar' },
  // A lista de referencia de um tema e do utilizador: apagar e legitimo. A de
  // origem vem com a aplicacao e nao se apaga por aqui.
  legislacao: { tabela: 'legislacao_tema', rotulo: 'legislacao junta a temas' },
  concorrente: { tabela: 'concorrente', rotulo: 'concorrentes' },
  conteudo: { tabela: 'conteudo', rotulo: 'conteúdos gerados' },
  documento: { tabela: 'documento', rotulo: 'documentos analisados' },
};

/** Quantos registos existem em cada tabela apagavel. */
async function contarApagaveis() {
  const db = await getDb();
  const saida = {};
  for (const [chave, { tabela }] of Object.entries(APAGAVEIS)) {
    const r = db.exec(`SELECT COUNT(*) FROM ${tabela}`);
    saida[chave] = r.length ? r[0].values[0][0] : 0;
  }
  return saida;
}

/** Apaga um registo pelo identificador. Devolve quantos foram removidos. */
async function apagarRegisto(tipo, id) {
  const alvo = APAGAVEIS[tipo];
  if (!alvo) throw new Error(`Não é possível apagar "${tipo}"`);
  const db = await getDb();
  db.run(`DELETE FROM ${alvo.tabela} WHERE id = ?`, [Number(id)]);
  scheduleFlush(db);
  return { apagados: 1, rotulo: alvo.rotulo };
}

/**
 * Apaga tudo de um tipo. Devolve o numero removido.
 * Nao apaga o ficheiro da base: apenas esvazia as tabelas de resultados.
 */
async function limparTipo(tipo) {
  const alvo = APAGAVEIS[tipo];
  if (!alvo) throw new Error(`Não é possível limpar "${tipo}"`);
  const db = await getDb();
  const antes = db.exec(`SELECT COUNT(*) FROM ${alvo.tabela}`)[0].values[0][0];
  db.run(`DELETE FROM ${alvo.tabela}`);
  scheduleFlush(db);
  flush(db);
  return { apagados: antes, rotulo: alvo.rotulo };
}


/* ------------------------------------------------------------------ */
/* Topicos do radar, configuraveis pelo utilizador                     */
/* ------------------------------------------------------------------ */

async function listarTopicosRadar() {
  const db = await getDb();
  return linhas(db.exec(
    'SELECT * FROM topico_radar ORDER BY predefinido DESC, nome COLLATE NOCASE',
  )).map((t) => ({ ...t, abasLista: String(t.abas || 'radar').split(',').map((a) => a.trim()) }));
}

/**
 * Cria um topico. Se ja existir com o mesmo nome, actualiza os termos em vez
 * de duplicar — o utilizador edita e volta a gravar sem duplicar.
 */
async function guardarTopicoRadar({ nome, termos, abas }) {
  const limpo = String(nome || '').trim();
  if (!limpo) throw new Error('O tópico precisa de um nome.');
  const lista = normalizarTermos(termos);
  if (!lista.length) throw new Error('Indica pelo menos um termo a procurar.');
  const onde = normalizarAbas(abas);

  const db = await getDb();
  const agora = new Date().toISOString();
  const existentes = db.exec('SELECT id FROM topico_radar WHERE nome = ? COLLATE NOCASE', [limpo]);
  if (existentes.length && existentes[0].values.length) {
    const id = existentes[0].values[0][0];
    db.run('UPDATE topico_radar SET termos = ?, ativo = 1, abas = ? WHERE id = ?',
      [lista.join(','), onde, id]);
    scheduleFlush(db);
    return { id, nome: limpo, termos: lista, abas: onde, atualizou: true };
  }
  db.run(
    'INSERT INTO topico_radar (nome, termos, ativo, predefinido, abas, criado_em) VALUES (?,?,1,0,?,?)',
    [limpo, lista.join(','), onde, agora],
  );
  scheduleFlush(db);
  const r = db.exec('SELECT last_insert_rowid() AS id');
  return { id: r[0].values[0][0], nome: limpo, termos: lista, abas: onde, atualizou: false };
}

function normalizarAbas(abas) {
  const lista = Array.isArray(abas) ? abas : String(abas || '').split(',');
  const limpos = lista
    .map((a) => String(a || '').trim().toLowerCase())
    .filter((a) => ABAS_CONHECIDAS.includes(a));
  // Sem radar explicito, o tema nasce no radar: e onde os termos fazem sentido.
  if (!limpos.length) return 'radar';
  if (!limpos.includes('radar')) limpos.unshift('radar');
  return limpos.join(',');
}

/** Lista de temas que uma dada aba deve usar. */
async function topicosDaAba(aba) {
  const db = await getDb();
  const alvo = String(aba || '').toLowerCase();
  if (!ABAS_CONHECIDAS.includes(alvo)) return [];
  const todas = linhas(db.exec(
    'SELECT * FROM topico_radar WHERE ativo = 1 ORDER BY predefinido DESC, nome COLLATE NOCASE',
  ));
  return todas
    .filter((t) => String(t.abas || 'radar').split(',').map((a) => a.trim()).includes(alvo))
    .map((t) => ({ ...t, termos: normalizarTermos(t.termos) }));
}

/**
 * Legislacao de referencia de um tema: o que o utilizador juntou a mao.
 * A lista de origem (a que vem com a aplicacao) esta em topicos-legislacao.js.
 */
async function guardarLegislacaoTema({ topico, referencia, designacao, url }) {
  const t = String(topico || '').trim();
  const r = String(referencia || '').trim();
  if (!t) throw new Error('Escolhe o tema a que a lei se refere.');
  if (!r) throw new Error('Escreve a referencia do diploma, ex.: DL 50/2005.');
  const db = await getDb();
  const agora = new Date().toISOString();
  db.run(
    `INSERT INTO legislacao_tema (topico, referencia, designacao, url, criado_em)
     VALUES (?,?,?,?,?)
     ON CONFLICT(topico, referencia) DO UPDATE SET designacao = excluded.designacao, url = excluded.url`,
    [t, r, String(designacao || '').trim() || null, /^\s*https?:\/\//i.test(url || '') ? url.trim() : null, agora],
  );
  scheduleFlush(db);
  return listarLegislacaoTema(t);
}

async function listarLegislacaoTema(topico = null) {
  const db = await getDb();
  if (topico) {
    return linhas(db.exec(
      'SELECT * FROM legislacao_tema WHERE topico = ? ORDER BY referencia COLLATE NOCASE',
      [String(topico)],
    ));
  }
  return linhas(db.exec(
    'SELECT * FROM legislacao_tema ORDER BY topico COLLATE NOCASE, referencia COLLATE NOCASE',
  ));
}

async function apagarLegislacaoTema(id) {
  const db = await getDb();
  db.run('DELETE FROM legislacao_tema WHERE id = ?', [Number(id)]);
  scheduleFlush(db);
  return { apagado: 1 };
}

/** Marca ou desmarca empresas para a exportação. */
async function seleccionarContactos(ids, seleccionado) {
  const db = await getDb();
  const marcacao = seleccionado ? 1 : 0;
  let n = 0;
  for (const id of ids) {
    db.run('UPDATE contacto SET seleccionado = ? WHERE id = ?', [marcacao, Number(id)]);
    n += 1;
  }
  scheduleFlush(db);
  return { actualizados: n };
}

/** Todos os contactos marcados, independentemente dos filtros da lista. */
async function contactosSeleccionados() {
  const db = await getDb();
  const r = db.exec('SELECT COUNT(*) FROM contacto WHERE seleccionado = 1');
  return r.length ? r[0].values[0][0] : 0;
}

async function alternarTopicoRadar(id, ativo) {
  const db = await getDb();
  db.run('UPDATE topico_radar SET ativo = ? WHERE id = ?', [ativo ? 1 : 0, Number(id)]);
  scheduleFlush(db);
}

async function apagarTopicoRadar(id) {
  const db = await getDb();
  const r = db.exec('SELECT predefinido FROM topico_radar WHERE id = ?', [Number(id)]);
  // Os topicos de origem so podem ser desligados, nao apagados: sem eles o
  // radar perde o nucleo de SST, que e a raza de o radar existir.
  if (r.length && r[0].values.length && r[0].values[0][0] === 1) {
    throw new Error('Este tópico é de origem. Desliga-o em vez de o apagar.');
  }
  db.run('DELETE FROM topico_radar WHERE id = ?', [Number(id)]);
  scheduleFlush(db);
}

function normalizarTermos(termos) {
  return String(termos || '')
    .split(',')
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean)
    .slice(0, 20);
}

/** Semeia os topicos de origem, uma vez. */
async function semearTopicosPadrao(definicoes) {
  const db = await getDb();
  const existentes = db.exec('SELECT COUNT(*) FROM topico_radar WHERE predefinido = 1')[0].values[0][0];
  if (existentes > 0) return 0;
  const agora = new Date().toISOString();
  let n = 0;
  for (const d of definicoes) {
    db.run(
      'INSERT OR IGNORE INTO topico_radar (nome, termos, ativo, predefinido, abas, criado_em) VALUES (?,?,1,1,?,?)',
      [d.rotulo, d.termos.join(','), d.abas || 'radar', agora],
    );
    n += 1;
  }
  scheduleFlush(db);
  return n;
}

/** Contactos marcados para o Excel, pela ordem do nome. */
async function contactarSeleccionados() {
  const db = await getDb();
  return linhas(db.exec(
    'SELECT * FROM contacto WHERE seleccionado = 1 ORDER BY nome COLLATE NOCASE',
  ));
}
