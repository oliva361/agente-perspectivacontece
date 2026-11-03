'use strict';

const $ = (sel) => document.querySelector(sel);

const estado = {
  scoreMinimo: 45,
  resultados: [],
};

/* ------------------------------------------------------------------ */
/* Tema: diurno / noturno                                              */
/* ------------------------------------------------------------------ */

const CHAVE_TEMA = 'agente-perspectivacontece:tema';

/**
 * Tres estados e nao dois: "auto" segue o sistema, "claro"/"escuro" forcam.
 * Sem 'auto', quem muda de tema no sistema obriga o utilizador a mudar aqui
 * tambem, uma sincronizacao que ninguem pediu.
 */
function temaGuardado() {
  const guardado = localStorage.getItem(CHAVE_TEMA);
  return ['claro', 'escuro', 'auto'].includes(guardado) ? guardado : 'auto';
}

function temaEfectivo() {
  const escolhido = temaGuardado();
  if (escolhido !== 'auto') return escolhido;
  return window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'claro' : 'escuro';
}

function aplicarTema() {
  const escolhido = temaGuardado();
  const efectivo = temaEfectivo();
  document.documentElement.dataset.tema = efectivo;
  const botao = $('#btn-tema');
  if (botao) {
    // No modo automatico mostramos o aspeto atual, para se saber o que "auto" fez.
    botao.textContent = efectivo === 'escuro' ? '🌙' : '☀️';
    botao.title =
      escolhido === 'auto'
        ? `Tema: automático (agora ${efectivo === 'escuro' ? 'noturno' : 'diurno'}) — clique para fixar`
        : `Tema: ${efectivo === 'escuro' ? 'noturno' : 'diurno'} — clique para mudar`;
  }
}

function alternarTema() {
  const actual = temaEfectivo();
  localStorage.setItem(CHAVE_TEMA, actual === 'escuro' ? 'claro' : 'escuro');
  aplicarTema();
}

// Se o sistema mudar de tema e o utilizador estiver em automatico, acompanha.
window.matchMedia?.('(prefers-color-scheme: light)').addEventListener?.('change', () => {
  if (temaGuardado() === 'auto') aplicarTema();
});

/* ------------------------------------------------------------------ */
/* Formatacao                                                          */
/* ------------------------------------------------------------------ */

const CATEGORIAS = {
  contratacao: 'Concurso publico',
  legislacao: 'Legislacao',
  apoio: 'Apoio / programa',
  parceria: 'Parceria',
};

const ORIGENS = {
  'dr-serie2': 'Diario da Republica, Serie II',
  'dr-serie1': 'Diario da Republica, Serie I',
  base: 'BASE.gov.pt',
  portugal2030: 'Portugal 2030',
  aicep: 'AICEP',
};

function euros(valor) {
  if (!Number.isFinite(valor)) return null;
  return new Intl.NumberFormat('pt-PT', {
    style: 'currency',
    currency: 'EUR',
    maximumFractionDigits: 0,
  }).format(valor);
}

