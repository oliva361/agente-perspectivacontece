'use strict';

const test = require('node:test');
const assert = require('node:assert');

const html = require('../src/core/html');
const { topicosDe } = require('../src/modules/topicos-legislacao');
const { normalisar, resumirParaLista } = require('../src/modules/leitor');
const { extrairMarcadores, FORMATOS } = require('../src/modules/laboratorio');
const espiao = require('../src/modules/espiao');

/* ---------------- HTML ---------------- */

test('descodificar trata entidades nomeadas e numericas', () => {
  assert.equal(html.descodificar('&ccedil;&atilde;&ecirc;'), 'çãê');
  assert.equal(html.descodificar('&#231;&#245;'), 'çõ');
  assert.equal(html.descodificar('&#xE7;'), 'ç');
  assert.equal(html.descodificar('&amp; &lt; &gt; &quot;'), '& < > "');
  assert.equal(html.descodificar('&ndesconhecida;'), '&ndesconhecida;');
});

test('descodificar sobrevive a entidades invalidas', () => {
  assert.equal(html.descodificar('&#999999999;'), '&#999999999;');
  assert.equal(html.descodificar(''), '');
  assert.equal(html.descodificar(null), '');
});

test('paraTexto remove cabecalho, menu e rodape — a causa do modelo desistir', () => {
  // Regressao real: sem remover isto, o modelo recebia so navegacao e
  // respondia "pagina sem conteudo analisavel".
  const pagina = `
    <header><nav><a>MENU</a></nav></header>
    <main><p>A empresa prestamos consulting de seguranca.</p></main>
    <footer>Copyright 2026</footer>`;
  const texto = html.textoLimpo(pagina);
  assert.ok(texto.includes('consulting'), 'o conteudo principal tem de sobrar');
  assert.ok(!texto.includes('MENU'), 'o menu tem de desaparecer');
  assert.ok(!texto.includes('Copyright'), 'o rodape tem de desaparecer');
});

test('paraTexto remove scripts e estilos', () => {
  const t = html.textoLimpo('<script>mau()</script><style>a{b:1}</style><p>Limpo</p>');
  assert.equal(t, 'Limpo');
});

test('titulo e meta descodificados', () => {
  const p = '<title>Seguran&ccedil;a &amp; Sa&uacute;de</title>'
    + '<meta name="description" content="Consultoria em SST">';
  assert.equal(html.titulo(p), 'Segurança & Saúde');
  assert.equal(html.meta(p, 'description'), 'Consultoria em SST');
});

/* ---------------- Topicos legislativos ---------------- */

test('um diploma de incendio e classificado em seguranca contra incendio', () => {
  const t = topicosDe('Novas regras de seguranca contra incendio em edificios de alojamento turistico, revisao do SCIE e das medidas de autoproteccao.');
  const chaves = t.map((x) => x.chave);
  // Devolve o rotulo do topico (que e o que o utilizador ve).
  assert.ok(chaves.includes('Seguranca contra incendio'), `esperava o topico de incendio, obtive ${chaves}`);
});

test('uma lei de assedio e classificada no topicó psicossocial', () => {
  const t = topicosDe('Altera o regime de assedio no trabalho e obriga a canal de denuncia.');
  assert.ok(t.map((x) => x.chave).includes('Risco psicossocial, assedio e denuncia'));
});

test('texto sem relacao nao devolve topicos', () => {
  assert.equal(topicosDe('Fixam-se as taxas do selo autarquico para 2026.').length, 0);
});

test('termos do utilizador sao respeitados', () => {
  const meus = [{ nome: 'Mobilidade', termos: ['mobilidade', 'transporte'], ativo: 1 }];
  assert.deepEqual(
    topicosDe('Nova lei da mobilidade eletrica e do transporte de passageiros', meus).map((t) => t.chave),
    ['Mobilidade'],
  );
  // E nao pega em topicos desligados.
  const desligado = [{ nome: 'Meu', termos: ['incendio'], ativo: 0 }];
  assert.equal(topicosDe('seguranca contra incendio', desligado).length, 0);
});

