'use strict';

const { ipcMain, dialog, shell, BrowserWindow } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');

const db = require('../core/db');
const config = require('../core/config');
const { executarScan, fontes } = require('../pipeline/scan');
const { exportarCsv } = require('../export/csv');
const empresas = require('../sources/empresas');
const gazeteiro = require('../core/gazeteiro');
const associacoes = require('../sources/associacoes');
const { exportarCarteira } = require('../export/xlsx');
const contactos = require('../modules/contactos');
const ia = require('../core/ia');

let janelaAtiva = null;

/** Evita dois scans em paralelo a escrever na mesma base. */
let emCurso = false;

let handlersRegistados = false;

/**
 * A janela pode ser destruida e recriada (macOS, ou Ctrl+R). Os handlers sao
 * registados uma unica vez e referenciam sempre a janela atual.
 */
function definirJanela(win) {
  janelaAtiva = win;
}

function enviar(estado, payload) {
  janelaAtiva?.webContents.send('scan:progresso', { estado, payload });
}

function registarIpc() {
  if (handlersRegistados) return;
  handlersRegistados = true;
  ipcMain.handle('estado:resumo', async () => ({
    temChaveIa: config.hasAiKey(),
    modelo: config.openrouter.model,
    scoreMinimo: config.scan.relevanceMinScore,
    pastaDados: config.dataDir,
    emCurso,
    estatisticas: await db.estatisticas(),
    fontes: fontes.map((f) => ({
      id: f.id,
      nome: f.nome,
      url: f.url,
      oficial: Boolean(f.oficial),
    })),
  }));

  ipcMain.handle('fontes:estado', async () => db.estadoFontes());

  ipcMain.handle('scan:executar', async () => {
    if (emCurso) return { erro: 'Ja existe uma pesquisa a decorrer.' };
    emCurso = true;
    janelaAtiva?.webContents.send('scan:estado', true);
    try {
      const relatorio = await executarScan({
        onLog: (msg) => enviar('log', msg),
        onProgress: (p) => enviar('progresso', p),
      });
      return { relatorio };
    } catch (error) {
      return { erro: error.message };
    } finally {
      emCurso = false;
      janelaAtiva?.webContents.send('scan:estado', false);
    }
  });

  /**
   * O que aconteceu a cada oportunidade. E o unico jeito de o agente
   * perceber que categorias e que fontes dao resultado.
   */
  ipcMain.handle('oportunidades:resultado', async (_e, { id, resultado, nota } = {}) => {
    try {
      const r = await db.marcarResultado(id, resultado, nota || null);
      return { ok: true, ...r };
    } catch (error) {
      return { erro: error.message };
    }
  });

  ipcMain.handle('oportunidades:resumo-resultados', async () => db.resumoResultados());

  ipcMain.handle('oportunidades:listar', async (_e, filtros = {}) =>
    db.listarOportunidades(filtros));

  ipcMain.handle('oportunidades:abrir', async (_e, url) => {
    if (!/^https?:\/\//i.test(url)) return { erro: 'URL invalida' };
    await shell.openExternal(url);
    return { ok: true };
  });

  ipcMain.handle('exportar:csv', async (_e, filtros = {}) => {
    const itens = await db.listarOportunidades(filtros);
    if (!itens.length) return { erro: 'Nada para exportar com estes filtros.' };

    const { canceled, filePath } = await dialog.showSaveDialog(janelaAtiva, {
      title: 'Exportar oportunidades',
      defaultPath: path.join(
        require('node:os').homedir(),
        `oportunidades-perspectivacontece-${new Date().toISOString().slice(0, 10)}.csv`,
      ),
      filters: [{ name: 'CSV (separado por ponto e virgula)', extensions: ['csv'] }],
    });
    if (canceled || !filePath) return { cancelado: true };

    fs.writeFileSync(filePath, exportarCsv(itens), 'utf8');
    return { ok: true, caminho: filePath, total: itens.length };
  });

  /* ---------------------------------------------------------------- */
  /* Carteira de empresas para captacao                                 */
  /* ---------------------------------------------------------------- */

  ipcMain.handle('empresas:pesquisar', async (_e, { modo, setor, zona, municipio, nome, limite = 60, temas = [] } = {}) => {
    try {
      let encontrados;
      let onde;
      let via = null;
      let descartadosFora = 0;
      const termos = await termosDosTemas('empresas');

      if (modo === 'nome') {
        onde = String(nome || '').trim();
        const r = await empresas.porNome(onde, { limite: 15 });
        encontrados = r;
        via = 'nome';
      } else if (modo === 'municipio') {
        onde = String(municipio || '').trim();
        if (!onde) return { erro: 'Escolhe um municipio.' };
        const r = await empresas.porMunicipio(setor, onde, {
          limite: Math.min(Number(limite) || 60, 200),
          temas: termos,
        });
        ({ contactos: encontrados, via, descartadosFora } = r);
      } else {
        onde = zona;
        const r = await empresas.porSetor(setor, zona, {
          limite: Math.min(Number(limite) || 60, 200),
          temas: termos,
        });
        ({ contactos: encontrados, via, descartadosFora } = r);
      }

      let novos = 0;
      let actualizados = 0;
      for (const contacto of encontrados) {
        const r = await db.upsertContacto(contacto);
        if (r.novo) novos += 1;
        else if (r.actualizado) actualizados += 1;
      }

      return {
        ok: true,
        encontrados: encontrados.length,
        novos,
        actualizados,
        comEmail: encontrados.filter((c) => c.email).length,
        comTelefone: encontrados.filter((c) => c.telefone).length,
        // A chave que a lista usa para mostrar so estes resultados e nao a
        // carteira inteira.
        origem: encontrados[0]?.origem_pesquisa || (modo === 'municipio'
          ? `${empresas.SECTORES[setor]?.rotulo || setor} — ${municipio}`
          : null),
        via,
        descartadosFora,
        temasAplicados: termos.length,
      };
    } catch (error) {
      return { erro: error.message };
    }
  });

  ipcMain.handle('empresas:listar', async (_e, filtros = {}) => db.listarContactos(filtros));

  /** As pesquisas ja feitas: para escolher "so as deste concelho". */
  ipcMain.handle('empresas:origens', async () => db.origensContactos());

  /**
   * Associados de confederações e associações setoriais.
   *
   * Fonte muito melhor do que o OpenStreetMap: as associações publicam email,
   * telefone e site de cada associado — dados que a empresa disponibilizou
   * publicamente para contacto. Entra na carteira como qualquer outra empresa.
   *
   * Importa-se por NOME, e não por endereço: a mesma empresa vem com grafias
   * diferentes de associação para associação ("AMBIGROUP, SGPS, S.A" e
   * "Ambigroup"), e sem isto a carteira encheva de cópias.
   */
  ipcMain.handle('associacoes:listar', async (_e, { id } = {}) => {
    try {
      const { confed, contactos } = await associacoes.listarAssociados(id);
      let novos = 0;
      let repetidos = 0;
      let actualizados = 0;
      for (const c of contactos) {
        const r = await db.upsertContacto(c, { porNome: true });
        if (r.novo) novos += 1;
        else if (r.repetido) repetidos += 1;
        if (r.actualizado) actualizados += 1;
      }
      return {
        ok: true,
        confederacao: confed.nome,
        ambito: confed.ambito,
        encontrados: contactos.length,
        novos,
        repetidos,
        actualizados,
        comEmail: contactos.filter((c) => c.email).length,
        comTelefone: contactos.filter((c) => c.telefone).length,
        comWebsite: contactos.filter((c) => c.website).length,
      };
    } catch (error) {
      return { erro: error.message };
    }
  });

  ipcMain.handle('associacoes:disponiveis', async () => associacoes.disponiveis());

  /**
   * Empresa escrita a mao. Entra na carteira como qualquer outra e vai parar
   * ao Excel — a unica via que nao depende do OpenStreetMap ter a empresa.
   */
  ipcMain.handle('empresas:adicionar', async (_e, dados = {}) => {
    try {
      if (!String(dados.nome || '').trim()) return { erro: 'O nome e obrigatorio.' };
      const contacto = {
        ...dados,
        setor: dados.setor || 'adicionado a mao',
        fonte: 'Introduzido manualmente',
        fonte_url: null,
        latitude: null,
        longitude: null,
        origem_pesquisa: 'Adicionado a mao',
      };
      delete contacto.id;
      const r = await db.upsertContacto(contacto);
      return { ok: true, novo: r.novo, chave: r.chave, nome: dados.nome };
    } catch (error) {
      return { erro: error.message };
    }
  });

  ipcMain.handle('empresas:resumo', async () => db.estatisticasContactos());

  /* ---------------------------------------------------------------- *
   * Lista de trabalho: quem contactar hoje                             *
   * ---------------------------------------------------------------- */

  ipcMain.handle('trabalho:listar', async (_e, filtros = {}) => {
    try {
      return await db.listaDeTrabalho(filtros);
    } catch (error) {
      return { erro: error.message };
    }
  });

  ipcMain.handle('trabalho:marcar', async (_e, { id, estado, nota } = {}) => {
    try {
      const r = await db.marcarContacto(id, estado, nota || null);
      return { ok: true, ...r };
    } catch (error) {
      return { erro: error.message };
    }
  });

  ipcMain.handle('trabalho:resumo', async () => db.estatisticasTrabalho());

  /**
   * Completa os emails que faltam, lendo os sites das empresas.
   *
   * Vai devagar de proposito — um pedido por segundo — e diz o que ficou
   * por fazer, para se poder continuar mais logo.
   */
  ipcMain.handle('empresas:enriquecer', async (_e, { limite = 40 } = {}) => {
    try {
      const todos = await db.listarContactos({ limite: 100000 });
      const r = await contactos.enriquecerEmpresas(todos, {
        limite: Math.min(Number(limite) || 40, 300),
      });

      let gravados = 0;
      for (const achado of r.encontrados) {
        // eslint-disable-next-line no-await-in-loop
        await db.guardarEmailEncontrado(achado.contacto.id, achado.email, achado.onde);
        gravados += 1;
      }

      return {
        ok: true,
        vistas: r.vistas,
        gravados,
        semEmail: r.semEmail,
        bloqueados: r.bloqueados,
        pendentes: r.pendentes,
        semSite: r.semSite,
        orcamentoEsgotado: r.orcamentoEsgotado,
      };
    } catch (error) {
      return { erro: error.message };
    }
  });

  ipcMain.handle('empresas:selecionar', async (_e, { ids, seleccionado } = {}) => {
    try {
      return await db.seleccionarContactos(ids || [], seleccionado !== false);
    } catch (error) {
      return { erro: error.message };
    }
  });
  ipcMain.handle('empresas:seleccionados', async () => db.contactosSeleccionados());

  ipcMain.handle('empresas:exportar', async (_e, { destino, soSeleccionados = true } = {}) => {
    // Se ha empresas marcadas, exporta so essas. Sem marcas, exporta tudo —
    // assim nunca se fica sem ficheiro por causa de uma marcação esquecida.
    const marcados = await db.contactosSeleccionados();
    const contactos = soSeleccionados && marcados
      ? await db.contactarSeleccionados()
      : await db.listarContactos({ limite: 100000 });

    if (!contactos.length) {
      return marcados
        ? { erro: 'Tens empresas marcadas mas nenhuma foi encontrada. Tenta "Exportar tudo".' }
        : { erro: 'A carteira ainda esta vazia. Faz uma pesquisa primeiro.' };
    }

    // Ficheiro unico e fixo: e a carteira que se vai cumulando.
    const ficheiro =
      destino || path.join(os.homedir(), 'Documentos', 'carteira-empresas-perspectivacontece.xlsx');

    try {
      const r = await exportarCarteira(contactos, ficheiro);
      return { ok: true, caminho: r.caminho, total: r.total };
    } catch (error) {
      return { erro: `Falha ao escrever o Excel: ${error.message}` };
    }
  });

  ipcMain.handle('empresas:abrir-ficheiro', async (_e, caminho) => {
    if (!caminho || !/^(\/|[A-Za-z]:\\)/.test(caminho)) return { erro: 'Caminho invalido' };
    const erro = await shell.openPath(caminho);
    return erro ? { erro } : { ok: true };
  });

  ipcMain.handle('empresas:localidades', async () =>
    Object.keys(empresas.ZONAS).map((zona) => ({ zona })));

  /* Os 308 concelhos, agrupados por distrito. O gazeteiro e lido do disco —
     nunca geocodificado em runtime. */
  ipcMain.handle('empresas:concelhos', async () => gazeteiro.paraInterface());
}

/* ------------------------------------------------------------------ */
/* Abas de trabalho: radar, espiao, leitor, laboratorio                */
/* ------------------------------------------------------------------ */

const radar = require('../modules/radar');
const espiao = require('../modules/espiao');
const leitor = require('../modules/leitor');
const leitorLivre = require('../modules/leitor-livre');
const laboratorio = require('../modules/laboratorio');
const { extractText, getDocumentProxy } = require('unpdf');
const { FORMATOS } = require('../modules/laboratorio');
const { termosDaAba } = require('../modules/topicos-legislacao');

/**
 * Os termos dos temas que o utilizador mandou seguir numa aba.
 *
 * `abas` e o que a interface mandou: o tema pode estar no radar e nao estar
 * nas empresas. Vazio significa "nenhum tema marcado para esta aba", e nesse
 * caso nada muda em relacao ao comportamento de antes.
 */
async function termosDosTemas(abas) {
  const pedidos = (Array.isArray(abas) ? abas : [abas]).filter(Boolean);
  if (!pedidos.length) return [];
  const topicos = await db.topicosDaAba(pedidos[0]);
  return termosDaAba(topicos, pedidos[0]);
}

function registarModulos() {
  /* ---- Radar ---- */
  ipcMain.handle('radar:executar', async () => {
    try {
      const relatorio = await radar.correr({ onLog: (m) => enviar('log', m) });
      return { relatorio };
    } catch (error) {
      return { erro: error.message };
    }
  });

  ipcMain.handle('radar:listar', async (_e, filtros = {}) => db.listarDiplomas(filtros));
  ipcMain.handle('radar:resumo', async () => db.estatisticasRadar());
  ipcMain.handle('radar:topicos', async () => db.topicosPublicados());

  /* Topicos que o radar vigia — configuraveis pelo utilizador. */
  ipcMain.handle('radar:topicos-config', async () => {
    await db.semearTopicosPadrao(radar.topicosPadrao());
    return db.listarTopicosRadar();
  });
  ipcMain.handle('radar:topico-guardar', async (_e, dados = {}) => {
    try {
      return await db.guardarTopicoRadar(dados);
    } catch (error) {
      return { erro: error.message };
    }
  });
  ipcMain.handle('radar:topico-alternar', async (_e, { id, ativo } = {}) => {
    try {
      await db.alternarTopicoRadar(id, ativo);
      return { ok: true };
    } catch (error) {
      return { erro: error.message };
    }
  });
  ipcMain.handle('radar:topico-apagar', async (_e, { id } = {}) => {
    try {
      await db.apagarTopicoRadar(id);
      return { ok: true };
    } catch (error) {
      return { erro: error.message };
    }
  });

  /* ---- Legislacao em vigor de cada tema ---- */
  ipcMain.handle('radar:legislacao', async (_e, { topico } = {}) => {
    try {
      return await radar.legislacaoDeTopico(topico || null);
    } catch (error) {
      return { erro: error.message };
    }
  });
  ipcMain.handle('radar:legislacao-guardar', async (_e, dados = {}) => {
    try {
      const lista = await db.guardarLegislacaoTema(dados);
      return { ok: true, legislacao: lista };
    } catch (error) {
      return { erro: error.message };
    }
  });
  ipcMain.handle('radar:legislacao-apagar', async (_e, { id } = {}) => {
    try {
      await db.apagarLegislacaoTema(id);
      return { ok: true };
    } catch (error) {
      return { erro: error.message };
    }
  });

  /* ---- Espiao ---- */
  ipcMain.handle('espiao:analisar', async (_e, { site, nome } = {}) => {
    try {
      const r = await espiao.vigiarSite(site, nome);
      return r.ok ? { ...r } : { erro: r.erro };
    } catch (error) {
      return { erro: error.message };
    }
  });
  /**
   * Procura candidatos a concorrente num concelho.
   * Serve a ilhas e continente com a mesma mecanica — o gazeteiro tem os 308
   * concelhos, e o sector escolhido e o mesmo.
   */
  ipcMain.handle('espiao:procurar-zona', async (_e, { setor, municipio, limite = 25 } = {}) => {
    try {
      if (!municipio) return { erro: 'Escolhe um concelho.' };
      const r = await empresas.porMunicipio(setor, municipio, {
        limite: Math.min(Number(limite) || 25, 100),
      });
      // porMunicipio devolve { contactos, via, aviso, ... } — a lista e o
      // campo contactos. Aqui tratava-se o objecto como se fosse a lista e a
      // procura falhava com "encontrados.filter is not a function".
      const encontrados = Array.isArray(r) ? r : (r.contactos || []);
      return {
        ok: true,
        // O aviso diz que a area nao foi vista toda. A interface mostra-o
        // em vez de dizer "aquele concelho nao tem concorrentes".
        aviso: r.aviso || null,
        parcial: Boolean(r.parcial),
        via: r.via || null,
        encontrados: encontrados.length,
        comSite: encontrados.filter((c) => c.website).length,
        itens: encontrados.map((c) => ({
          nome: c.nome, setor: c.setor, morada: c.morada, localidade: c.localidade,
          telefone: c.telefone, email: c.email, website: c.website, fonte_url: c.fonte_url,
        })),
      };
    } catch (error) {
      return { erro: error.message };
    }
  });

  ipcMain.handle('espiao:concorrentes', async () => db.listarConcorrentes());
  ipcMain.handle('espiao:capturas', async (_e, id) => db.listarCapturas(id, 20));
  ipcMain.handle('espiao:relatorio', async () => espiao.relatorioComparativo());

  /* ---- Leitor ---- */
  ipcMain.handle('leitor:abrir', async () => {
    const { canceled, filePaths } = await dialog.showOpenDialog(janelaAtiva, {
      title: 'Escolhe o documento',
      properties: ['openFile'],
      filters: [{ name: 'Documentos', extensions: ['pdf', 'txt', 'md'] }],
    });
    if (canceled || !filePaths.length) return { cancelado: true };
    return { caminho: filePaths[0], nome: path.basename(filePaths[0]) };
  });

  ipcMain.handle('leitor:analisar', async (_e, { caminho, comIA = false } = {}) => {
    const t0 = Date.now();
    let texto = '';
    let paginas = null;
    let tamanho = 0;
    try {
      const bruto = fs.readFileSync(caminho);
      tamanho = bruto.length;
      if (/\.txt$|\.md$/i.test(caminho)) {
        texto = bruto.toString('utf8');
      } else {
        enviar('log', 'A extrair texto do PDF…');
        const doc = await getDocumentProxy(new Uint8Array(bruto));
        const r = await extractText(doc, { mergePages: true });
        texto = r.text;
        paginas = r.totalPages;
      }
    } catch (error) {
      return { erro: `Não consegui ler o ficheiro: ${error.message}` };
    }

    // Modo gratuito por omissao: nada sai da maquina e nao gasta tokens.
    const r = comIA
      ? await leitor.analisarDocumento({ texto, nomeFicheiro: path.basename(caminho) })
      : leitorLivre.analisarGratuito(texto, { nomeFicheiro: path.basename(caminho) });

    if (!r.ok) {
      await db.guardarDocumento({
        nome: path.basename(caminho), caminho, tamanho, paginas, estado: 'erro', erro: r.erro,
      });
      return { erro: r.erro };
    }

    await db.guardarDocumento({
      nome: path.basename(caminho), caminho, tamanho, paginas,
      tipo_documento: r.analise.tipo_documento,
      resumo: r.analise.resumo,
      analise: r.analise,
      estado: 'ok',
    });

    return {
      analise: r.analise, paginas, truncado: r.truncado, comIA,
      segundos: ((Date.now() - t0) / 1000).toFixed(1),
    };
  });

  ipcMain.handle('leitor:documentos', async () => db.listarDocumentos());

  /* ---- Apagar resultados ---- */
  ipcMain.handle('dados:contagens', async () => db.contarApagaveis());

  /**
   * Copias de seguranca. Guardam-se sozinhas ao sair da aplicacao; da para
   * guardar uma a mao e repor uma antiga (a aplicacao reinicia ao repor).
   */
  ipcMain.handle('dados:backups', async () => db.listarBackups());

  ipcMain.handle('dados:backup-agora', async () => {
    try {
      const r = await db.guardarBackup();
      return { ok: true, nome: r.nome, caminho: r.ficheiro };
    } catch (error) {
      return { erro: error.message };
    }
  });

  ipcMain.handle('dados:restaurar', async (_e, { caminho } = {}) => {
    try {
      const r = db.restaurarBackup(caminho);
      const janela = BrowserWindow.getAllWindows()[0];
      if (janela) {
        janela.webContents.send('dados:reposto');
      }
      return { ok: true, ...r };
    } catch (error) {
      return { erro: error.message };
    }
  });
  ipcMain.handle('dados:apagar', async (_e, { tipo, id }) => {
    try {
      return await db.apagarRegisto(tipo, id);
    } catch (error) {
      return { erro: error.message };
    }
  });
  ipcMain.handle('dados:limpar', async (_e, { tipo } = {}) => {
    try {
      return await db.limparTipo(tipo);
    } catch (error) {
      return { erro: error.message };
    }
  });

  /* ---- Laboratorio ---- */
  ipcMain.handle('lab:gerar', async (_e, { fonte, tema, formatos, origem } = {}) => {
    try {
      return await laboratorio.gerar({ fonte, tema, formatosPedidos: formatos, origem });
    } catch (error) {
      return { erro: error.message };
    }
  });
  ipcMain.handle('lab:arquivo', async (_e, filtros = {}) => db.listarConteudos(filtros));
  ipcMain.handle('lab:formatos', async () => FORMATOS);
  ipcMain.handle('lab:sugerir', async () => laboratorio.sugerirProximosTemas());
  ipcMain.handle('lab:orcamento', async () => ia.orcamentoModelo());

  ipcMain.handle('telegram:enviar', async (_e, texto) => {
    const token = process.env.TELEGRAM_BOT_TOKEN;
    const chat = process.env.TELEGRAM_CHAT_ID;
    if (!token || !chat) return { erro: 'Credenciais Telegram não configuradas.' };
    const https = require('node:https');
    return new Promise((resolve) => {
      const data = JSON.stringify({ chat_id: chat, text: String(texto || ''), parse_mode: 'HTML' });
      const req = https.request({
        hostname: 'api.telegram.org',
        path: `/bot${token}/sendMessage`,
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) },
      }, (res) => {
        let body = '';
        res.on('data', (d) => (body += d));
        res.on('end', () => resolve(JSON.parse(body)));
      });
      req.on('error', (e) => resolve({ erro: e.message }));
      req.write(data);
      req.end();
    });
  });
}

module.exports = { registarIpc, definirJanela, registarModulos };