function dataCurta(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('pt-PT', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

/** Dias que faltam ate ao prazo. Negativo = ja passou. */
function diasAte(iso) {
  if (!iso) return null;
  const alvo = new Date(`${iso}T23:59:59`);
  if (Number.isNaN(alvo.getTime())) return null;
  return Math.ceil((alvo - Date.now()) / 86400000);
}

function elemento(tag, classe, texto) {
  const el = document.createElement(tag);
  if (classe) el.className = classe;
  if (texto !== undefined && texto !== null) el.textContent = texto;
  return el;
}

/* ------------------------------------------------------------------ */
/* Cartao                                                              */
/* ------------------------------------------------------------------ */

function construirCartao(item) {
  const cartao = elemento('article', `cartao potencial-${item.potencial || 'baixo'}`);

  // Topo: score + titulo
  const topo = elemento('div', 'cartao-topo');

  const esquerda = elemento('div');
  const score = elemento('div', 'score', String(item.score_relevancia ?? 0));
  score.appendChild(elemento('small', null, '/100'));
  esquerda.appendChild(score);

  const titulo = elemento('h2', 'titulo', item.titulo);
  esquerda.appendChild(titulo);

  const meta = elemento('div', 'meta');
  const publicar = (rotulo, valor) => {
    if (!valor) return;
    meta.appendChild(elemento('span', null, `${rotulo}: `));
    meta.appendChild(elemento('b', null, valor));
  };
  publicar('Entidade', item.entidade);
  publicar('Referencia', item.referencia && !/^https?:/.test(item.referencia) ? item.referencia : null);
  publicar('Publicado', dataCurta(item.data_publicacao));
  const valor = euros(item.valor_estimado);
  publicar('Valor', valor);
  publicar('Fonte', ORIGENS[item.origem] || item.origem);
  esquerda.appendChild(meta);

  topo.appendChild(esquerda);
  cartao.appendChild(topo);

  // Etiquetas
  const etiquetas = elemento('div', 'etiquetas');
  etiquetas.appendChild(elemento('span', 'etiqueta', CATEGORIAS[item.categoria] || item.tipo));

  if (item.potencial) {
    etiquetas.appendChild(
      elemento('span', `etiqueta ${item.potencial}`, `potencial ${item.potencial}`),
    );
  }

  if (item.prazo) {
    const dias = diasAte(item.prazo);
    const texto = dias === null
      ? `Prazo: ${dataCurta(item.prazo)}`
      : dias < 0
        ? `Prazo expirou (${dataCurta(item.prazo)})`
        : `Faltam ${dias} dia${dias === 1 ? '' : 's'} — ${dataCurta(item.prazo)}`;
    etiquetas.appendChild(
      elemento('span', `etiqueta ${dias !== null && dias <= 5 ? 'prazo-perto' : ''}`, texto),
    );
  }

  if (item.termo_principal) {
    etiquetas.appendChild(elemento('span', 'etiqueta', item.termo_principal));
  }
  cartao.appendChild(etiquetas);

  // Justificacao e accao
  if (item.justificacao) {
    cartao.appendChild(elemento('p', 'justificacao', item.justificacao));
  }

  const accao = elemento('div', 'accao');
  const diasPrazo = diasAte(item.prazo);
  const urgente = diasPrazo !== null && diasPrazo <= 5;
  const accaoTexto = elemento('div', `accao-texto ${urgente ? 'alerta' : ''}`);
  if (item.accao_sugerida) {
    accaoTexto.appendChild(elemento('strong', null, '→ '));
    accaoTexto.appendChild(document.createTextNode(item.accao_sugerida));
  }
  accao.appendChild(accaoTexto);

  const link = elemento('a', 'link-oficial', 'Abrir documento oficial ↗');
  link.href = '#';
  link.title = item.url;
  link.addEventListener('click', (evento) => {
    evento.preventDefault();
    window.agente.abrir(item.url);
  });
  accao.appendChild(link);

  // O que aconteceu na realidad. Sem isto, o agente nunca soube se serviu.
  if (item.resultado) {
    accao.appendChild(elemento('span', `etiqueta resultado-${item.resultado}`, item.resultado));
  }
  for (const [rotulo, valor] of [['ganho', 'ganho'], ['perdido', 'perdido']]) {
    const botao = elemento('button', `btn-resultado ${valor}`, rotulo === 'ganho' ? '✓ ganho' : '✗ perdido');
    botao.title = rotulo === 'ganho'
      ? 'Esta Éric opportunity deu dinheiro'
      : 'Esta oportunidade não deu nada — o agente aprende com isso';
    botao.addEventListener('click', async () => {
      if (item.resultado === valor) return;
      const nota = window.prompt(`Nota sobre "${item.titulo}" (opcional)`, '');
      const r = await window.agente.marcarResultado(item.id, valor, nota || null);
      if (r?.erro) { logEm('Oportunidades', `ERRO: ${r.erro}`, 'erro'); return; }
      logEm('Oportunidades', `Marcado como "${valor}".`, 'ok');
      await carregar();
      await mostrarAprendizado();
    });
    accao.appendChild(botao);
  }

  accao.appendChild(botaoApagar('oportunidade', item.id, carregar));
  cartao.appendChild(accao);

  return cartao;
}

/* ------------------------------------------------------------------ */
/* Lista                                                               */
/* ------------------------------------------------------------------ */

function desenharLista(itens) {
  const lista = $('#lista');
  lista.replaceChildren();

  if (!itens.length) {
    const vazio = elemento('div', 'vazio');
    const p = elemento('p');
    p.textContent = estado.resultados.length
      ? 'Nenhuma oportunidade corresponde a estes filtros. Tenta baixar o score minimo.'
      : 'Ainda nao ha resultados. Clica em "Pesquisar oportunidades" para o agente ir as fontes oficiais.';
    vazio.appendChild(p);
    lista.appendChild(vazio);
    return;
  }

  for (const item of itens) lista.appendChild(construirCartao(item));
}

/* ------------------------------------------------------------------ */
/* Dados                                                               */
/* ------------------------------------------------------------------ */

function filtrosAtivos() {
  return {
    minScore: estado.scoreMinimo,
    categoria: $('#filtro-categoria').value || null,
    origem: $('#filtro-origem').value || null,
    potencial: $('#filtro-potencial').value || null,
    recherche: $('#pesquisa').value.trim() || null,
  };
}

async function carregar() {
  const itens = await window.agente.listar(filtrosAtivos());
  estado.resultados = itens;
  desenharLista(itens);
}

/**
 * O que o agente aprendeu com o que happened.
 *
 * Sem isto, marcar "ganho" ou "perdido" era só um registo. Com isto, vê-se
 * que categorias e que fontes dão resultado — e as que só custam tempo.
 */
async function mostrarAprendizado() {
  const bloco = $('#aprendizado');
  if (!bloco) return;
  const r = await window.agente.resumoResultados();
  bloco.replaceChildren();

  if (!r.marcados) {
    bloco.appendChild(elemento('p', 'dica',
      'Marca as oportunidades como ganho ou perdido: o agente passa a dizer-te '
      + 'quais categorias e fontes dão resultado e quais não.'));
    return;
  }

  const linha = elemento('div', 'aprendizado-linha');
  linha.appendChild(elemento('span', null, `${r.marcados} marcadas: ${r.ganhos} ganhos, ${r.perdidos} perdidos`));
  bloco.appendChild(linha);

  const tabela = elemento('div', 'aprendizado-tabela');
  for (const c of (r.porCategoria || []).slice(0, 6)) {
    tabela.appendChild(aprendizadoLinha(c.categoria || 'sem categoria', c));
  }
  bloco.appendChild(tabela);

  if ((r.porOrigem || []).length > 1) {
    const origens = elemento('div', 'aprendizado-tabela');
    origens.appendChild(elemento('p', 'dica', 'Por fonte:'));
    for (const o of r.porOrigem.slice(0, 6)) origens.appendChild(aprendizadoLinha(o.origem, o));
    bloco.appendChild(origens);
  }
}

function aprendizadoLinha(nome, c) {
  const l = elemento('div', 'aprendizado-item');
  l.appendChild(elemento('span', 'nome', nome));
  l.appendChild(elemento('span', 'ganhos', `${c.ganho || 0} ganhos`));
  l.appendChild(elemento('span', 'perdidos', `${c.perdido || 0} perdidos`));
  return l;
}

async function atualizarEstatisticas() {
  const resumo = await window.agente.resumo();
  const s = resumo.estatisticas || {};

  const bloco = $('#estatisticas');
  bloco.replaceChildren();
  const cartoes = [
    ['Total', s.total ?? 0],
    ['Oportunidades', s.oportunidades ?? 0],
    ['Alto potencial', s.alto ?? 0],
  ];
  for (const [rotulo, valor] of cartoes) {
    const div = elemento('div', 'estatistica');
    div.appendChild(elemento('b', null, String(valor)));
    div.appendChild(elemento('span', null, rotulo));
    bloco.appendChild(div);
  }

  // Estado das fontes + avisos honestos.
  const fontes = await window.agente.estadoFontes();
  const partes = [];

  if (!resumo.temChaveIa) {
    partes.push(
      '<span class="aviso">Sem chave de IA: os resultados usam apenas palavras-chave. '
      + 'Define OPENROUTER_API_KEY no ficheiro .env para o agente julgar cada oportunidade.</span>',
    );
  }

  for (const f of fontes) {
    if (f.ultimo_erro) {
      partes.push(`${f.nome}: indisponivel (${f.ultimo_erro})`);
    }
  }

  partes.push(
    resumo.ultimaExecucao
      ? `Ultima pesquisa: ${new Date(s.ultimaExecucao).toLocaleString('pt-PT')}`
      : 'Ainda nao foi feita nenhuma pesquisa',
  );
  partes.push('Todos os links apontam para documentos oficiais');

  $('#rodape').innerHTML = partes.join(' &nbsp;·&nbsp; ');
  $('#valor-score').textContent = String(estado.scoreMinimo);
}

/* ------------------------------------------------------------------ */
/* Scan                                                                */
/* ------------------------------------------------------------------ */

function escreverLog(mensagem, classe = '') {
  const pre = $('#log-texto');
  const linha = elemento('span', classe, `${mensagem}\n`);
  pre.appendChild(linha);
  pre.scrollTop = pre.scrollHeight;
}

async function correrScan() {
  $('#painel-log').classList.remove('oculto');
  $('#log-texto').textContent = '';
  escreverLog('A iniciar pesquisa…');

  const resultado = await window.agente.executarScan();

  if (resultado?.erro) {
    escreverLog(`ERRO: ${resultado.erro}`, 'erro');
    return;
  }

  const r = resultado.relatorio;
  escreverLog('');
  escreverLog('— Resultado —');
  escreverLog(`Recolhidos: ${r.recolhidos} (em ${(r.tempoRecolhaMs / 1000).toFixed(1)}s)`);
  escreverLog(`Candidatos apos pre-filtro: ${r.candidatos}`);
  if (r.reutilizados) {
    escreverLog(`Reutilizados sem reavaliar: ${r.reutilizados}`, 'ok');
  }
  escreverLog(`Enviados a IA: ${r.aClassificar}`);
  escreverLog(`Oportunidades: ${r.relevantes}`);
  escreverLog(`Novos: ${r.novos}`);
  if (r.erros) escreverLog(`Fontes com erro: ${r.erros}`);
  escreverLog(
    `Tempos: recolha ${(r.tempoRecolhaMs / 1000).toFixed(1)}s + `
    + `classificacao ${(r.tempoClassificarMs / 1000).toFixed(1)}s `
    + `= ${(r.duracaoMs / 1000).toFixed(1)}s`,
    'ok',
  );

  for (const f of r.fontes) {
    escreverLog(
      f.erro ? `${f.nome}: FALHOU (${f.erro})` : `${f.nome}: ${f.itens} itens`,
      f.erro ? 'erro' : 'ok',
    );
  }

  await atualizarEstatisticas();
  await carregar();
}

function definirScanEmCurso(ativo) {
  $('#btn-scan').disabled = ativo;
  $('#btn-scan').textContent = ativo ? 'A pesquisar…' : 'Pesquisar oportunidades';
}

/* ------------------------------------------------------------------ */
/* Arranque                                                            */
/* ------------------------------------------------------------------ */

function ligarEventos() {
  $('#btn-scan').addEventListener('click', correrScan);
  $('#btn-exportar').addEventListener('click', exportar);
  $('#btn-tema').addEventListener('click', alternarTema);
  $('#btn-fechar-log').addEventListener('click', () => $('#painel-log').classList.add('oculto'));

  $('#filtro-score').addEventListener('input', (evento) => {
    estado.scoreMinimo = Number(evento.target.value);
    $('#valor-score').textContent = evento.target.value;
  });

  for (const id of ['#filtro-categoria', '#filtro-origem', '#filtro-potencial', '#filtro-score']) {
    $(id).addEventListener('change', carregar);
  }

  let temporizador;
  $('#pesquisa').addEventListener('input', () => {
    clearTimeout(temporizador);
    temporizador = setTimeout(carregar, 220);
  });

  window.agente.aoProgredir((estadoEvento, payload) => {
    if (estadoEvento === 'log') escreverLog(payload);
    if (estadoEvento === 'progresso' && payload?.fase === 'classificacao') {
      escreverLog(`  ${payload.feitos}/${payload.total} classificados`);
    }
  });
  window.agente.aoEstadoScan(definirScanEmCurso);
  window.agente.aoPedirScan(correrScan);
  window.agente.aoPedirExportacao(exportar);
}

async function exportar() {
  const r = await window.agente.exportar(filtrosAtivos());
  if (r?.erro) {
    escreverLog(r.erro, 'erro');
    $('#painel-log').classList.remove('oculto');
    return;
  }
  if (r?.ok) escreverLog(`Exportado ${r.total} oportunidades para ${r.caminho}`, 'ok');
}

(async function iniciar() {
  aplicarTema();
  ligarEventos();
  ligarEventosEmpresas();
  await atualizarEstatisticas();
  await carregar();
  await prepararEmpresas();
  if (estado.resultados.length) escreverLog(`${estado.resultados.length} oportunidades em arquivo.`);
})();

/* ================================================================== */
/* Aba: empresas para captacao                                        */
/* ================================================================== */

function ligarEventosEmpresas() {
  for (const botao of document.querySelectorAll('.aba')) {
    botao.addEventListener('click', () => mostrarAba(botao.dataset.aba));
  }

  for (const radio of document.querySelectorAll('input[name="modo"]')) {
    radio.addEventListener('change', () => {
      const modo = radio.checked ? radio.value : null;
      $('#modo-setor').classList.toggle('oculto', modo !== 'setor');
      $('#modo-municipio').classList.toggle('oculto', modo !== 'municipio');
      $('#modo-nome').classList.toggle('oculto', modo !== 'nome');
      if (modo === 'municipio') $('#emp-busca-mun').focus();
    });
  }

  $('#btn-pesquisar-setor').addEventListener('click', () => pesquisarEmpresas({ modo: 'setor' }));
  $('#btn-pesquisar-municipio').addEventListener('click', () => pesquisarEmpresas({ modo: 'municipio' }));
  $('#btn-pesquisar-nome').addEventListener('click', () => pesquisarEmpresas({ modo: 'nome' }));

  $('#emp-distrito').addEventListener('change', () => preencherMunicipios());
  $('#emp-busca-mun').addEventListener('input', () => preencherMunicipios());

  $('#emp-nome').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') pesquisarEmpresas({ modo: 'nome' });
  });
  $('#emp-busca-mun').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && $('#emp-municipio').options.length === 1) {
      pesquisarEmpresas({ modo: 'municipio' });
    }
  });

  $('#emp-origem').addEventListener('change', carregarEmpresas);
  $('#btn-trab-montar').addEventListener('click', montarTrabalho);
  $('#btn-trab-enriquecer').addEventListener('click', enriquecerEmails);
  $('#btn-recolher-empresas').addEventListener('click', () => {
    const sec = $('#aba-empresas');
    sec.querySelectorAll('details').forEach((d) => { d.open = false; });
    $('#lista-empresas').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  $('#btn-minimizar-blocos').addEventListener('click', () => {
    const blocos = $('#blocos-empresas');
    if (!blocos) return;
    const minimizado = blocos.classList.toggle('oculto');
    if (minimizado) {
      $('#aba-empresas').querySelectorAll('details').forEach((d) => { d.open = false; });
    }
    const botao = $('#btn-minimizar-blocos');
    if (botao) botao.textContent = minimizado ? 'Mostrar blocos' : 'Minimizar blocos';
    if (!minimizado) $('#lista-empresas').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  $('#btn-backup-agora').addEventListener('click', () => guardarCopiaAgora());
  $('#btn-exportar-xlsx').addEventListener('click', () => exportarCarteira(true));
  $('#btn-exportar-tudo').addEventListener('click', () => exportarCarteira(false));
  $('#sel-todas').addEventListener('change', (e) => marcarVisiveis(e.target.checked));
  $('#btn-associacoes').addEventListener('click', trazerAssociados);

  $('#btn-radar').addEventListener('click', correrRadar);
  $('#btn-fechar-log-radar').addEventListener('click', () => mostrarPainel('radar', false));
  $('#radar-topico').addEventListener('change', () => {
    carregarRadar();
    carregarLegislacao();
  });
  $('#radar-so-afeta').addEventListener('change', carregarRadar);
  $('#btn-guardar-topico').addEventListener('click', guardarTopico);
  $('#btn-guardar-legislacao').addEventListener('click', guardarLegislacao);
  $('#btn-adicionar-empresa').addEventListener('click', adicionarEmpresa);
  $('#emp-man-nome').addEventListener('keydown', (e) => { if (e.key === 'Enter') adicionarEmpresa(); });

  $('#btn-espiao').addEventListener('click', analisarConcorrente);
  $('#btn-espiao-zona').addEventListener('click', procurarConcorrentesZona);
  $('#espiao-distrito').addEventListener('change', preencherEspiaoMunicipios);
  $('#espiao-busca-mun').addEventListener('input', preencherEspiaoMunicipios);
  $('#btn-relatorio').addEventListener('click', relatorioComparativo);
  $('#btn-fechar-log-espiao').addEventListener('click', () => mostrarPainel('espiao', false));
  $('#espiao-site').addEventListener('keydown', (e) => { if (e.key === 'Enter') analisarConcorrente(); });

  $('#btn-leitor').addEventListener('click', analisarDocumento);
  $('#leitor-com-ia').addEventListener('change', (e) => {
    $('#leitor-modo').textContent = e.target.checked
      ? 'Com IA — interpreta o documento, mas gasta tokens.'
      : 'Modo gratuito — nada sai deste computador.';
    $('#leitor-modo').classList.toggle('aviso', e.target.checked);
  });
  $('#btn-fechar-log-leitor').addEventListener('click', () => mostrarPainel('leitor', false));
  $('#leitor-filtro').addEventListener('change', () => {});

  $('#btn-lab').addEventListener('click', gerarConteudos);
  $('#btn-lab-sugerir').addEventListener('click', sugerirTemas);
  $('#btn-fechar-log-lab').addEventListener('click', () => mostrarPainel('lab', false));
  $('#btn-fechar-log-empresas').addEventListener('click', () =>
    $('#painel-log-empresas').classList.add('oculto'));

  let temporizador;
  $('#emp-filtro').addEventListener('input', () => {
    clearTimeout(temporizador);
    temporizador = setTimeout(carregarEmpresas, 220);
  });
}

const SUBTITULOS = {
  oportunidades: 'Oportunidades em fontes oficiais de Portugal',
  empresas: 'Carteira de empresas para captacao comercial',
  radar: 'Vigilancia de mudancas legislativas que afectam os teus clientes',
  espiao: 'Informacao publica de concorrentes e lacunas de mercado',
  leitor: 'Extrai obrigaçoes, prazos e riscos de documentos extensos',
  lab: 'Uma fonte, varios formatos, sem repetir o que ja escreveste',
  limpeza: 'Apagar resultados anteriores',
};

function mostrarAba(nome) {
  estadoAbas.abaAtual = nome;
  for (const botao of document.querySelectorAll('.aba')) {
    botao.classList.toggle('activa', botao.dataset.aba === nome);
  }
  for (const sec of document.querySelectorAll('#aba-oportunidades, #aba-empresas, #aba-radar, #aba-espiao, #aba-leitor, #aba-lab')) {
    sec.classList.toggle('oculto', sec.id !== 'aba-' + nome);
  }
  $('#subtitulo').textContent = SUBTITULOS[nome] || '';

  // Os botoes do cabecalho so fazem sentido na aba das oportunidades.
  const soOportunidades = nome === 'oportunidades';
  $('#btn-scan').classList.toggle('oculto', !soOportunidades);
  $('#btn-exportar').classList.toggle('oculto', !soOportunidades);

  // Cada aba trata dos seus erros. Sem isto, uma promessa rejeitada deixava a
  // aba em branco e aparecia como "a aplicacao esta avariada".
  const CARREGAR = {
    oportunidades: () => Promise.all([atualizarEstatisticas(), mostrarAprendizado()]).then(() => {}),
    empresas: atualizarStatsEmpresas,
    // O radar carrega duas coisas: o historico de diplomas e a lista de topicos.
    radar: () => Promise.all([carregarRadar(), carregarLegislacao(), carregarTopicosConfig()]).then(() => {}),
    espiao: () => Promise.all([carregarEspiao(), prepararEspiaoZona(), desenharTemas('espiao')]).then(() => {}),
    leitor: () => Promise.all([carregarLeitor(), desenharTemas('leitor')]).then(() => {}),
    lab: () => Promise.all([prepararLab(), carregarArquivoLab(), desenharTemas('lab')]).then(() => {}),
    limpeza: prepararLimpeza,
  };
  const tarefa = CARREGAR[nome];
  if (!tarefa) return;
  Promise.resolve()
    .then(tarefa)
    .catch((erro) => {
      console.error(`[aba ${nome}]`, erro);
      const alvo = $(`#lista-${nome}`) || $('#lista');
      if (alvo) {
        alvo.replaceChildren();
        const aviso = cartaoVazio(`Não consegui carregar esta aba: ${erro.message}`);
        alvo.appendChild(aviso);
      }
    });
}

async function prepararEmpresas() {
  const zonas = await window.agente.empresas.localidades();
  const select = $('#emp-zona');
  select.replaceChildren();
  for (const { zona } of zonas) select.appendChild(new Option(zona, zona));

  await carregarGazeteiro();
  await prepararAssociacoes();
  await carregarOrigens();
  await desenharTemas('empresas');
  await preencherSectoresTrabalho();
  await atualizarStatsTrabalho();
  // A carteira e o que interessa; o resto comeca fechado.
  $('#aba-empresas').querySelectorAll('details').forEach((d) => { d.open = false; });
  await carregarEmpresas();
  await atualizarStatsEmpresas();
  await atualizarSelecao();
}

/* ---------------- gazeteiro dos concelhos ---------------- */

let gazeteiro = { porDistrito: [], total: 0, disponivel: false };

async function carregarGazeteiro() {
  gazeteiro = await window.agente.empresas.concelhos();

  const aviso = $('#aviso-gazeteiro');
  if (!gazeteiro.disponivel) {
    aviso.classList.remove('oculto');
    aviso.textContent =
      'O indice dos concelhos ainda nao foi construido. Corre "node scripts/construir-gazeteiro.js" '
      + 'no terminal (demora alguns minutos e so precisa de ser feito uma vez).';
    return;
  }

  aviso.classList.add('oculto');

  const distritos = $('#emp-distrito');
  distritos.replaceChildren();
  distritos.appendChild(new Option(`Todos os distritos (${gazeteiro.total})`, ''));
  for (const { distrito } of gazeteiro.porDistrito) {
    distritos.appendChild(new Option(distrito, distrito));
  }
  preencherMunicipios();
}

function preencherMunicipios() {
  const distrito = $('#emp-distrito').value;
  const termo = $('#emp-busca-mun').value.trim();

  // A pesquisa por nome atravessa distritos: "sao tejo" encontra S. Tejo em
  // Portalegre mesmo com o distrito filtrado para outro.
  let grupos = gazeteiro.porDistrito;
  if (distrito) grupos = grupos.filter((d) => d.distrito === distrito);

  let nomes = grupos.flatMap((d) => d.municipios);
  if (termo) {
    const alvo = termo.toLowerCase();
    nomes = nomes.filter((n) => n.toLowerCase().includes(alvo));
  }
  nomes.sort((a, b) => a.localeCompare(b, 'pt'));

  const select = $('#emp-municipio');
  select.replaceChildren();
  if (!nomes.length) {
    select.appendChild(new Option('— nenhum concelho corresponde —', ''));
    select.disabled = true;
    $('#contagem-concelhos').textContent = '0 concelhos';
    return;
  }
  select.disabled = false;
  for (const nome of nomes) select.appendChild(new Option(nome, nome));
  $('#contagem-concelhos').textContent =
    `${nomes.length} concelho${nomes.length === 1 ? '' : 's'}${termo ? ' para esse nome' : ''}`;
}

function logEmpresas(mensagem, classe = '') {
  const pre = $('#log-empresas');
  pre.appendChild(elemento('span', classe, `${mensagem}\n`));
  pre.scrollTop = pre.scrollHeight;
}

async function pesquisarEmpresas({ modo }) {
  const painel = $('#painel-log-empresas');
  painel.classList.remove('oculto');
  $('#log-empresas').textContent = '';

  const args =
    modo === 'nome'
      ? { modo: 'nome', nome: $('#emp-nome').value.trim() }
      : modo === 'municipio'
        ? {
          modo: 'municipio',
          setor: $('#emp-setor-mun').value,
          municipio: $('#emp-municipio').value,
          limite: Number($('#emp-limite-mun').value),
        }
        : { modo: 'setor', setor: $('#emp-setor').value, zona: $('#emp-zona').value, limite: Number($('#emp-limite').value) };

  if (modo === 'nome' && !args.nome) {
    logEmpresas('Escreve o nome de uma empresa.', 'erro');
    return;
  }
  if (modo === 'municipio' && !args.municipio) {
    logEmpresas('Escolhe um concelho.', 'erro');
    return;
  }

  const botaoPorModo = {
    nome: '#btn-pesquisar-nome',
    municipio: '#btn-pesquisar-municipio',
    setor: '#btn-pesquisar-setor',
  };
  const botao = $(botaoPorModo[modo]);

  const descricao =
    modo === 'nome' ? `"${args.nome}"`
      : modo === 'municipio' ? `em ${args.municipio}`
        : `em ${args.zona}`;

  botao.disabled = true;
  logEmpresas(`A listar empresas de ${args.setor || 'qualquer sector'} ${descricao}…`);

  const r = await window.agente.empresas.pesquisar(args);
  botao.disabled = false;

  if (r?.erro) {
    logEmpresas(`ERRO: ${r.erro}`, 'erro');
    return;
  }

  logEmpresas('');
  logEmpresas(`Empresas encontradas: ${r.encontrados}`);
  logEmpresas(`Novas na carteira: ${r.novos}`, 'ok');
  if (r.actualizados) logEmpresas(`Actualizadas: ${r.actualizados}`);
  logEmpresas(`Com telefone: ${r.comTelefone} · com email: ${r.comEmail}`);
  if (modo === 'municipio') {
    if (r.via === 'area') {
      logEmpresas('Pesquisa feita pelo limite do concelho (não pela caixa).');
    } else {
      // Só faz sentido num concelho. Numa zona não há limite de concelho para
      // usar — a zona É um rectângulo, e dizer "este concelho" ali é errado.
      logEmpresas('Aviso: este concelho não tem limite desenhado no OpenStreetMap, '
        + 'a pesquisa usou a caixa e pode apanhar vizinhos.', 'erro');
    }
  }
  if (r.descartadosFora) {
    logEmpresas(`Descartadas ${r.descartadosFora} que caíam fora do concelho.`);
  }
  if (r.celulas && r.celulas > 1) {
    logEmpresas(`A zona foi dividida em ${r.celulas} partes, para o OpenStreetMap não desistir a meio.`);
  }
  if (r.aviso) {
    // Resultado incompleto é resultado incompleto: diz-se, não disfarça-se.
    logEmpresas(r.aviso, 'erro');
  }
  if (r.temasAplicados) logEmpresas(`Temas aplicados ao nome: ${r.temasAplicados} termos.`);
  if (!r.encontrados) {
    logEmpresas('Nada encontrado. Tenta outro sector, outro concelho ou um tema com menos termos.', 'erro');
  }

  // A lista passa a mostrar SO o que esta pesquisa trouxe. Sem isto, o que se
  // via abaixo eram empresas de RESEARCH anteriores, de outros concelhos.
  await carregarOrigens(r.origem);
  await carregarEmpresas();
  await atualizarStatsEmpresas();
}

function desenharEmpresas(contactos, origem = null) {
  const lista = $('#lista-empresas');
  lista.replaceChildren();

  if (origem) {
    // Sem isto, uma busca por concelho parecia errada: a lista mostrava a
    // carteira inteira, com empresas de outros concelhos acumuladas desde antes.
    const faixa = elemento('div', 'faixa-filtro');
    faixa.appendChild(elemento('span', null, `A mostrar só as empresas de: ${origem}`));
    const sair = elemento('button', 'btn btn-secundario', 'Ver a carteira toda');
    sair.addEventListener('click', async () => {
      $('#emp-origem').value = '';
      await carregarEmpresas();
    });
    faixa.appendChild(sair);
    lista.appendChild(faixa);
  }

  if (!contactos.length) {
    const vazio = elemento('div', 'vazio');
    vazio.appendChild(elemento('p',
      'Ainda nao ha empresas na carteira. Escolhe um sector e uma zona, ou procura uma empresa pelo nome.'));
    lista.appendChild(vazio);
    return;
  }

  for (const c of contactos) {
    const classe = c.email && c.telefone && c.website ? 'dados-completo'
      : (c.email || c.telefone) ? 'dados-bom' : 'dados-fraco';

    const cartao = elemento('article', `empresa ${classe} ${c.seleccionado ? 'marcada' : ''}`);

    // Quadrado de selecao para o Excel.
    const check = elemento('label', 'check');
    const caixa = document.createElement('input');
    caixa.type = 'checkbox';
    caixa.checked = Boolean(c.seleccionado);
    caixa.title = 'Incluir no Excel';
    caixa.addEventListener('change', async () => {
      const r = await window.agente.empresas.selecionar([c.id], caixa.checked);
      if (r?.erro) { caixa.checked = !caixa.checked; return; }
      cartao.classList.toggle('marcada', caixa.checked);
      await atualizarSelecao();
    });
    check.appendChild(caixa);

    const corpo = elemento('div', 'corpo');
    const contentor = elemento('div', 'empresa-com-check');
    cartao.appendChild(contentor);
    contentor.appendChild(check);

    const topo = elemento('div', 'empresa-topo');

    const esquerda = elemento('div');
    esquerda.appendChild(elemento('h3', null, c.nome));

    const etiquetas = elemento('div', 'etiquetas');
    if (c.setor) etiquetas.appendChild(elemento('span', 'etiqueta', c.setor));
    if (c.localidade) etiquetas.appendChild(elemento('span', 'etiqueta', c.localidade));
    // De onde veio. Sem isto, uma empresa encontrada numa busca antiga parecia
    // ter sido encontrada na ultima.
    if (c.origem_pesquisa) etiquetas.appendChild(elemento('span', 'etiqueta origem', c.origem_pesquisa));
    // Empresa sem rua e sem localidade nao pertence a nenhuma zona. Vem das
    // associacoes nacionais, que publicam o nome e o contacto mas nao dizem
    // onde a empresa esta — e dizer isso e melhor do que implicar que sim.
    if (!c.morada && !c.localidade) {
      etiquetas.appendChild(elemento('span', 'etiqueta sem-lugar', 'localização não publicada'));
    }
    esquerda.appendChild(etiquetas);
    topo.appendChild(esquerda);

    const disponiveis = ['telefone', 'email', 'website'].filter((k) => c[k]).length;
    const rotulo = !c.morada ? 'Só nome'
      : disponiveis === 3 ? 'Completo'
        : disponiveis === 2 ? 'Bom'
          : disponiveis === 1 ? 'Parcial' : 'Só morada';
    // Slug sem acentos nem espacos: uma classe CSS com acento e espaco
    // obriga a escapes frágeis.
    const slug = rotulo.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, '-').toLowerCase();
    topo.appendChild(elemento('span', `etiqueta dados dados-${slug}`, rotulo));
    corpo.appendChild(topo);

    const contactos = elemento('div', 'contactos');
    const linha = (rotuloTexto, valor, href) => {
      const l = elemento('div', 'contacto-linha');
      l.appendChild(elemento('span', 'rot', rotuloTexto));
      if (valor) {
        if (href) {
          const a = elemento('a', null, valor);
          a.href = href;
          a.target = '_blank';
          a.rel = 'noreferrer';
          l.appendChild(a);
        } else {
          l.appendChild(elemento('span', null, valor));
        }
      } else {
        l.appendChild(elemento('span', 'faltando', 'nao publicado'));
      }
      contactos.appendChild(l);
    };

    linha('Morada', c.morada, null);
    linha('Telefone', c.telefone, c.telefone ? `tel:${String(c.telefone).replace(/\s/g, '')}` : null);
    linha('Email', c.email, c.email ? `mailto:${c.email}` : null);
    linha('Website', c.website, c.website);
    corpo.appendChild(contactos);

    const accao = elemento('div', 'accao');
    if (c.fonte_url) {
      const mapa = elemento('a', 'mapa-link', 'Ver no OpenStreetMap ↗');
      mapa.href = '#';
      mapa.addEventListener('click', (e) => {
        e.preventDefault();
        window.agente.abrir(c.fonte_url);
      });
      accao.appendChild(mapa);
    }
    accao.appendChild(botaoApagar('contacto', c.id, carregarEmpresas));
    corpo.appendChild(accao);
    contentor.appendChild(corpo);

    lista.appendChild(cartao);
  }
}

async function carregarEmpresas() {
  const pesquisa = $('#emp-filtro').value.trim();
  const origem = $('#emp-origem').value || null;
  const contactos = await window.agente.empresas.listar({
    pesquisa: pesquisa || null, origem, limite: 2000,
  });
  desenharEmpresas(contactos, origem);
}

/** O selector de origem: uma linha por pesquisa ja feita. */
async function carregarOrigens(selecionada = null) {
  const origens = await window.agente.empresas.origens();
  const sel = $('#emp-origem');
  sel.replaceChildren(new Option('Carteira toda', ''));
  for (const o of origens) {
    sel.appendChild(new Option(`${o.origem_pesquisa} (${o.total})`, o.origem_pesquisa));
  }
  if (selecionada && origens.some((o) => o.origem_pesquisa === selecionada)) sel.value = selecionada;
}

async function atualizarStatsEmpresas() {
  const s = await window.agente.empresas.resumo();
  const bloco = $('#stats-empresas');
  bloco.replaceChildren();
  const cartoes = [
    ['Na carteira', s.total],
    ['Com email', s.comEmail],
    ['Com telefone', s.comTelefone],
  ];
  for (const [rotulo, valor] of cartoes) {
    const div = elemento('div', 'estatistica');
    div.appendChild(elemento('b', null, String(valor)));
    div.appendChild(elemento('span', null, rotulo));
    bloco.appendChild(div);
  }
  $('#btn-exportar-xlsx').disabled = !s.total;
}

/* ================================================================== */
/* Abas de trabalho                                                    */
/* ================================================================== */

const estadoAbas = { abaAtual: 'oportunidades' };

function logEm(which, mensagem, classe = '') {
  const pre = document.getElementById(`log-${which}`);
  if (!pre) return;
  pre.appendChild(elemento('span', classe, `${mensagem}\n`));
  pre.scrollTop = pre.scrollHeight;
}

function mostrarPainel(which, abrir) {
  document.getElementById(`painel-log-${which}`).classList.toggle('oculto', !abrir);
}

function cartaoVazio(texto) {
  const v = elemento('div', 'vazio');
  v.appendChild(elemento('p', null, texto));
  return v;
}

/* ---------------------------------------------------------------- */
/* Radar legal                                                       */
/* ---------------------------------------------------------------- */

async function correrRadar() {
  $('#btn-radar').disabled = true;
  $('#log-radar').textContent = '';
  mostrarPainel('radar', true);
  const r = await window.agente.radar.executar();
  $('#btn-radar').disabled = false;
  if (r?.erro) { logEm('radar', `ERRO: ${r.erro}`, 'erro'); return; }
  const x = r.relatorio;
  logEm('radar', '');
  logEm('radar', `Publicados hoje: ${x.publicados}`);
  logEm('radar', `Com matéria de SST: ${x.filtrados}`);
  logEm('radar', `Descartados: ${x.descartados || 0}`);
  if (!x.filtrados && x.descartados) {
    logEm('radar', 'Hoje não saiu legislação de segurança no trabalho. O motivo de cada uma está na lista.');
  }
  logEm('radar', `Diplomas novos: ${x.novos}`);
  logEm('radar', `Com impacto na tua area: ${x.afectam}`, 'ok');
  await carregarRadar();
}

async function carregarRadar() {
  const s = await window.agente.radar.resumo();
  const bloco = $('#stats-radar');
  bloco.replaceChildren();
  // `afectan` é o nome que a base devolve. Antes a interface pedia "afectam" e
// o cartão mostrava "undefined" ao lado de "Afectam-te".
  for (const [rot, v] of [['Vistos', s.total], ['Afectam-te', s.afectan], ['Prazo curto', s.comPrazoCurto], ['Por analisar', s.porAnalisar]]) {
    const d = elemento('div', 'estatistica');
    d.appendChild(elemento('b', null, String(v)));
    d.appendChild(elemento('span', null, rot));
    bloco.appendChild(d);
  }

  const topicos = await window.agente.radar.topicos();
  const sel = $('#radar-topico');
  const anterior = sel.value;
  sel.replaceChildren(new Option('Todos os topicos', ''));
  for (const t of topicos) sel.appendChild(new Option(`${t.rotulo} (${t.total})`, t.rotulo));

  const diplomas = await window.agente.radar.listar({
    soAfecta: $('#radar-so-afeta').checked,
    topico: $('#radar-topico').value || null,
  });
  desenharRadar(diplomas, sel, anterior);
}

function desenharRadar(diplomas, sel, _) {
  const lista = $('#lista-radar');
  lista.replaceChildren();
  // Os descartados vao para o fim, esmagados e com o motivo visivel: um dia
  // sem legislacao de SST e normal, e o utilizador tem de ver porque.
  const relevantes = diplomas.filter((d) => !d.descartado);
  const descartados = diplomas.filter((d) => d.descartado);

  if (!diplomas.length) {
    lista.appendChild(cartaoVazio('Ainda nada registado. Clica em "Verificar Diario da Republica". O radar cresce a cada dia a partir de hoje.'));
    return;
  }

  if (!relevantes.length) {
    const aviso = elemento('div', 'vazio');
    aviso.appendChild(elemento('p',
      `Hoje publicaram-se ${diplomas.length} diplomas na Série I e nenhum tem matéria de segurança no trabalho. `
      + 'Isto é normal — a maior parte do legislação publicada não é de SST. Vê o motivo de cada um em baixo.'));
    lista.appendChild(aviso);
  }

  for (const d of relevantes) {
    const urgente = d.prazo_aplicacao === 'imediata' || d.prazo_aplicacao === 'curto';
    const cartao = elemento('article', `cartao ${d.afeta_atividade ? 'potencial-alto' : 'potencial-baixo'}`);
    const topo = elemento('div', 'cartao-topo');

    const esq = elemento('div');
    esq.appendChild(elemento('h2', 'titulo', d.titulo));
    const meta = elemento('div', 'meta');
    const p = (r, v) => { if (v) { meta.appendChild(elemento('span', null, `${r}: `)); meta.appendChild(elemento('b', null, String(v))); } };
    p('Publicado', dataCurta(d.data_publicacao));
    p('Aplicação', d.data_aplicacao ? dataCurta(d.data_aplicacao) : 'não indicada');
    esq.appendChild(meta);
    topo.appendChild(esq);
    const conf = elemento('div', 'score', String(d.confianca ?? 0));
    conf.appendChild(elemento('small', null, 'confiança'));
    topo.appendChild(conf);
    cartao.appendChild(topo);

    const et = elemento('div', 'etiquetas');
    for (const rot of d.rotulos_topicos || []) et.appendChild(elemento('span', 'etiqueta', rot));
    if (d.prazo_aplicacao) {
      et.appendChild(elemento('span', `etiqueta ${urgente ? 'prazo-perto' : ''}`, `prazo: ${d.prazo_aplicacao}`));
    }
    if (d.afeta_atividade === 1) et.appendChild(elemento('span', 'etiqueta alto', 'afeta clientes'));
    else if (d.afeta_atividade === 0) et.appendChild(elemento('span', 'etiqueta', 'sem relação'));
    if (d.published === 1) et.appendChild(elemento('span', 'etiqueta', 'por analisar'));
    cartao.appendChild(et);

    if (d.o_que_muda) cartao.appendChild(elemento('p', 'justificacao', d.o_que_muda));
    if (d.acao_recomendada) {
      const a = elemento('p', 'accao-texto');
      a.appendChild(elemento('strong', null, '→ '));
      a.appendChild(document.createTextNode(d.acao_recomendada));
      cartao.appendChild(a);
    }
    if (d.oportunidade_comercial) {
      cartao.appendChild(elemento('p', 'justificacao', `Oportunidade: ${d.oportunidade_comercial}`));
    }

    const accao = elemento('div', 'accao');
    accao.appendChild(elemento('div', 'accao-texto'));
    const link = elemento('a', 'link-oficial', 'Abrir no Diário da República ↗');
    link.href = '#';
    link.addEventListener('click', (e) => { e.preventDefault(); window.agente.abrir(d.url); });
    accao.appendChild(link);
    accao.appendChild(botaoApagar('diploma', d.id, carregarRadar));

    // Do diploma para o laboratorio, sem copiar e colar a mao.
    const paraConteudos = elemento('button', 'btn btn-secundario', 'Criar conteúdo →');
    paraConteudos.title = 'Manda este diploma para a aba de Conteúdos';
    paraConteudos.addEventListener('click', () => enviarDiplomaParaConteudos(d));
    accao.appendChild(paraConteudos);

    cartao.appendChild(accao);
    lista.appendChild(cartao);
  }

  if (descartados.length) {
    const bloco = elemento('details', 'bloco-descartados');
    const resumo = elemento('summary', null,
      `${descartados.length} diploma(s) publicados hoje sem matéria de SST — ver motivo`);
    bloco.appendChild(resumo);
    for (const d of descartados) {
      const l = elemento('div', 'descartado-linha');
      const t = elemento('span', null, d.titulo);
      const link = elemento('a', null, 'abrir ↗');
      link.href = '#';
      link.addEventListener('click', (e) => { e.preventDefault(); window.agente.abrir(d.url); });
      l.appendChild(t);
      l.appendChild(elemento('em', null, d.motivo_descarte || 'sem relação'));
      l.appendChild(link);
      // Descartado tambem se apaga — sem isto, nao havia forma de limpar o radar.
      l.appendChild(botaoApagar('diploma', d.id, carregarRadar));
      bloco.appendChild(l);
    }
    lista.appendChild(bloco);
  }
}

/* ---------------------------------------------------------------- */
/* Espiao de competencia                                              */
/* ---------------------------------------------------------------- */

async function analisarConcorrente() {
  const site = $('#espiao-site').value.trim();
  if (!site) { logEm('espiao', 'Escreve o site do concorrente.', 'erro'); mostrarPainel('espiao', true); return; }
  $('#btn-espiao').disabled = true;
  mostrarPainel('espiao', true);
  logEm('espiao', `A ler ${site}…`);
  const r = await window.agente.espiao.analisar({ site, nome: $('#espiao-nome').value.trim() });
  $('#btn-espiao').disabled = false;
  if (r?.erro) { logEm('espiao', `ERRO: ${r.erro}`, 'erro'); return; }
  logEm('espiao', `Analisado com confiança ${r.analise.confianca}.`, 'ok');
  await carregarEspiao();
  mostrarAnalise(r.analise, r.concorrente, r.alteracoes);
}

/**
 * Mostra a analise de UM concorrente, sem destruir o resto da lista.
 * Regressao: a versao anterior desenhava o cartao e depois chamava
 * desenharConcorrentes(), que fazia replaceChildren() e apagava-o.
 */
function mostrarAnalise(analise, concorrente, alteracoes) {
  const lista = $('#lista-espiao');
  const detalhe = elemento('article', 'cartao potencial-alto');
  detalhe.id = 'analise-detalhe';

  detalhe.appendChild(elemento('h2', 'titulo', analise.nome_empresa || (concorrente && concorrente.chave)));
  const meta = elemento('div', 'meta');
  const m = elemento('span', null, 'Confiança: ');
  meta.appendChild(m);
  meta.appendChild(elemento('b', null, `${analise.confianca}/100`));
  detalhe.appendChild(meta);

  if (analise.posicionamento) detalhe.appendChild(elemento('p', 'justificacao', analise.posicionamento));

  const linha = (rotulo, valor) => {
    if (!valor) return;
    const p = elemento('p', 'accao-texto');
    p.appendChild(elemento('strong', null, `${rotulo}: `));
    p.appendChild(document.createTextNode(valor));
    detalhe.appendChild(p);
  };
  linha('Ponto forte', analise.ponto_forte);
  linha('Lacuna', analise.lacuna);

  if (analise.servicos?.length) {
    const et = elemento('div', 'etiquetas');
    for (const sv of analise.servicos.slice(0, 12)) et.appendChild(elemento('span', 'etiqueta', sv));
    detalhe.appendChild(et);
  }
  if (analise.quem_afeta?.length) {
    const et = elemento('div', 'etiquetas');
    et.appendChild(elemento('span', 'etiqueta alto', 'Afeta'));
    for (const q of analise.quem_afeta.slice(0, 5)) et.appendChild(elemento('span', 'etiqueta', q));
    detalhe.appendChild(et);
  }
  if (alteracoes) {
    detalhe.appendChild(elemento('p', 'justificacao',
      `Desde a última captura: ${(alteracoes.novos || []).join(', ') || 'nenhum serviço novo'}`));
  }
  if (analise.erro) detalhe.appendChild(elemento('p', 'justificacao', `Aviso: ${analise.erro}`));

  // Abre o site oficial num sitio onde se possa confirmar.
  const accao = elemento('div', 'accao');
  const link = elemento('a', 'link-oficial', 'Abrir o site ↗');
  link.href = '#';
  link.addEventListener('click', (e) => { e.preventDefault(); window.agente.abrir(concorrente.chave ? `https://${concorrente.chave}` : '#'); });
  accao.appendChild(link);
  detalhe.appendChild(accao);

  const anterior = $('#analise-detalhe');
  if (anterior) anterior.replaceWith(detalhe);
  else lista.insertBefore(detalhe, lista.firstChild);
}

async function carregarEspiao() {
  await desenharConcorrentes(await window.agente.espiao.concorrentes());
}

async function desenharConcorrentes(listaConc) {
  const lista = $('#lista-espiao');
  // Nao se toca no cartao de analise: so se remove a lista de concorrentes.
  let zona = $('#lista-concorrentes');
  if (!zona) {
    zona = elemento('div');
    zona.id = 'lista-concorrentes';
    lista.appendChild(zona);
  }
  zona.replaceChildren();

  if (!listaConc.length) {
    if (!lista.firstChild || lista.firstChild.id !== 'analise-detalhe') {
      zona.appendChild(cartaoVazio('Ainda não vigiaste nenhum concorrente. Escreve um site acima.'));
    }
    return;
  }

  zona.appendChild(elemento('h3', 'titulo', `Concorrentes vigiados (${listaConc.length})`));
  for (const c of listaConc) {
    const linha = elemento('article', 'empresa');
    const topo = elemento('div', 'empresa-topo');
    topo.appendChild(elemento('h3', null, c.nome));
    const btn = elemento('button', 'btn btn-secundario', 'Analisar de novo');
    btn.addEventListener('click', () => {
      $('#espiao-site').value = c.site;
      $('#espiao-nome').value = c.nome;
      analisarConcorrente();
    });
    topo.appendChild(btn);
    linha.appendChild(topo);

    const accao = elemento('div', 'accao');
    accao.appendChild(elemento('div', 'accao-texto', `Última captura: ${dataCurta(c.ultima_captura)}`));
    const site = elemento('a', 'link-oficial', c.site);
    site.href = '#';
    site.addEventListener('click', (e) => { e.preventDefault(); window.agente.abrir(c.site); });
    accao.appendChild(site);
    accao.appendChild(botaoApagar('concorrente', c.id, async () => {
      await carregarEspiao();
      const detalhe = $('#analise-detalhe');
      if (detalhe) detalhe.remove();
    }));
    linha.appendChild(accao);
    zona.appendChild(linha);
  }
}

async function relatorioComparativo() {
  try {
    logEm('espiao', 'A comparar…');
    const r = await window.agente.espiao.relatorio();

    if (r.vazio) {
      // Mensagem no sitio onde o utilizador esta a olhar, nao num painel lateral.
      const lista = $('#lista-espiao');
      lista.replaceChildren();
      lista.appendChild(cartaoVazio(
        'Ainda não há concorrentes vigiados. Escreve um site acima e clica em "Analisar site" — '
        + 'o relatório comparativo mostra o que nenhum deles oferece.',
      ));
      logEm('espiao', 'Sem concorrentes vigiados: analisa um site primeiro.');
      return;
    }

  const lista = $('#lista-espiao');
  const cartao = elemento('article', 'cartao potencial-alto');
  cartao.id = 'relatorio-cartao';
  cartao.appendChild(elemento('h2', 'titulo', 'Relatório comparativo'));
  cartao.appendChild(elemento('p', 'justificacao',
    `${r.concorrentes.length} concorrente(s) analisado(s). O que nenhum deles oferece é onde podes competir sem comparar preço.`));

  if (r.servicosSemNinguem?.length) {
    const et = elemento('div', 'etiquetas');
    for (const s of r.servicosSemNinguem) et.appendChild(elemento('span', 'etiqueta alto', s));
    cartao.appendChild(et);
  }
    const anterior = $('#relatorio-cartao');
    if (anterior) anterior.replaceWith(cartao);
    else lista.insertBefore(cartao, lista.firstChild);
    logEm('espiao', 'Relatório pronto.', 'ok');
  } catch (erro) {
    console.error('[relatorio]', erro);
    $('#lista-espiao').replaceChildren();
    $('#lista-espiao').appendChild(cartaoVazio(`O relatório falhou: ${erro.message}`));
    logEm('espiao', `ERRO: ${erro.message}`, 'erro');
  }
}

/* ---------------------------------------------------------------- */
/* Leitor de documentos                                               */
/* ---------------------------------------------------------------- */

async function analisarDocumento() {
  const escolha = await window.agente.leitor.abrir();
  if (escolha.cancelado) return;
  $('#btn-leitor').disabled = true;
  $('#log-leitor').textContent = '';
  mostrarPainel('leitor', true);
  logEm('leitor', `A analisar ${escolha.nome}…`);
  const comIA = $('#leitor-com-ia').checked;
  const r = await window.agente.leitor.analisar(escolha.caminho, comIA);
  $('#btn-leitor').disabled = false;
  if (r?.erro) { logEm('leitor', `ERRO: ${r.erro}`, 'erro'); return; }
  logEm('leitor', `Analisado em ${r.segundos}s (${r.paginas || '?'} páginas, ${comIA ? 'com IA' : 'modo gratuito'}).`, 'ok');
  await carregarLeitor();
  mostrarAnaliseDocumento(r.analise, escolha.nome);
}

function mostrarAnaliseDocumento(a, nome) {
  const lista = $('#lista-leitor');
  lista.replaceChildren();
  const cartao = elemento('article', 'cartao potencial-alto');
  cartao.appendChild(elemento('h2', 'titulo', `${nome} — ${a.tipo_documento}`));
  cartao.appendChild(elemento('p', 'justificacao', a.resumo));

  const secao = (titulo, itens, formato) => {
    if (!itens || !itens.length) return;
    const h = elemento('h3', 'titulo', `${titulo} (${itens.length})`);
    cartao.appendChild(h);
    const ul = elemento('div', 'contactos');
    for (const i of itens) {
      const li = elemento('div', 'contacto-linha');
      li.appendChild(elemento('span', null, typeof i === 'string' ? `• ${i}` : `• ${formato(i)}`));
      ul.appendChild(li);
    }
    cartao.appendChild(ul);
  };

  secao('Perguntas a esclarecer antes de assumir', a.pontos_a_esclarecer);
  secao('Riscos contratuais', a.riscos_contratuais);
  secao('Obrigações', a.obrigacoes, (o) => `${o.obrigacao}${o.prazo ? ` — prazo: ${o.prazo}` : ''}${o.critico ? ' [CRÍTICO]' : ''}`);
  secao('Documentos em falta', a.documentos_em_falta);
  secao('Critérios de aceitação', a.criterios_aceitacao);
  secao('Exigências legais', a.exigencias_legais);
  secao('Oportunidades', a.oportunidades);
  if (a.valores?.length) {
    secao('Valores', a.valores, (v) => `${v.descricao}: ${v.valor} ${v.unidade || ''} ${v.nota || ''}`);
  }
  lista.appendChild(cartao);
}

async function carregarLeitor() {
  const docs = await window.agente.leitor.documentos();
  const sel = $('#leitor-filtro');
  sel.replaceChildren(new Option('Todos os documentos', ''));
  for (const d of docs) {
    sel.appendChild(new Option(`${d.nome} — ${dataCurta(d.criado_em)}`, String(d.id)));
  }

  const lista = $('#lista-leitor');
  lista.replaceChildren();
  if (!docs.length) {
    lista.appendChild(cartaoVazio('Ainda não analisaste nenhum documento.'));
    return;
  }
  for (const d of docs) {
    const linha = elemento('article', 'empresa');
    linha.appendChild(elemento('h3', null, d.nome));
    const et = elemento('div', 'etiquetas');
    et.appendChild(elemento('span', 'etiqueta', d.tipo_documento || (d.estado === 'erro' ? 'erro' : 'analisado')));
    if (d.paginas) et.appendChild(elemento('span', 'etiqueta', `${d.paginas} pág.`));
    linha.appendChild(et);
    if (d.estado === 'erro') {
      linha.appendChild(elemento('p', 'justificacao', d.erro));
    } else {
      linha.appendChild(elemento('p', 'justificacao', d.resumo || ''));
      const accao = elemento('div', 'accao');
      const btn = elemento('button', 'btn btn-secundario', 'Ver análise');
      btn.addEventListener('click', () => mostrarAnaliseDocumento(d.analise, d.nome));
      accao.appendChild(btn);
      accao.appendChild(botaoApagar('documento', d.id, carregarLeitor));
      linha.appendChild(accao);
    }
    lista.appendChild(linha);
  }
}

/* ---------------------------------------------------------------- */
/* Laboratorio de conteúdos                                           */
/* ---------------------------------------------------------------- */

let estadoLabOrigem = null;

let formatosJaCarregados = false;
/**
 * Mostra quanto resta do dia e trava a geracao se ja nao ha.
 *
 * Sem isto, esgota-se o dia a meio de uma geracao e o utilizador so sabe
 * quando metade dos formatos ja falhou.
 */
async function mostrarOrcamento() {
  const o = await window.agente.lab.orcamento();
  const aviso = $('#lab-aviso-quota');
  const btn = $('#btn-lab');
  const contador = $('#lab-orcamento');
  if (contador) {
    contador.textContent = `${o.restantes} de ${o.teto} chamadas gratuitas hoje`;
  }

  if (o.esgotado) {
    aviso.classList.remove('oculto');
    aviso.textContent =
      'Já usaste as 50 chamadas gratuitas de hoje. Repõem-se às 01:00.\n'
      + 'Para 1000 chamadas por dia, adiciona 10 créditos em openrouter.ai/credits.';
    btn.disabled = true;
  } else if (o.kritico) {
    aviso.classList.remove('oculto');
    aviso.textContent = `Restam ${o.restantes} chamadas hoje. Cada formato pedido gasta uma — `
      + 'os cinco formatos são cinco chamadas.';
    btn.disabled = false;
  } else {
    aviso.classList.add('oculto');
    btn.disabled = false;
  }
  return o;
}

async function prepararLab() {
  if (formatosJaCarregados) {
    await mostrarOrcamento();
    return;
  }
  formatosJaCarregados = true;
  const formatos = await window.agente.lab.formatos();
  const caixa = $('#lab-formatos');
  caixa.replaceChildren();
  for (const f of formatos) {
    const l = elemento('label', 'check');
    const c = document.createElement('input');
    c.type = 'checkbox';
    c.value = f.chave;
    c.checked = true;
    l.appendChild(c);
    l.appendChild(document.createTextNode(f.rotulo));
    caixa.appendChild(l);
  }
}

async function gerarConteudos() {
  const fonte = $('#lab-fonte').value.trim();
  const tema = $('#lab-tema').value.trim() || fonte.slice(0, 60);
  if (!fonte) { logEm('lab', 'Cole uma fonte de texto.', 'erro'); mostrarPainel('lab', true); return; }
  const formatos = [...document.querySelectorAll('#lab-formatos input:checked')].map((i) => i.value);

  // Nao começar se não há quota — metade dos formatos ia falhar.
  const orc = await mostrarOrcamento();
  if (orc.esgotado) {
    logEm('lab', 'Sem chamadas gratuitas hoje. Repõem-se às 01:00.', 'erro');
    return;
  }
  if (formatos.length > orc.restantes) {
    logEm('lab', `Pediste ${formatos.length} formatos mas só restam ${orc.restantes} chamadas hoje. `
      + `Vais ficar com ${formatos.length - orc.restantes} em erro.`, 'erro');
  }

  $('#btn-lab').disabled = true;
  $('#log-lab').textContent = '';
  mostrarPainel('lab', true);
  logEm('lab', 'A gerar… (cada formato é uma chamada ao modelo, pode demorar)');
  const r = await window.agente.lab.gerar({ fonte, tema, formatos, origem: estadoLabOrigem });
  estadoLabOrigem = null;
  $('#btn-lab').disabled = false;
  if (!r.ok) { logEm('lab', `ERRO: ${r.erro}`, 'erro'); return; }
  logEm('lab', `Gerados ${r.gerados.filter((g) => !g.erro).length} conteúdos.`, 'ok');
  if (r.evitadosRepeticao) logEm('lab', `Tinha ${r.evitadosRepeticao} peça(s) sobre este tema — instructed to avoid repeating.`);
  await desenharConteudos(r.gerados, tema);
  await mostrarOrcamento();

  // Falhas de quota explicam-se uma a uma, com o botão de tentar só essa.
  const falhados = (r.gerados || []).filter((g) => g.erro);
  for (const g of falhados) {
    logEm('lab', `${g.rotulo}: ${g.erro}`, 'erro');
  }
  if (falhados.length && falhados.length < r.gerados.length) {
    logEm('lab', 'Os que correram bem estão no ecrã. Podes pedir de novo só os que faltam.', 'ok');
  }
}

async function desenharConteudos(gerados, tema) {
  const lista = $('#lista-lab');
  lista.replaceChildren();
  for (const g of gerados) {
    const cartao = elemento('article', 'cartao potencial-medio');
    cartao.appendChild(elemento('h2', 'titulo', `${g.rotulo} — ${tema}`));
    if (g.erro) { cartao.appendChild(elemento('p', 'justificacao', `ERRO: ${g.erro}`)); lista.appendChild(cartao); continue; }
    const corpo = elemento('pre', 'texto-gerado', g.texto);
    cartao.appendChild(corpo);
    if (g.afirmacoes_sem_fonte?.length) {
      const p = elemento('p', 'accao-texto alerta');
      p.appendChild(elemento('strong', null, `⚠ ${g.afirmacoes_sem_fonte.length} afirmação(ões) a confirmar na fonte: `));
      p.appendChild(document.createTextNode(g.afirmacoes_sem_fonte[0].slice(0, 200)));
      cartao.appendChild(p);
    }
    const accao = elemento('div', 'accao');
    const copiar = elemento('button', 'btn btn-secundario', 'Copiar');
    copiar.addEventListener('click', async () => {
      await navigator.clipboard.writeText(g.texto);
      copiar.textContent = 'Copiado ✓';
      setTimeout(() => { copiar.textContent = 'Copiar'; }, 1500);
    });
    accao.appendChild(copiar);
    if (g.id) {
      accao.appendChild(botaoApagar('conteudo', g.id, carregarArquivoLab));
    }
    cartao.appendChild(accao);
    lista.appendChild(cartao);
  }
  await carregarArquivoLab();
}

/**
 * Arquivo de conteudos.
 *
 * Sem isto, os conteudos gerados desapareciam ao fechar a app: nao havia
 * forma de os voltar a ver nem de os apagar.
 */
async function carregarArquivoLab() {
  const registos = await window.agente.lab.arquivo({ limite: 60 });
  const lista = $('#lista-lab');
  let bloco = document.getElementById('arquivo-lab');
  if (!bloco) {
    bloco = elemento('div');
    bloco.id = 'arquivo-lab';
    lista.appendChild(bloco);
  }
  bloco.replaceChildren();
  if (!registos.length) return;

  bloco.appendChild(elemento('h3', 'titulo', `Arquivo (${registos.length})`));
  for (const c of registos) {
    const linha = elemento('article', 'empresa');
    const topo = elemento('div', 'empresa-topo');
    const esq = elemento('div');
    esq.appendChild(elemento('h3', null, c.tema));
    const et = elemento('div', 'etiquetas');
    et.appendChild(elemento('span', 'etiqueta', (c.formato || '').replace('curto', 'Publicação curta').replace('linkedin', 'Artigo LinkedIn')));
    et.appendChild(elemento('span', 'etiqueta', new Date(c.criado_em).toLocaleDateString('pt-PT')));
    if (c.fonte && c.fonte.indexOf('diploma:') === 0) {
      et.appendChild(elemento('span', 'etiqueta alto', 'vindo do Radar'));
    }
    esq.appendChild(et);
    topo.appendChild(esq);
    linha.appendChild(topo);

    const accao = elemento('div', 'accao');
    const ver = elemento('button', 'btn btn-secundario', 'Ver texto');
    ver.addEventListener('click', () => {
      const corpo = linha.querySelector('.texto-gerado');
      if (corpo) { corpo.remove(); ver.textContent = 'Ver texto'; return; }
      const pre = elemento('pre', 'texto-gerado', c.texto);
      linha.insertBefore(pre, accao);
      ver.textContent = 'Esconder';
    });
    accao.appendChild(ver);
    accao.appendChild(botaoApagar('conteudo', c.id, carregarArquivoLab));
    linha.appendChild(accao);
    bloco.appendChild(linha);
  }
}

async function sugerirTemas() {
  mostrarPainel('lab', true);
  logEm('lab', 'A sugerir temas…');
  const r = await window.agente.lab.sugerir();
  if (!r.ok) { logEm('lab', `ERRO: ${r.erro}`, 'erro'); return; }
  if (!r.sugestoes.length) { logEm('lab', 'Ainda não há arquivo para sugerir a partir dele.'); return; }
  logEm('lab', '');
  for (const s of r.sugestoes) logEm('lab', `• ${s.tema} — ${s.porque}`);
}

/* ================================================================== */
/* Aba: apagar resultados                                             */
/* ================================================================== */

const GRUPOS_APAGAR = [
  { tipo: 'oportunidade', nome: 'Oportunidades', nota: 'Concursos e apoios encontrados pelo agente. Voltam a aparecer na próxima pesquisa.' },
  { tipo: 'diploma', nome: 'Diplomas do radar', nota: 'Histórico de legislação analisada. Recomeça a acumular a partir de hoje.' },
  { tipo: 'contacto', nome: 'Empresas da carteira', nota: 'Atenção: empresas que adicionaste à mão desaparecem e não voltam sozinhas.' },
  { tipo: 'concorrente', nome: 'Concorrentes', nota: 'Sites vigiados e as capturas de cada um.' },
  { tipo: 'documento', nome: 'Documentos analisados', nota: 'Análises guardadas do Leitor. O ficheiro original não é tocado.' },
  { tipo: 'conteudo', nome: 'Conteúdos gerados', nota: 'Artigos, guiões e FAQs já escritos. Não se podem recuperar.' },
];

async function prepararLimpeza() {
  const contagens = await window.agente.dados.contagens();
  const lista = $('#lista-limpeza');
  lista.replaceChildren();

  for (const g of GRUPOS_APAGAR) {
    const n = contagens[g.tipo] || 0;
    const cartao = elemento('div', 'grupo-apagar');
    const esq = elemento('div');
    esq.appendChild(elemento('div', 'nome', `${g.nome} (${n})`));
    esq.appendChild(elemento('div', 'nota', g.nota));
    cartao.appendChild(esq);

    const accoes = elemento('div', 'acoes');
    const btn = elemento('button', 'btn btn-perigo', 'Apagar tudo');
    btn.disabled = !n;
    btn.addEventListener('click', () => confirmarLimpeza(g, n));
    accoes.appendChild(btn);
    cartao.appendChild(accoes);
    lista.appendChild(cartao);
  }
}

/** Apagar e irreversivel: confirma, e so depois e que acontece. */
function confirmarLimpeza(grupo, total) {
  const aviso = document.createElement('div');
  aviso.className = 'aviso-apagar';
  aviso.style.margin = '10px 18px';
  aviso.textContent = `Vai apagar ${total} registo(s) de "${grupo.nome}". Isto não pode ser desfeito.`;

  const confirmar = elemento('button', 'btn btn-perigo', `Sim, apagar ${total}`);
  const cancelar = elemento('button', 'btn btn-secundario', 'Cancelar');

  const linha = elemento('div', 'linha');
  linha.style.margin = '10px 18px';
  linha.appendChild(confirmar);
  linha.appendChild(cancelar);
  aviso.appendChild(linha);

  const anterior = $('#confirmacao-apagar');
  if (anterior) anterior.remove();
  aviso.id = 'confirmacao-apagar';
  document.querySelector('#aba-limpeza').insertBefore(aviso, $('#lista-limpeza'));

  cancelar.addEventListener('click', () => aviso.remove());
  confirmar.addEventListener('click', async () => {
    confirmar.disabled = true;
    const r = await window.agente.dados.limpar(grupo.tipo);
    aviso.remove();
    if (r?.erro) { mostrarErro(grupo.nome, r.erro); return; }
    await recarregarTudo();
    prepararLimpeza();
  });
}

/** Botao de apagar num cartao, sem chegar ao painel de limpeza. */
function botaoApagar(tipo, id, aoTerminar) {
  const btn = elemento('button', 'btn-apagar', 'apagar');
  btn.title = 'Apagar este resultado';
  btn.addEventListener('click', async () => {
    btn.disabled = true;
    btn.textContent = 'a apagar…';
    const r = await window.agente.dados.apagar(tipo, id);
    if (r?.erro) { btn.disabled = false; btn.textContent = 'apagar'; return; }
    if (aoTerminar) await aoTerminar();
  });
  return btn;
}

async function recarregarTudo() {
  const aba = estadoAbas.abaAtual;
  const acao = {
    oportunidades: carregar,
    empresas: carregarEmpresas,
    // O radar carrega duas coisas: o historico de diplomas e a lista de topicos.
    radar: () => Promise.all([carregarRadar(), carregarLegislacao(), carregarTopicosConfig()]).then(() => {}),
    espiao: carregarEspiao,
    leitor: carregarLeitor,
  }[aba];
  if (acao) await acao();
  if (aba === 'oportunidades') await atualizarEstatisticas();
  if (aba === 'empresas') await atualizarStatsEmpresas();
}

/**
 * Manda um diploma do radar para a aba de Conteúdos.
 *
 * Vai o texto OFICIAL (título e ementa do Diário da República) e o link, não a
 * análise da IA. A análise é opinião do modelo; se a alimentássemos, o erro
 * seria repetido em todas as publicações sem que nada o indicasse. A
 * ementa é a fonte primária, e o laboratório sabe marcar o que não consegue
 * confirmar.
 */
function enviarDiplomaParaConteudos(diploma) {
  const partes = [
    `DIPLOMA: ${diploma.titulo}`,
    diploma.data_publicacao ? `Publicado em: ${diploma.data_publicacao}` : null,
    '',
    'EMENTA OFICIAL:',
    diploma.ementa || '(o feed do Diario da Republica nao traz ementa para este diploma)',
    '',
    `FONTE OFICIAL: ${diploma.url}`,
  ].filter((p) => p !== null);

  $('#lab-fonte').value = partes.join('\n');
  $('#lab-tema').value = diploma.titulo;
  // O arquivo de conteudos regista de onde veio, para se saber depois.
  estadoLabOrigem = `diploma: ${diploma.referencia || diploma.titulo}`;

  mostrarAba('lab');

  mostrarPainel('lab', true);
  $('#log-lab').textContent = '';
  logEm('lab', `Diploma "${diploma.titulo}" colocado na caixa de fonte.`);
  logEm('lab', 'Confere o texto, escreve o tema se quiseres e clica em "Gerar conteudos".');
  logEm('lab', 'O texto vem da ementa oficial do Diario da Republica — nao da analise da IA.');
}

/* ================================================================== */
/* Temas de pesquisa — o mesmo painel em todas as abas                  */
/* ================================================================== */

const ABAS_TEMAS = [
  { aba: 'empresas', rotulo: 'Empresas' },
  { aba: 'espiao', rotulo: 'Concorrentes' },
  { aba: 'leitor', rotulo: 'Leitor' },
  { aba: 'lab', rotulo: 'Conteúdos' },
];

/** Como cada aba usa os termos, escrito no painel para não haver dúvidas. */
const USO_DOS_TEMAS = {
  empresas: 'os termos são procurados no nome das empresas, dentro da zona ou concelho escolhido',
  espiao: 'os termos acrescentam-se às palavras de serviço lidas nos sites dos concorrentes',
  leitor: 'as frases que falam dos termos são destacadas na leitura do documento',
  lab: 'os termos entram nas sugestões de próximos temas a escrever',
};

/**
 * Monta o painel de temas dentro de um contentor.
 *
 * E o MESMO painel em todas as abas, gerado em codigo em vez de repetido no
 * HTML: assim nao ha quatro copias para manter em dia. O radar tem o seu
 * proprio painel porque e o unico que cria temas.
 */
/** Os elementos do painel de cada aba, para nao os ir procurar ao DOM sempre. */
const paineisTemas = {};

function montarPainelTemas(contentor, aba) {
  contentor.replaceChildren();
  const detalhe = elemento('details');
  const resumo = elemento('summary', null, `Temas de pesquisa desta aba (${ABAS_TEMAS.find((a) => a.aba === aba)?.rotulo || aba})`);
  const contador = elemento('span', 'contagem-temas', '0');
  resumo.appendChild(contador);
  detalhe.appendChild(resumo);

  const dica = elemento('p', 'dica');
  detalhe.appendChild(dica);

  const lista = elemento('div', 'lista-temas');
  lista.id = `lista-temas-${aba}`;
  detalhe.appendChild(lista);

  const abrir = elemento('div', 'link-para-temas');
  const botao = elemento('button', 'btn btn-secundario', 'Gerir temas no Radar →');
  botao.addEventListener('click', () => {
    mostrarAba('radar');
    const painel = document.querySelector('#aba-radar .painel-topicos details');
    if (painel) painel.open = true;
  });
  abrir.appendChild(botao);
  detalhe.appendChild(abrir);

  contentor.appendChild(detalhe);
  paineisTemas[aba] = { contador, dica, lista };
  return paineisTemas[aba];
}

async function desenharTemas(aba) {
  const contentor = document.getElementById(`temas-${aba}`);
  if (!contentor) return;
  // O painel so e construido uma vez; nas seguinte so se redesenha a lista.
  const alvo = paineisTemas[aba] || montarPainelTemas(contentor, aba);
  const todos = await window.agente.radar.topicosConfig();

  alvo.dica.textContent = `${USO_DOS_TEMAS[aba]}. `
    + 'Os temas criam-se no Radar; aqui só vês os que estão marcados para esta aba.';

  const meus = todos.filter((t) => (t.abasLista || ['radar']).includes(aba));
  alvo.contador.textContent = String(meus.length);
  alvo.lista.replaceChildren();

  if (!meus.length) {
    alvo.lista.appendChild(elemento('p', 'dica', 'Nenhum tema marcado para esta aba.'));
    return;
  }

  for (const t of meus) {
    const linha = elemento('div', 'topico-linha');
    const check = document.createElement('input');
    check.type = 'checkbox';
    check.checked = true;
    check.title = 'Deixar de usar nesta aba (continua no Radar)';
    check.addEventListener('change', async () => {
      const abas = (t.abasLista || ['radar']).filter((a) => (a === aba) === check.checked);
      const r = await window.agente.radar.guardarTopico({
        nome: t.nome, termos: t.termos.join(','), abas,
      });
      if (r?.erro) { check.checked = !check.checked; return; }
      await desenharTemas(aba);
    });
    linha.appendChild(check);
    linha.appendChild(elemento('span', 'nome', t.nome));
    const termos = Array.isArray(t.termos) ? t.termos : String(t.termos || '').split(',');
    linha.appendChild(elemento('span', 'termos', `${termos.length} termos`));
    alvo.lista.appendChild(linha);
  }
}


/* ================================================================== */
/* Radar: legislacao em vigor de cada tema                             */
/* ================================================================== */

async function carregarLegislacao() {
  const topicoSel = $('#radar-topico').value || null;
  const grupos = await window.agente.radar.legislacao(topicoSel);
  const lista = $('#lista-legislacao');
  const datalist = $('#legislacao-topicos-lista');
  const campoTopico = $('#legislacao-topico');

  datalist.replaceChildren();
  for (const g of grupos) {
    datalist.appendChild(new Option(g.topico, g.topico));
    // Preenche o tema pelo filtro ja escolhido: escrever o nome do tema duas
    // vezes para juntar um diploma e o tipo de coisa que se perde.
    if (topicoSel && g.topico === topicoSel && !campoTopico.value) campoTopico.value = g.topico;
  }

  const total = grupos.reduce((n, g) => n + g.base.length + g.guardado.length + g.vista.length, 0);
  $('#legislacao-contagem').textContent = `${total} diplomas`;

  lista.replaceChildren();
  if (!grupos.length) {
    lista.appendChild(cartaoVazio('Ainda não há legislação registada. Escolhe um tema e junta um diploma.'));
    return;
  }

  for (const g of grupos) {
    if (!g.base.length && !g.guardado.length && !g.vista.length) continue;
    const bloco = elemento('div', 'legislacao-grupo');
    bloco.appendChild(elemento('h3', 'titulo-pequeno', g.topico));

    for (const d of [...g.guardado, ...g.vista, ...g.base]) {
      const linha = elemento('div', 'legislacao-linha');
      linha.appendChild(elemento('span', 'referencia', d.referencia));
      if (d.designacao) linha.appendChild(elemento('span', 'designacao', d.designacao));
      linha.appendChild(elemento('span', 'etiqueta', d.origem === 'base' ? 'de referência'
        : d.origem === 'vista' ? 'vista pelo radar' : 'acrescentada'));

      if (d.url) {
        const link = elemento('a', null, 'abrir ↗');
        link.href = '#';
        link.addEventListener('click', (e) => { e.preventDefault(); window.agente.abrir(d.url); });
        linha.appendChild(link);
      } else {
        // Sem endereço para links: o Diário da República não tem um por diploma
        // que se possa escrever à mão. Abre-se a legislação consolidada e
        // copia-se a referência — melhor do que um link errado.
        const copiar = elemento('button', 'btn-apagar', 'copiar');
        copiar.title = 'Copiar a referência';
        copiar.addEventListener('click', async () => {
          try {
            await navigator.clipboard.writeText(d.referencia);
            copiar.textContent = 'copiado';
            setTimeout(() => { copiar.textContent = 'copiar'; }, 1500);
          } catch {
            copiar.textContent = d.referencia;
          }
        });
        linha.appendChild(copiar);
      }

      if (d.origem === 'guardado') {
        linha.appendChild(botaoApagar('legislacao', d.id, carregarLegislacao));
      }
      bloco.appendChild(linha);
    }
    lista.appendChild(bloco);
  }

  const verificar = elemento('a', 'link-oficial', 'Confirmar legislação em vigor no Diário da República ↗');
  verificar.href = '#';
  verificar.addEventListener('click', (e) => {
    e.preventDefault();
    window.agente.abrir('https://diariodarepublica.pt/dr/legislacao-consolidada');
  });
  lista.appendChild(verificar);
}

async function guardarLegislacao() {
  const topico = $('#legislacao-topico').value.trim();
  const referencia = $('#legislacao-referencia').value.trim();
  if (!topico || !referencia) {
    logEm('radar', 'Escreve o tema e a referência do diploma.', 'erro');
    return;
  }
  const r = await window.agente.radar.guardarLegislacao({
    topico, referencia,
    designacao: $('#legislacao-designacao').value.trim(),
    url: $('#legislacao-url').value.trim(),
  });
  if (r?.erro) { logEm('radar', `ERRO: ${r.erro}`, 'erro'); return; }
  $('#legislacao-referencia').value = '';
  $('#legislacao-designacao').value = '';
  $('#legislacao-url').value = '';
  await carregarLegislacao();
  logEm('radar', `${referencia} juntado a "${topico}".`, 'ok');
}

/* ================================================================== */
/* Radar: topicos que se quer vigiar                                   */
/* ================================================================== */

async function carregarTopicosConfig() {
  const topicos = await window.agente.radar.topicosConfig();
  const activos = topicos.filter((t) => t.ativo).length;
  const contador = document.getElementById('topicos-contagem');
  if (contador) contador.textContent = String(activos);
  const caixa = document.getElementById('topicos-config');
  caixa.replaceChildren();

  for (const t of topicos) {
    const linha = elemento('div', `topico-linha ${t.ativo ? '' : 'desligado'}`);

    const check = document.createElement('input');
    check.type = 'checkbox';
    check.checked = Boolean(t.ativo);
    check.title = t.ativo ? 'Desligar' : 'Ligar';
    check.addEventListener('change', async () => {
      await window.agente.radar.alternarTopico(t.id, check.checked);
      await carregarTopicosConfig();
    });
    linha.appendChild(check);

    linha.appendChild(elemento('span', 'nome', t.nome));

    const termos = Array.isArray(t.termos)
      ? t.termos
      : String(t.termos || '').split(',');
    linha.appendChild(elemento('span', 'termos', `${termos.length} termos: ${termos.slice(0, 6).join(', ')}…`));

    if (t.predefinido) {
      linha.appendChild(elemento('span', 'etiqueta', 'de origem'));
    } else {
      const apagar = elemento('button', 'btn-apagar', 'apagar');
      apagar.addEventListener('click', async () => {
        const r = await window.agente.radar.apagarTopico(t.id);
        if (r?.erro) { alert(r.erro); return; }
        await carregarTopicosConfig();
      });
      linha.appendChild(apagar);
    }
    caixa.appendChild(linha);
  }
}

async function guardarTopico() {
  const nome = $('#topico-nome').value.trim();
  const termos = $('#topico-termos').value.trim();
  if (!nome || !termos) {
    logEm('radar', 'Preenche o nome e pelo menos um termo.', 'erro');
    return;
  }
  const caixas = [...document.querySelectorAll('#topicos-abas input[type="checkbox"]')];
  const abas = caixas.filter((c) => c.checked).map((c) => c.value);
  const r = await window.agente.radar.guardarTopico({ nome, termos, abas });
  if (r?.erro) { logEm('radar', `ERRO: ${r.erro}`, 'erro'); return; }
  $('#topico-nome').value = '';
  $('#topico-termos').value = '';
  await carregarTopicosConfig();
  await atualizarPaineisTemas();
  logEm('radar', `Topico "${r.nome}" ${r.atualizou ? 'actualizado' : 'criado'}. Vai ser seguido a partir de hoje.`, 'ok');
}

/** Redesenha o painel de temas de todas as abas que o mostram. */
async function atualizarPaineisTemas() {
  for (const { aba } of ABAS_TEMAS) {
    const contentor = document.getElementById(`temas-${aba}`);
    if (contentor) await desenharTemas(aba);
  }
}


/* ================================================================== */
/* Lista de trabalho e emails em falta                                  */
/* ================================================================== */

const ESTADOS_CONTACTO = ['a ligar', 'nao atende', 'email enviado', 'proposta enviada',
  'interessado', 'nao interessado', 'fechado'];

function desenharTrabalho(lista) {
  const alvo = $('#lista-trabalho');
  alvo.replaceChildren();

  const pendentes = lista.filter((c) => !c.estado_contacto).length;
  $('#trabalho-contagem').textContent = String(pendentes);

  if (!lista.length) {
    const vazio = elemento('div', 'vazio');
    vazio.appendChild(elemento('p',
      'Nada com estes filtros. Tenta outro sector, tira a localidade, ou a carteira já está toda contactada.'));
    alvo.appendChild(vazio);
    return;
  }

  for (const c of lista) {
    const linha = elemento('div', `trabalho-linha ${c.estado_contacto ? 'ja-feita' : ''}`);

    const esq = elemento('div', 'trabalho-quem');
    esq.appendChild(elemento('strong', null, c.nome));
    const detalhe = [c.setor, c.localidade, c.telefone || c.email].filter(Boolean).join(' · ');
    esq.appendChild(elemento('span', 'detalhe', detalhe));
    linha.appendChild(esq);

    if (c.tentativas) {
      linha.appendChild(elemento('span', 'etiqueta', `${c.tentativas}×`));
    }

    const sel = elemento('select', 'estado-cls');
    sel.appendChild(new Option('— marcar —', ''));
    for (const e of ESTADOS_CONTACTO) sel.appendChild(new Option(e, e));
    sel.value = c.estado_contacto || '';
    sel.addEventListener('change', async () => {
      if (!sel.value) return;
      const nota = window.prompt(`O que aconteceu com "${c.nome}"?`, '');
      await window.agente.trabalho.marcar(c.id, sel.value, nota || null);
      await montarTrabalho();
      await atualizarStatsTrabalho();
    });
    linha.appendChild(sel);
    alvo.appendChild(linha);
  }
}

async function montarTrabalho() {
  const alvo = $('#lista-trabalho');
  alvo.replaceChildren();
  alvo.appendChild(elemento('p', 'dica', 'A montar a lista…'));

  const lista = await window.agente.trabalho.listar({
    setor: $('#trab-setor').value || null,
    localidade: $('#trab-local').value.trim() || null,
    soComTelefone: $('#trab-so-telefone').checked,
    limite: Number($('#trab-limite').value) || 25,
  });
  desenharTrabalho(lista);
  await atualizarStatsTrabalho();
}

async function preencherSectoresTrabalho() {
  const sel = $('#trab-setor');
  sel.replaceChildren(new Option('Todos os sectores', ''));
  for (const opt of $('#emp-setor').options) sel.appendChild(new Option(opt.textContent, opt.value));
}

async function atualizarStatsTrabalho() {
  const s = await window.agente.trabalho.resumo();
  const bloco = $('#stats-trabalho');
  if (!bloco) return;
  bloco.replaceChildren();
  const cartoes = [
    ['Na carteira', s.total],
    ['Já contactadas', s.contactadas],
    ['Hoje', s.hoje],
  ];
  for (const [rotulo, valor] of cartoes) {
    const div = elemento('div', 'estatistica');
    div.appendChild(elemento('b', null, String(valor)));
    div.appendChild(elemento('span', null, rotulo));
    bloco.appendChild(div);
  }
}

async function enriquecerEmails() {
  const painel = $('#painel-log-empresas');
  painel.classList.remove('oculto');
  $('#log-empresas').textContent = '';
  logEmpresas('A ler os sites das empresas que não têm email…');

  const btn = $('#btn-trab-enriquecer');
  btn.disabled = true;
  const r = await window.agente.empresas.enriquecer(40);
  btn.disabled = false;

  if (r?.erro) { logEmpresas(`ERRO: ${r.erro}`, 'erro'); return; }
  logEmpresas(`Vistas ${r.vistas} empresas · ${r.gravados} emails novos`, r.gravados ? 'ok' : '');
  if (!r.gravados && r.vistas) logEmpresas('Nenhum dos sites tinha email publicado.', 'erro');
  if (r.semEmail) logEmpresas(`${r.semEmail} sites simplesmente não publicam email.`);
  if (r.bloqueados) {
    logEmpresas(`${r.bloqueados} sites não nos deixam entrar (protecção anti-bot). `
      + 'Só telefone — vale a pena ligar.', 'erro');
  }
  if (r.semSite) logEmpresas(`${r.semSite} empresas não têm site nem email: só addresso.`);
  if (r.pendentes || r.orcamentoEsgotado) {
    logEmpresas(`Ficaram ${r.pendentes} por ver. Corre de novo para continuar.`);
  }
  await carregarEmpresas();
  await atualizarStatsEmpresas();
  await atualizarStatsTrabalho();
}

async function guardarCopiaAgora() {
  const r = await window.agente.dados.backupAgora();
  if (r?.erro) return;
  logEm(`Cópia de segurança guardada: ${r.nome}`, 'ok');
}

/* ================================================================== */
/* Empresas: adicionar a mao                                          */
/* ================================================================== */

async function adicionarEmpresa() {
  const dados = {
    nome: $('#emp-man-nome').value.trim(),
    setor: $('#emp-man-setor').value.trim(),
    localidade: $('#emp-man-localidade').value.trim(),
    telefone: $('#emp-man-telefone').value.trim(),
    email: $('#emp-man-email').value.trim(),
    website: $('#emp-man-website').value.trim(),
    morada: $('#emp-man-morada').value.trim(),
  };

  if (!dados.nome) {
    logEm('empresas', 'O nome da empresa e obrigatorio.', 'erro');
    return;
  }
  if (dados.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(dados.email)) {
    logEm('empresas', 'O email nao parece valido.', 'erro');
    return;
  }
  if (dados.website && !/^https?:\/\//i.test(dados.website)) {
    dados.website = `https://${dados.website}`;
  }

  $('#btn-adicionar-empresa').disabled = true;
  const r = await window.agente.empresas.adicionar(dados);
  $('#btn-adicionar-empresa').disabled = false;

  if (r?.erro) { logEm('empresas', `ERRO: ${r.erro}`, 'erro'); return; }

  for (const id of ['emp-man-nome', 'emp-man-setor', 'emp-man-localidade', 'emp-man-telefone', 'emp-man-email', 'emp-man-website', 'emp-man-morada']) {
    $(`#${id}`).value = '';
  }
  await carregarEmpresas();
  await atualizarStatsEmpresas();
  await atualizarSelecao();
}

/* ---------------------------------------------------------------- */
/* Espiao: procurar concorrentes por zona                            */
/* ---------------------------------------------------------------- */

let espiaoGazeteiro = { porDistrito: [], total: 0, disponivel: false };

async function prepararEspiaoZona() {
  if (espiaoGazeteiro.disponivel) return;
  espiaoGazeteiro = await window.agente.empresas.concelhos();
  if (!espiaoGazeteiro.disponivel) return;

  const distritos = $('#espiao-distrito');
  distritos.replaceChildren();
  distritos.appendChild(new Option(`Todos (${espiaoGazeteiro.total} concelhos)`, ''));
  for (const { distrito } of espiaoGazeteiro.porDistrito) {
    distritos.appendChild(new Option(distrito, distrito));
  }
  preencherEspiaoMunicipios();
}

function preencherEspiaoMunicipios() {
  const distrito = $('#espiao-distrito').value;
  const termo = $('#espiao-busca-mun').value.trim();

  let grupos = espiaoGazeteiro.porDistrito;
  if (distrito) grupos = grupos.filter((d) => d.distrito === distrito);

  let nomes = grupos.flatMap((d) => d.municipios);
  if (termo) {
    const alvo = termo.toLowerCase();
    nomes = nomes.filter((n) => n.toLowerCase().includes(alvo));
  }
  nomes.sort((a, b) => a.localeCompare(b, 'pt'));

  const select = $('#espiao-municipio');
  select.replaceChildren();
  if (!nomes.length) {
    select.appendChild(new Option('— nenhum —', ''));
    select.disabled = true;
    return;
  }
  select.disabled = false;
  for (const n of nomes) select.appendChild(new Option(n, n));
}

async function procurarConcorrentesZona() {
  const municipio = $('#espiao-municipio').value;
  if (!municipio) {
    logEm('espiao', 'Escolhe um concelho.', 'erro');
    return;
  }
  const btn = $('#btn-espiao-zona');
  btn.disabled = true;
  mostrarPainel('espiao', true);
  logEm('espiao', `A procurar concorrentes em ${municipio}…`);

  const r = await window.agente.espiao.procurarZona({
    setor: $('#espiao-setor').value,
    municipio,
    limite: 25,
  });
  btn.disabled = false;

  if (r?.erro) { logEm('espiao', `ERRO: ${r.erro}`, 'erro'); return; }

  // Uma pesquisa que falhou nao e um concelho sem empresas. Antes, uma falha do
  // OpenStreetMap aparecia como "nada registado nesse concelho" — e o
  // utilizador acreditava que nao havia concorrentes la.
  if (r.aviso) {
    logEm('espiao', r.aviso, 'erro');
    if (!r.encontrados) return;
  }

  logEm('espiao', `${r.encontrados} empresas em ${municipio}, ${r.comSite} com site.`, 'ok');
  if (!r.encontrados) {
    logEm('espiao', 'O OpenStreetMap respondeu, mas não tem empresas deste sector marcadas aqui.', 'erro');
    logEm('espiao', 'Experimenta outro sector, ou usa a aba Empresas para procurar por outro critério.', 'erro');
  }
  desenharCandidatos(r.itens, municipio);
}

/**
 * Candidatos a concorrente. So os que tem site sao analisaveis — sem site
 * nao ha nada para ler. Os outros ficam listados para os poderes consultar.
 */
function desenharCandidatos(itens, municipio) {
  const lista = $('#lista-espiao');
  lista.replaceChildren();

  if (!itens || !itens.length) {
    lista.appendChild(cartaoVazio(
      'O OpenStreetMap não tem empresas registadas nesse concelho. '
      + 'Podes adicionar a mão na aba "Empresas para captar".',
    ));
    return;
  }

  const comSite = itens.filter((i) => i.website);
  const aviso = elemento('div', 'vazio');
  aviso.appendChild(elemento('p',
    `${itens.length} empresas em ${municipio}. ${comSite.length} têm site e podem ser analisadas; `
    + 'as restantes não têm nada para ler.'));
  lista.appendChild(aviso);

  for (const item of comSite) {
    const cartao = elemento('article', 'empresa');
    cartao.appendChild(elemento('h3', null, item.nome));

    const et = elemento('div', 'etiquetas');
    if (item.setor) et.appendChild(elemento('span', 'etiqueta', item.setor));
    if (item.localidade) et.appendChild(elemento('span', 'etiqueta', item.localidade));
    cartao.appendChild(et);

    const contactos = elemento('div', 'contactos');
    const linha = (rot, valor, href) => {
      const l = elemento('div', 'contacto-linha');
      l.appendChild(elemento('span', 'rot', rot));
      if (valor) {
        const a = elemento('a', null, valor);
        if (href) a.href = href;
        a.addEventListener('click', (e) => { e.preventDefault(); window.agente.abrir(href || valor); });
        l.appendChild(a);
      } else l.appendChild(elemento('span', 'faltando', 'nao publicado'));
      contactos.appendChild(l);
    };
    linha('Telefone', item.telefone, item.telefone ? `tel:${String(item.telefone).replace(/\s/g, '')}` : null);
    linha('Email', item.email, item.email ? `mailto:${item.email}` : null);
    linha('Site', item.website, item.website);
    cartao.appendChild(contactos);

    const accao = elemento('div', 'accao');
    const analisar = elemento('button', 'btn btn-principal', 'Analisar como concorrente');
    analisar.addEventListener('click', () => {
      $('#espiao-site').value = item.website;
      $('#espiao-nome').value = item.nome;
      analisarConcorrente();
    });
    accao.appendChild(analisar);
    cartao.appendChild(accao);

    lista.appendChild(cartao);
  }
}

/* ---------------------------------------------------------------- */
/* Exportar a carteira para Excel                                    */
/* ---------------------------------------------------------------- */

/**
 * soSelecionados = true  -> exporta apenas as marcadas
 * soSelecionados = false -> exporta tudo
 *
 * Se nao houver nada marcado, exporta tudo. Sem marcas nao se fica sem
 * ficheiro, e o botao diz exatamente o que vai acontecer.
 */
async function exportarCarteira(soSelecionados) {
  const r = await window.agente.empresas.exportar({ soSeleccionados: soSelecionados !== false });
  if (r?.erro) {
    logEmpresas(r.erro, 'erro');
    $('#painel-log-empresas').classList.remove('oculto');
    return;
  }
  logEmpresas(`${r.total} empresas exportadas para:`, 'ok');
  logEmpresas(r.caminho);
  $('#painel-log-empresas').classList.remove('oculto');
}

/* ================================================================== */
/* Selecao de empresas para o Excel                                     */
/* ================================================================== */

async function atualizarSelecao() {
  const n = await window.agente.empresas.seleccionados();
  const contador = document.getElementById('sel-contagem');
  if (contador) contador.textContent = String(n);
  const botao = document.getElementById('btn-exportar-xlsx');
  if (botao) {
    botao.textContent = n
      ? `Exportar ${n} marcadas para Excel`
      : 'Exportar carteira para Excel';
    botao.title = n
      ? 'Exporta apenas as empresas marcadas'
      : 'Nenhuma marcada — exporta a carteira toda';
  }
}

async function marcarVisiveis(marcar) {
  const ids = estado.resultados.map((c) => c.id).filter(Boolean);
  if (!ids.length) return;
  const r = await window.agente.empresas.selecionar(ids, marcar);
  if (r?.erro) { logEmpresas(r.erro, 'erro'); return; }
  await carregarEmpresas();
  await atualizarSelecao();
  logEmpresas(`${ids.length} empresa(s) ${marcar ? 'marcadas' : 'desmarcadas'}.`, 'ok');
}

/* ================================================================== */
/* Confederacoes e associacoes setoriais                               */
/* ================================================================== */

async function prepararAssociacoes() {
  const disponiveis = await window.agente.empresas.associacoesDisponiveis();
  const select = document.getElementById('emp-confederacao');
  select.replaceChildren();
  for (const c of disponiveis) {
    const opcao = new Option(c.nome, c.id);
    // O ambito e o que explica onde estas empresas estao: uma associacao
    // nacional traz empresas de todo o pais, nao da tua zona.
    if (c.ambito && c.ambito !== 'nacional') opcao.textContent += ` (${c.ambito})`;
    if (!c.contactosPublicados) opcao.textContent += ' — só nomes';
    select.appendChild(opcao);
  }
}

async function trazerAssociados() {
  const id = document.getElementById('emp-confederacao').value;
  const aviso = document.getElementById('aviso-associacoes');
  const btn = document.getElementById('btn-associacoes');
  btn.disabled = true;
  aviso.textContent = 'A ler a lista de associados…';
  mostrarPainel('empresas', true);
  logEmpresas('A ler a lista de associados…');

  const r = await window.agente.empresas.associacoesListar(id);
  btn.disabled = false;

  if (r?.erro) {
    aviso.textContent = '';
    logEmpresas(`ERRO: ${r.erro}`, 'erro');
    return;
  }

  aviso.textContent = `${r.novos} empresas novas de ${r.confederacao}`;
  logEmpresas(r.confederacao, 'ok');
  logEmpresas(`${r.encontrados} associados | ${r.novos} novos | ${r.actualizados} actualizados`);
  logEmpresas(`Com email: ${r.comEmail} · telefone: ${r.comTelefone} · site: ${r.comWebsite}`, 'ok');
  if (r.repetidos) {
    // Estas ja estavam na carteira: entrou o contacto em falta, nao uma
    // empresa nova.
    logEmpresas(`${r.repetidos} já estavam na carteira — só se lhes juntou o que faltava.`, 'ok');
  }
  if (r.ambito && r.ambito !== 'nacional') {
    logEmpresas(`Esta associação é de ${r.ambito}: as empresas são daí, não da tua zona.`);
  } else if (r.ambito === 'nacional') {
    logEmpresas('Associação nacional: as empresas são de todo o país. Filtra por localidade depois.');
  }

  // A lista passa a mostrar os associados que entraram, e nao a carteira toda.
  await carregarOrigens(r.confederacao);
  await carregarEmpresas();
  await atualizarStatsEmpresas();
  await atualizarSelecao();
}
