'use strict';

const { app, BrowserWindow, shell, Menu, dialog } = require('electron');
const path = require('node:path');
const { registarIpc, definirJanela, registarModulos } = require('./ipc');
const db = require('../core/db');

let janela = null;

function criarJanela() {
  janela = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 940,
    minHeight: 600,
    title: 'Agente Perspectivacontece',
    backgroundColor: '#0f1115',
    icon: path.join(__dirname, '..', '..', 'assets', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  janela.loadFile(path.join(__dirname, '..', '..', 'ui', 'index.html'));

  // Ligacoes externas abrem no navegador, nunca dentro da app.
  janela.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });
  janela.webContents.on('will-navigate', (evento, url) => {
    if (url !== janela.webContents.getURL()) {
      evento.preventDefault();
      shell.openExternal(url);
    }
  });

  janela.on('closed', () => {
    janela = null;
    definirJanela(null);
  });
}

function menuAplicacao() {
  const template = [
    {
      label: 'Agente',
      submenu: [
        {
          label: 'Pesquisar oportunidades agora',
          accelerator: 'CmdOrCtrl+R',
          click: () => janela?.webContents.send('menu:scan'),
        },
        {
          label: 'Exportar para CSV',
          accelerator: 'CmdOrCtrl+E',
          click: () => janela?.webContents.send('menu:exportar'),
        },
        { type: 'separator' },
        {
          label: 'Abrir pasta de dados',
          click: () => shell.openPath(require('../core/config').dataDir),
        },
        { type: 'separator' },
        { role: 'quit', label: 'Sair' },
      ],
    },
    {
      label: 'Ver',
      submenu: [
        { role: 'reload', label: 'Recarregar' },
        { role: 'toggleDevTools', label: 'Ferramentas de desenvolvimento' },
        { type: 'separator' },
        { role: 'resetZoom', label: 'Zoom normal' },
        { role: 'zoomIn', label: 'Ampliar' },
        { role: 'zoomOut', label: 'Reduzir' },
        { role: 'togglefullscreen', label: 'Ecrã inteiro' },
      ],
    },
    {
      label: 'Ajuda',
      submenu: [
        {
          label: 'Abrir BASE.gov.pt',
          click: () => shell.openExternal('https://www.base.gov.pt/Base4/pt/pesquisa?type=anuncios'),
        },
        {
          label: 'Abrir Diario da Republica',
          click: () => shell.openExternal('https://diariodarepublica.pt/dr/home'),
        },
        {
          label: 'Sobre',
          click: () =>
            dialog.showMessageBox(janela, {
              type: 'info',
              title: 'Agente Perspectivacontece',
              message: 'Agente Perspectivacontece',
              detail:
                'Pesquisa oportunidades de negocio em fontes oficiais portuguesas '
                + 'para a Perspectivacontece — consultoria e formacao de seguranca no trabalho.',
              buttons: ['Fechar'],
            }),
        },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

/**
 * Auto-teste: arranca a janela, confirma que a ponte IPC responde e que a
 * interface desenhou, depois sai. Evita abrir a app a mao so para verificar
 * que nao ha erro. `AGENTE_SMOKE=1 npm start`
 */
async function autoTeste() {
  const problemas = [];
  janela.webContents.once('did-finish-load', async () => {
    try {
      const resultado = await janela.webContents.executeJavaScript(`
        (async () => {
          const semPonte = typeof window.agente === 'undefined';
          const resumo = semPonte ? null : await window.agente.resumo();
          const lista = semPonte ? null : await window.agente.listar({ minScore: 0, limite: 5 });
          const fontes = semPonte ? null : await window.agente.estadoFontes();
          const zonas = semPonte ? null : await window.agente.empresas.localidades();
          const statsEmp = semPonte ? null : await window.agente.empresas.resumo();
          const carteira = semPonte ? null : await window.agente.empresas.listar({ limite: 50 });
          const problemas = [];

          const abasEsperadas = ['oportunidades', 'empresas', 'radar', 'espiao', 'leitor', 'lab', 'limpeza'];
          const abas = document.querySelectorAll('.aba');
          for (const nome of abasEsperadas) {
            const botao = document.querySelector('.aba[data-aba="' + nome + '"]');
            if (!botao) { problemas.push('falta a aba ' + nome); continue; }
            botao.click();
            await new Promise((r) => setTimeout(r, 220));
            const visivel = !document.getElementById('aba-' + nome).classList.contains('oculto');
            if (!visivel) problemas.push('a aba ' + nome + ' nao abriu');
          }

          // Ciclo completo de apagar: contar -> apagar um -> confirmar que sumiu.
          document.querySelector('.aba[data-aba="limpeza"]').click();
          await new Promise((r) => setTimeout(r, 250));
          const antesContagens = await window.agente.dados.contagens();
          const gruposNaUI = document.querySelectorAll('#lista-limpeza .grupo-apagar').length;

          let cicloApagar = 'sem oportunidades para testar';
          if (antesContagens.oportunidade > 0) {
            const lista = await window.agente.listar({ minScore: 0, limite: 1 });
            const alvo = lista[0];
            await window.agente.dados.apagar('oportunidade', alvo.id);
            const depois = await window.agente.dados.contagens();
            cicloApagar = (antesContagens.oportunidade === depois.oportunidade)
              ? 'FALHOU: o registo continua la'
              : 'ok: ' + antesContagens.oportunidade + ' -> ' + depois.oportunidade;
          }

          // Um tipo proibido tem de ser recusado. O handler devolve {erro} em
          // vez de lancar, por isso o teste tem de olhar para o resultado.
          const proibido = await window.agente.dados.limpar('sqlite_master');
          const bloqueio = proibido && proibido.erro ? 'ok: recusado' : 'FALHOU: aceitou apagar';
          const restantes = await window.agente.dados.contagens();
          const integral = restantes.oportunidade >= 0 && restantes.diploma >= 0;

          const radar = semPonte ? null : await window.agente.radar.resumo();
          const lab = semPonte ? null : await window.agente.lab.formatos();
          const docs = semPonte ? null : await window.agente.leitor.documentos();
          const conc = semPonte ? null : await window.agente.espiao.concorrentes();

          document.querySelector('.aba[data-aba="empresas"]').click();
          await new Promise((r) => setTimeout(r, 250));
          const cartoesEmpresa = document.querySelectorAll('#lista-empresas .empresa').length;
          const vazioOuCartoes = document.querySelectorAll('#lista-empresas .empresa, #lista-empresas .vazio').length;

          return {
            semPonte,
            temChaveIa: resumo ? resumo.temChaveIa : null,
            total: resumo && resumo.estatisticas ? resumo.estatisticas.total : null,
            itens: lista ? lista.length : null,
            fontes: fontes ? fontes.length : null,
            cartoesDesenhados: document.querySelectorAll('#lista .cartao, #lista .vazio').length,
            tituloJanela: document.title,
            zonas: zonas ? zonas.length : null,
            empresasNaCarteira: carteira ? carteira.length : null,
            comEmail: statsEmp ? statsEmp.comEmail : null,
            cartoesEmpresa,
            vazioOuCartoes,
            abaVisivel: !document.querySelector('#aba-empresas').classList.contains('oculto'),
            gruposNaUI,
            cicloApagar,
            bloqueio, integral,
            numeroAbas: abas.length,
            radarDiplomas: radar ? radar.total : null,
            labFormatos: lab ? lab.length : null,
            documentos: docs ? docs.length : null,
            concorrentes: conc ? conc.length : null,
          };
        })()
      `);

      if (resultado.semPonte) problemas.push('a ponte window.agente nao foi exposta pelo preload');
      if (resultado.cartoesDesenhados === 0) problemas.push('a lista nao desenhou nada');
      if (resultado.tituloJanela !== 'Agente Perspectivacontece') {
        problemas.push(`titulo inesperado: ${resultado.tituloJanela}`);
      }

      console.log('--- auto-teste ---');
      console.log(`ponte IPC:      ${resultado.semPonte ? 'FALHOU' : 'ok'}`);
      console.log(`oportunidades: ${resultado.cartoesDesenhados} elemento(s) desenhados, ${resultado.total} na base`);
      console.log(`fontes com estado: ${resultado.fontes}`);
      console.log(`empresas:      ${resultado.zonas} zonas, ${resultado.empresasNaCarteira} na carteira (${resultado.vazioOuCartoes} desenhados)`);
      console.log(`  com email:   ${resultado.comEmail}`);
      console.log(`aba visivel:  ${resultado.abaVisivel ? 'empresas' : 'oportunidades'}`);
      console.log(`chave de IA:   ${resultado.temChaveIa ? 'configurada' : 'por definir'}`);
      console.log(`aba apagar:    ${resultado.gruposNaUI} grupos | apagar: ${resultado.cicloApagar} | seguranca: ${resultado.bloqueio}`);
      console.log(`abas:          ${resultado.numeroAbas} (radar=${resultado.radarDiplomas} diplomas, `
        + `formatos=${resultado.labFormatos}, docs=${resultado.documentos}, concorrentes=${resultado.concorrentes})`);

      if (resultado.zonas === 0) problemas.push('nenhuma zona carregada no selector');
      if (resultado.numeroAbas !== 7) problemas.push(`esperava 7 abas, encontrei ${resultado.numeroAbas}`);
      if (resultado.gruposNaUI !== 6) problemas.push(`esperava 6 grupos de limpeza, encontrei ${resultado.gruposNaUI}`);
      if (resultado.cicloApagar.startsWith('FALHOU')) problemas.push(resultado.cicloApagar);
      if (resultado.bloqueio.startsWith('FALHOU')) problemas.push(resultado.bloqueio);
      if (resultado.labFormatos === 0) problemas.push('nenhum formato no laboratorio');
      if (!resultado.abaVisivel) problemas.push('a aba de empresas nao abriu');
      if (resultado.vazioOuCartoes === 0) problemas.push('a lista de empresas nao desenhou nada');

      if (problemas.length) {
        console.log('PROBLEMAS:');
        for (const p of problemas) console.log(`  - ${p}`);
      } else {
        console.log('RESULTADO: tudo operacional');
      }
    } catch (error) {
      problemas.push(String(error));
      console.error('auto-teste: erro', error);
    } finally {
      db.closeDb();
      app.exit(problemas.length ? 1 : 0);
    }
  });
}

app.whenReady().then(() => {
  registarIpc();
  registarModulos();
  menuAplicacao();
  criarJanela();
  definirJanela(janela);

  if (process.env.AGENTE_SMOKE === '1') {
    janela.webContents.on('render-process-gone', (_e, detalhes) => {
      console.error('auto-teste: o processo de render morreu', detalhes);
      app.exit(1);
    });
    janela.webContents.on('console-message', (_e, nivel, mensagem) => {
      if (nivel >= 2) console.error(`[renderer] ${mensagem}`);
    });
    autoTeste();
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      criarJanela();
      definirJanela(janela);
    }
  });
});

app.on('window-all-closed', () => {
  db.closeDb();
  if (process.platform !== 'darwin') app.quit();
});

app.on('before-quit', () => db.closeDb());