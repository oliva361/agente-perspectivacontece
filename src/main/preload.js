'use strict';

const { contextBridge, ipcRenderer } = require('electron');

/**
 * Unica ponte entre a interface e o sistema. A interface nao tem acesso ao
 * Node: so pode chamar estas funcoes.
 */
contextBridge.exposeInMainWorld('agente', {
  resumo: () => ipcRenderer.invoke('estado:resumo'),
  estadoFontes: () => ipcRenderer.invoke('fontes:estado'),

  executarScan: () => ipcRenderer.invoke('scan:executar'),
  listar: (filtros) => ipcRenderer.invoke('oportunidades:listar', filtros),
  marcarResultado: (id, resultado, nota) =>
    ipcRenderer.invoke('oportunidades:resultado', { id, resultado, nota }),
  resumoResultados: () => ipcRenderer.invoke('oportunidades:resumo-resultados'),
  abrir: (url) => ipcRenderer.invoke('oportunidades:abrir', url),
  enviarTelegram: (texto) => ipcRenderer.invoke('telegram:enviar', texto),
  exportar: (filtros) => ipcRenderer.invoke('exportar:csv', filtros),

  aoProgredir: (callback) =>
    ipcRenderer.on('scan:progresso', (_e, { estado, payload }) => callback(estado, payload)),
  aoEstadoScan: (callback) =>
    ipcRenderer.on('scan:estado', (_e, ativo) => callback(ativo)),
  aoPedirScan: (callback) => ipcRenderer.on('menu:scan', callback),
  aoPedirExportacao: (callback) => ipcRenderer.on('menu:exportar', callback),

  // Carteira de empresas para captacao
  empresas: {
    pesquisar: (args) => ipcRenderer.invoke('empresas:pesquisar', args),
    listar: (filtros) => ipcRenderer.invoke('empresas:listar', filtros),
    adicionar: (dados) => ipcRenderer.invoke('empresas:adicionar', dados),
    resumo: () => ipcRenderer.invoke('empresas:resumo'),
    selecionar: (ids, seleccionado) => ipcRenderer.invoke('empresas:selecionar', { ids, seleccionado }),
    seleccionados: () => ipcRenderer.invoke('empresas:seleccionados'),
    exportar: (args) => ipcRenderer.invoke('empresas:exportar', args),
    abrirFicheiro: (caminho) => ipcRenderer.invoke('empresas:abrir-ficheiro', caminho),
    associacoesDisponiveis: () => ipcRenderer.invoke('associacoes:disponiveis'),
    associacoesListar: (id) => ipcRenderer.invoke('associacoes:listar', { id }),
    localidades: () => ipcRenderer.invoke('empresas:localidades'),
    concelhos: () => ipcRenderer.invoke('empresas:concelhos'),
    origens: () => ipcRenderer.invoke('empresas:origens'),
    enriquecer: (limite) => ipcRenderer.invoke('empresas:enriquecer', { limite }),
  },

  radar: {
    executar: () => ipcRenderer.invoke('radar:executar'),
    listar: (filtros) => ipcRenderer.invoke('radar:listar', filtros),
    resumo: () => ipcRenderer.invoke('radar:resumo'),
    topicos: () => ipcRenderer.invoke('radar:topicos'),
    topicosConfig: () => ipcRenderer.invoke('radar:topicos-config'),
    guardarTopico: (dados) => ipcRenderer.invoke('radar:topico-guardar', dados),
    alternarTopico: (id, ativo) => ipcRenderer.invoke('radar:topico-alternar', { id, ativo }),
    apagarTopico: (id) => ipcRenderer.invoke('radar:topico-apagar', { id }),
    legislacao: (topico) => ipcRenderer.invoke('radar:legislacao', { topico }),
    guardarLegislacao: (dados) => ipcRenderer.invoke('radar:legislacao-guardar', dados),
    apagarLegislacao: (id) => ipcRenderer.invoke('radar:legislacao-apagar', { id }),
    ondeVerificar: () => 'https://diariodarepublica.pt/dr/legislacao-consolidada',
  },

  espiao: {
    analisar: (args) => ipcRenderer.invoke('espiao:analisar', args),
    procurarZona: (args) => ipcRenderer.invoke('espiao:procurar-zona', args),
    concorrentes: () => ipcRenderer.invoke('espiao:concorrentes'),
    capturas: (id) => ipcRenderer.invoke('espiao:capturas', id),
    relatorio: () => ipcRenderer.invoke('espiao:relatorio'),
  },

  leitor: {
    abrir: () => ipcRenderer.invoke('leitor:abrir'),
    analisar: (caminho, comIA) => ipcRenderer.invoke('leitor:analisar', { caminho, comIA }),
    documentos: () => ipcRenderer.invoke('leitor:documentos'),
  },

  // Lista de trabalho: quem contactar a seguir
  trabalho: {
    listar: (filtros) => ipcRenderer.invoke('trabalho:listar', filtros),
    marcar: (id, estado, nota) => ipcRenderer.invoke('trabalho:marcar', { id, estado, nota }),
    resumo: () => ipcRenderer.invoke('trabalho:resumo'),
  },

  dados: {
    contagens: () => ipcRenderer.invoke('dados:contagens'),
    backups: () => ipcRenderer.invoke('dados:backups'),
    backupAgora: () => ipcRenderer.invoke('dados:backup-agora'),
    restaurar: (caminho) => ipcRenderer.invoke('dados:restaurar', { caminho }),
    apagar: (tipo, id) => ipcRenderer.invoke('dados:apagar', { tipo, id }),
    limpar: (tipo) => ipcRenderer.invoke('dados:limpar', { tipo }),
  },

  lab: {
    gerar: (args) => ipcRenderer.invoke('lab:gerar', args),
    arquivo: (filtros) => ipcRenderer.invoke('lab:arquivo', filtros),
    formatos: () => ipcRenderer.invoke('lab:formatos'),
    sugerir: () => ipcRenderer.invoke('lab:sugerir'),
    orcamento: () => ipcRenderer.invoke('lab:orcamento'),
  },
});