test('a comparacao ignora acentos e maiusculas dos dois lados', () => {
  const meu = [{ nome: 'Saude', termos: ['saúde ocupacional'], ativo: 1 }];
  assert.equal(topicosDe('SAUDE OCUPACIONAL no trabalho', meu).length, 1,
    'o termo do utilizador vem com acento, o texto nao');
});

test('topicos de origem dao listas de termos utilizaveis', () => {
  const { topicosPadraoParaBase } = require('../src/modules/topicos-legislacao');
  const todos = topicosPadraoParaBase();
  assert.ok(todos.length >= 9, 'esperava pelo menos 9 topicos de origem');
  for (const t of todos) {
    assert.ok(t.termos.length >= 5, `${t.rotulo} tem termos de mais`);
    for (const termo of t.termos) {
      assert.equal(typeof termo, 'string');
      assert.ok(termo.length >= 3, `termo "${termo}" demasiado curto em ${t.rotulo}`);
      assert.ok(!/\s{2,}/.test(termo), `termo "${termo}" com espacos a mais`);
    }
  }
});

/* ---------------- Leitor ---------------- */

test('normalisar preenche campos em falta sem inventar', () => {
  const n = normalisar({ resumo: 'x' });
  assert.equal(n.tipo_documento, 'outro');
  assert.deepEqual(n.obrigacoes, []);
  assert.deepEqual(n.prazos, []);
  assert.deepEqual(n.riscos_contratuais, []);
  assert.equal(n.resumo, 'x');
});

test('normalisar tolera o modelo devolver objectos em vez de listas', () => {
  const n = normalisar({ obrigacoes: 'isto nao e uma lista' });
  assert.deepEqual(n.obrigacoes, []);
});

test('resumirParaLista conta o que importa', () => {
  const r = resumirParaLista({
    tipo_documento: 'caderno de encargos',
    prazos: [{ data: '2026-01-01' }, { data: '2026-02-01' }],
    obrigacoes: [{ critico: true }, { critico: false }, { critico: true }],
    riscos_contratuais: ['penalização'],
  });
  assert.ok(r.includes('caderno de encargos'));
  assert.ok(r.includes('2 prazo'));
  assert.ok(r.includes('2 obrigacao'));
  assert.ok(r.includes('1 risco'));
});

/* ---------------- Laboratorio ---------------- */

test('os cinco formatos exigidos existem', () => {
  const chaves = FORMATOS.map((f) => f.chave);
  for (const c of ['linkedin', 'curto', 'video', 'faq', 'comercial']) {
    assert.ok(chaves.includes(c), `falta o formato ${c}`);
  }
});

test('extrairMarcadores assinala o que o modelomarked como incerto', () => {
  const t = 'A empresa deve [CONFIRMAR NA FONTE] a formacao anual.';
  assert.ok(extrairMarcadores(t).some((m) => m.includes('CONFIRMAR NA FONTE')));
});

test('extrairMarcadores assinala obrigacao sem citar diploma', () => {
  const t = 'E obrigatorio ter formacao anual registada para todos os trabalhadores da empresa.';
  const m = extrairMarcadores(t);
  assert.ok(m.length > 0, 'deve assinalar a afirmacao sem fonte');
  assert.ok(!m.some((x) => x.includes('CONFIRMAR NA FONTE')), 'nao e um marcador explicito');
});

test('afirmacao que cita o diploma nao e assinalada', () => {
  const t = 'Segundo o DL 50/2005 e obrigatorio avaliar os riscos profissionais da empresa.';
  assert.equal(extrairMarcadores(t).length, 0);
});

/* ---------------- Espiao ---------------- */

test('normalizarUrl aceita e completa enderecos', () => {
  assert.equal(espiao.normalizarUrl('abc.pt').href, 'https://abc.pt/');
  assert.equal(espiao.normalizarUrl('https://www.abc.pt/x').hostname, 'www.abc.pt');
  assert.throws(() => espiao.normalizarUrl(''), /branco/i);
  assert.throws(() => espiao.normalizarUrl('javascript:alert(1)'), /http/);
});

test('o espiao recusa esquemas perigosos', () => {
  for (const mau of ['ftp://x.pt', 'file:///etc/passwd', 'javascript:alert(1)', 'data:text/html,x']) {
    assert.throws(() => espiao.normalizarUrl(mau), `deveria recusar ${mau}`);
  }
});