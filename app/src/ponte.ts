// Tudo que a tela pede ao nucleo, com tipo. Nenhum outro arquivo chama invoke.
import { Channel, invoke, convertFileSrc } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';

export const AGENTES = ['claude', 'codex', 'gemini', 'antigravity', 'opencode'] as const;
export type Agente = (typeof AGENTES)[number];
export const NOME_AGENTE: Record<Agente, string> = {
  claude: 'Claude',
  codex: 'Codex',
  gemini: 'Gemini',
  antigravity: 'Antigravity',
  opencode: 'OpenCode',
};
export const INSTALAR_AGENTE: Record<Agente, string> = {
  claude: 'Instale o Claude Code nesta máquina para conectar contas.',
  codex: 'Instale o Codex nesta máquina para conectar contas.',
  gemini: 'Instale o Gemini CLI nesta máquina para conectar contas.',
  antigravity: 'Instale o Antigravity CLI (agy) nesta máquina para conectar contas.',
  opencode: 'Instale o OpenCode nesta máquina para conectar contas.',
};

export type Projeto = { id: string; nome: string; pasta: string; maquina?: string | null; geral?: boolean };
export type Oficio = { id: string; projeto: string; nome: string; agente: Agente; papel: string; gato: number; orquestra: boolean };
export type Thread = {
  id: string;
  projeto: string;
  oficio: string;
  agente: Agente;
  nome: string;
  conta: string | null;
  modelo?: string | null;
  arquivo?: string | null;
  modo: Modo;
  origem?: string | null;
  /** A conta foi escolhida nesta conversa. */
  fixa?: boolean;
  fixada?: boolean;
  arquivada?: boolean;
  mexida?: number;
  copia?: Copia | null;
};
/** A copia do projeto so de uma conversa: aqui ao lado (sem `maquina`) ou numa VPS. */
export type Copia = { maquina: string | null; pasta: string; ramo: string; doRamo: string };
export type Volta = { arquivos: string[]; conflitos: string[]; commits: number; ramo: string | null };
export type VpsVer = {
  git: boolean;
  agente: boolean;
  login: boolean;
  livre: number | null;
  instalaGit: string;
  instalaAgente: string | null;
  entra: string;
};
export type Modo = 'perguntar' | 'edicoes' | 'planejar' | 'automatico';
/** Arquivo que vai junto com a mensagem. Sem `caminho`, e um trecho de texto. */
export type Anexo = { nome: string; caminho?: string; tipo?: string; miniatura?: string; texto?: string };
export type Rotina = {
  id: string;
  nome: string;
  projeto: string;
  pedido: string;
  hora: string;
  dias: number[];
  parada: boolean;
  /** VPS onde roda. Sem ela, neste computador e com o Concat aberto. */
  maquina?: string | null;
  proxima?: number | null;
  thread?: string | null;
};
export type Janela = { nome: string; usado: number; volta: number | null };
export type Conta = {
  id: string;
  agente: Agente;
  nome: string;
  email: string | null;
  organizacao: string | null;
  plano: string | null;
  padrao: boolean;
  conectada: boolean;
  volta: number | null;
  usado: number | null;
  janelas?: Janela[];
  sem_plano?: boolean;
};
export type Tema = {
  name: string;
  modo: 'Escuro' | 'Claro';
  cor: string;
  c2: string;
  fundo: string;
  transp: number;
  letra: string;
  gatos: string;
};
export type Banco = { id: string; nome: string; tipo: 'sqlite' | 'postgres'; onde: string; escreve: boolean };
export type Etapa = { nome: string; comando: string };
/** Escolhas que so a tela entende. O nucleo guarda sem olhar, menos o atalho. */
export type Gosto = {
  atalho?: string;
  temas?: Tema[];
  gatos?: Record<string, unknown>[];
  bancos?: Record<string, Banco[]>;
  etapas?: Record<string, Etapa[]>;
  interpretador?: string;
  widget?: { aberto?: boolean };
  /** Fechar a janela deixa o Concat na bandeja. */
  bandeja?: boolean;
  /** Atalhos que a pessoa trocou. */
  teclas?: Record<string, string>;
  /** VPS que a pessoa ja usou, a ultima primeiro. */
  maquinas?: string[];
  semAviso?: boolean;
  /** Versao nova: baixar sozinho (o padrao), so avisar ou nem procurar. */
  atualiza?: 'sozinho' | 'avisa' | 'nunca';
};
export type Estado = {
  projetos: Projeto[];
  oficios: Oficio[];
  threads: Thread[];
  contas: Conta[];
  ativas: Partial<Record<Agente, string>>;
  tema: Tema | null;
  trocar: boolean;
  gosto: Gosto | null;
  tem: Record<Agente, boolean>;
};

export type Proposta = { nome: string; papel: string; titulo: string; pedido: string; programa?: Agente; projeto?: string };
/** Trabalho para um agente que ja existe. A pessoa pode trocar o destino antes do sim. */
export type Encaminha = {
  oficio: string;
  conversa: string | null;
  titulo: string;
  pedido: string;
  tarefas: { id: string; titulo: string }[];
};
export type Linha = {
  de:
    | 'voce'
    | 'agente'
    | 'acao'
    | 'aviso'
    | 'troca'
    | 'limite'
    | 'resposta'
    | 'escolha'
    | 'proposta'
    | 'propostaFim'
    | 'encaminha'
    | 'encaminhaFim'
    | 'mandou'
    | 'lugar'
    | 'arquivo';
  id?: string;
  texto?: string;
  nome?: string;
  sim?: boolean;
  volta?: number | null;
  proposta?: Proposta;
  encaminha?: Encaminha;
  conversa?: string | null;
  quando?: number | null;
  anexos?: Anexo[];
  /** O trabalho parou por causa disto: da para tentar de novo. */
  erro?: boolean;
  /** `lugar`: a conversa foi para uma copia (`foi`) ou voltou de la. */
  maquina?: string | null;
  ramo?: string | null;
  foi?: boolean;
  largou?: boolean;
  arquivos?: number;
  conflitos?: string[];
  commits?: number;
};
export type MudancaAgente = { arquivo: string; trocas: [string, string][]; inteiro: string | null; remendo: string | null };
/** Um servico que o agente alcanca. */
export type Conector = { nome: string; onde: string; estado: 'pronto' | 'entrar' | 'falhou' | 'parado'; motivo: string; da_conta: boolean };
/** Algo que o agente disse que sabe fazer ou usar. */
export type Opcao = { id: string; nome: string; sobre: string };
export type Evento = {
  tipo:
    | 'pronto'
    | 'pedaco'
    | 'mensagem'
    | 'acao'
    | 'acaoFim'
    | 'permissao'
    | 'limite'
    | 'uso'
    | 'fim'
    | 'caiu'
    | 'semConta'
    | 'pergunta'
    | 'perguntaFim'
    | 'comecou'
    | 'longe'
    | 'perto'
    | 'sabe';
  comandos?: Opcao[];
  modelos?: Opcao[];
  id?: string;
  texto?: string;
  nome?: string;
  alvo?: string;
  motivo?: string;
  erro?: string | null;
  mudancas?: MudancaAgente[];
  opcoes?: string[];
  continua?: boolean;
  sempre?: boolean;
};

export type Entrada = { nome: string; caminho: string; pasta: boolean };
export type Arquivo = { texto: string | null; versao: string; tamanho: number };
export type Achado = { caminho: string; linha: number; coluna: number; texto: string };
export type Mudanca = { caminho: string; de: string | null; tipo: string; escolhido: boolean };
export type Situacao = {
  tem: boolean;
  branch: string;
  solta: boolean;
  remota: string | null;
  naFrente: number;
  atras: number;
  mudancas: Mudanca[];
  noMeio: string | null;
  /** Nome do lugar para onde a branch vai, e o endereco dele. */
  remoto: string | null;
  origem: string | null;
  remotos: { nome: string; url: string }[];
};
export type Versao = { id: string; pais: string[]; autor: string; quando: number; titulo: string; corpo: string; marcas: string[] };
export type Ramo = { nome: string; atual: boolean; remoto: boolean; quando: number; titulo: string };
export type Lados = { antes: string | null; depois: string | null };
export type Jeito = { id: string; nome: string; comando: string };
export type Prova = { nome: string; passou: boolean; pulou: boolean; ms: number | null; erro: string; arquivo: string | null };
export type Criterio = { id: string; quando: string; deve: string };
export type TarefaSpec = {
  id: string;
  texto: string;
  feita: boolean;
  opcional: boolean;
  cobre: string[];
  depende: string[];
  arquivos: string[];
  agente: string | null;
};
export type Spec = {
  nome: string;
  requisitos: string | null;
  desenho: string | null;
  tarefasMd: string | null;
  criterios: Criterio[];
  tarefas: TarefaSpec[];
  ondas: string[][];
  problemas: string[];
  estado: { titulo?: string; modo?: 'passo' | 'direto'; thread?: string; aceitos?: string[]; conversas?: Record<string, string> };
};
export type Coluna = { id: string; nome: string; tipo: 'a_fazer' | 'fazendo' | 'feito' | 'outra' };
export type Cartao = {
  id: string;
  titulo: string;
  coluna: string;
  ordem: string;
  prazo: string | null;
  hora: string | null;
  estimativa: number | null;
  etiquetas: string[];
  nota: string;
  thread: string | null;
  projeto?: string | null;
  avisar: number | null;
  /** Os passos da tarefa. */
  itens?: { texto: string; feito: boolean }[];
  feito?: number | null;
};
export type Rapido = {
  titulo: string;
  etiquetas: string[];
  prazo: string | null;
  hora: string | null;
  estimativa: number | null;
  coluna: string | null;
};
export type Resposta = { colunas: string[]; linhas: (string | number | null)[][]; ms: number; cortou?: boolean; mudou?: number | null };
export type Passo = { faz: string; papel: string; nome: string; valor: string; diz: string };

/** Cada pedido sobre a pasta do projeto e o que ele devolve. */
type Pedidos = {
  listar: [{ dir: string }, Entrada[]];
  todos: [{}, string[]];
  ler: [{ caminho: string }, Arquivo];
  bytes: [{ caminho: string }, string];
  gravar: [{ caminho: string; texto: string; antes: string | null }, string];
  gravarBytes: [{ caminho: string; dados: string }, string];
  criar: [{ caminho: string; pasta: boolean }, null];
  renomear: [{ de: string; para: string }, null];
  apagar: [{ caminho: string }, null];
  buscar: [{ texto: string; expressao: boolean; caixa: boolean; so: string }, Achado[]];
  situacao: [{}, Situacao];
  comecar: [{}, null];
  escolher: [{ caminhos: string[] }, null];
  soltar: [{ caminhos: string[] }, null];
  descartar: [{ caminhos: string[] }, null];
  trecho: [{ remendo: string; indice: boolean; contrario: boolean }, null];
  salvar: [{ mensagem: string; emendar: boolean }, null];
  quem: [{}, { nome: string | null; email: string | null }];
  sou: [{ nome: string; email: string }, null];
  desfazerUltima: [{}, null];
  lados: [{ caminho: string; de: string | null; lado: string }, Lados];
  conflito: [{ caminho: string }, [string | null, string | null, string | null]];
  terminar: [{ desistir: boolean }, null];
  historico: [{ quantas: number; pula: number; arquivo: string | null; tudo: boolean }, Versao[]];
  arquivosDa: [{ versao: string }, Mudanca[]];
  voltar: [{ versao: string; arquivo: string | null }, null];
  reverter: [{ versao: string }, null];
  trazer: [{ versao: string }, null];
  ramos: [{}, Ramo[]];
  ir: [{ ramo: string; novo: boolean; de: string | null }, null];
  juntar: [{ ramo: string }, null];
  tirarRamo: [{ ramo: string; forcar: boolean }, null];
  renomearRamo: [{ nome: string }, null];
  buscarRemoto: [{}, null];
  puxar: [{}, null];
  enviar: [{}, null];
  enviarPara: [{ remoto: string }, null];
  sincronizar: [{}, null];
  guardar: [{ nome: string }, null];
  guardados: [{}, string[]];
  recuperar: [{ qual: number }, null];
  autoria: [{ caminho: string }, { linha: number; id: string; autor: string; quando: number; titulo: string }[]];
  ghConta: [{}, string];
  ghPedidos: [{ estado: string }, PedidoGh[]];
  ghPedido: [{ numero: number }, PedidoGh];
  ghDaBranch: [{ ramo: string }, PedidoGh | null];
  ghDiferenca: [{ numero: number }, string];
  ghLinhas: [{ numero: number }, LinhaGh[]];
  ghCriar: [{ titulo: string; corpo: string; base: string; rascunho: boolean }, string];
  ghComentar: [{ numero: number; texto: string }, null];
  ghRevisar: [{ numero: number; como: string; texto: string }, null];
  ghComentarLinha: [{ numero: number; arquivo: string; linha: number; texto: string }, null];
  ghJuntar: [{ numero: number; jeito: string; quandoPassar: boolean }, null];
  ghAbrirAqui: [{ numero: number }, null];
  ghFechar: [{ numero: number }, null];
  ghQuestoes: [{}, QuestaoGh[]];
  ghResponder: [{ numero: number; texto: string; fechar: boolean }, null];
  ghExecucoes: [{}, ExecucaoGh[]];
  ghRegistro: [{ id: number }, string];
  ghPublicar: [{ nome: string; privado: boolean }, string];
  provas: [{}, Jeito[]];
  rodarProvas: [{ id: string; so: string | null }, { codigo: number; ms: number; provas: Prova[]; saida: string }];
  rodar: [{ comando: string }, { codigo: number; saida: string; ms: number }];
  especificacoes: [{}, Spec[]];
  especificacao: [{ nome: string }, Spec];
};
type Gente = { login: string };
export type ChecagemGh = {
  name?: string;
  context?: string;
  status?: string;
  conclusion?: string;
  state?: string;
  detailsUrl?: string;
  targetUrl?: string;
};
export type PedidoGh = {
  number: number;
  title: string;
  headRefName: string;
  baseRefName: string;
  author: Gente;
  updatedAt: string;
  isDraft: boolean;
  reviewDecision: string;
  mergeable: string;
  statusCheckRollup: ChecagemGh[] | null;
  labels: { name: string }[];
  body?: string;
  url?: string;
  state?: string;
  files?: { path: string; additions: number; deletions: number }[];
  comments?: { author: Gente; body: string; createdAt: string }[];
  reviews?: { author: Gente; body: string; state: string; submittedAt: string }[];
  additions?: number;
  deletions?: number;
  mergeStateStatus?: string;
  autoMergeRequest?: unknown;
};
export type LinhaGh = {
  id: number;
  path: string;
  line: number | null;
  original_line: number | null;
  body: string;
  user: Gente;
  created_at: string;
};
export type QuestaoGh = {
  number: number;
  title: string;
  author: Gente;
  updatedAt: string;
  labels: { name: string }[];
  body: string;
  comments: { author: Gente; body: string; createdAt: string }[];
  url: string;
};
export type ExecucaoGh = {
  databaseId: number;
  name: string;
  displayTitle: string;
  status: string;
  conclusion: string;
  headBranch: string;
  createdAt: string;
  url: string;
};

export const noTauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
/** No navegador comum, um projeto de exemplo responde no lugar do nucleo. Serve para fotos e testes de tela. */
export const pede = async <T>(comando: string, args: Record<string, unknown> = {}): Promise<T> =>
  noTauri ? invoke<T>(comando, args) : ((await import('./previa')).atende(comando, args) as Promise<T>);
export const pj = <K extends keyof Pedidos>(projeto: string, faz: K, args: Pedidos[K][0]) =>
  pede<Pedidos[K][1]>('projeto', { projeto, pedido: { faz, ...args } });
export const ouve = <T>(nome: string, f: (x: T) => void): Promise<() => void> =>
  noTauri ? listen<T>(nome, (e) => f(e.payload)) : import('./previa').then((p) => p.ouve(nome, f as (x: unknown) => void));
/** Endereco de um arquivo do projeto, para imagem, som e video lerem aos pedacos sem carregar tudo na memoria. */
export const urlDo = (projeto: string, caminho: string): string | Promise<string> =>
  noTauri ? convertFileSrc(`${projeto}/${caminho}`, 'arquivo') : import('./previa').then((p) => p.urlDe(caminho));
/** Pergunta onde salvar e grava. Devolve o lugar escolhido, ou null se a pessoa desistiu. */
export const exportaArquivo = async (nome: string, dados: Uint8Array): Promise<string | null> => {
  if (noTauri) return invoke<string | null>('exportar', dados, { headers: { nome: encodeURIComponent(nome) } });
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([dados as BlobPart])), download: nome });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
  return nome;
};
export const fazPdf = async (html: string): Promise<Uint8Array> =>
  new Uint8Array(noTauri ? await invoke<ArrayBuffer>('fazer_pdf', { html }) : new TextEncoder().encode(html));
/** `https://github.com/dono/repo` a partir do endereco do Git, ou null se o projeto mora em outro lugar. */
export const noGithub = (origem?: string | null): string | null => {
  const m = origem?.match(
    /^(?:https:\/\/(?:[^@/]+@)?github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/,
  );
  return m ? `https://github.com/${m[1]}` : null;
};
/** A pagina de abrir um pedido nos lugares que nao sao o GitHub. So o endereco; quem entra e a pessoa. */
export const paginaDePedido = (origem: string | null | undefined, ramo: string): string | null => {
  const m = origem?.match(/^(?:https?:\/\/|git@|ssh:\/\/(?:git@)?)([\w.-]+)(?::\d+)?[/:]([\w./~-]+?)(?:\.git)?\/?$/);
  if (!m) return null;
  const [, casa, c] = m,
    r = encodeURIComponent(ramo);
  if (casa === 'bitbucket.org') return `https://${casa}/${c}/pull-requests/new?source=${r}`;
  if (casa.includes('gitlab')) return `https://${casa}/${c}/-/merge_requests/new?merge_request%5Bsource_branch%5D=${r}`;
  return null;
};
/** Abre com o programa que o sistema usa para aquele tipo de arquivo. O nucleo recusa o que e programa. */
export const abreNoSistema = (caminho: string) => pede<void>('abrir_no_sistema', { caminho });
/** Um cano por onde o nucleo manda bytes: terminal e quadros do navegador. */
/** Pede arquivos do computador. Devolve os caminhos, ou nada se a pessoa desistiu. */
export const escolheArquivos = async (filtros: { nome: string; fins: string[] }[], varios: boolean): Promise<string[]> => {
  if (!noTauri) return [];
  const { open } = await import('@tauri-apps/plugin-dialog');
  const r = await open({ multiple: varios, filters: filtros.map((f) => ({ name: f.nome, extensions: f.fins })) });
  return r === null ? [] : [r].flat();
};
/** Pergunta onde salvar, sem gravar nada ainda. */
export const ondeSalvar = (nome: string) => pede<string | null>('onde_salvar', { nome });
export const cano = (f: (b: ArrayBuffer) => void): unknown => {
  if (!noTauri) return f;
  const c = new Channel<ArrayBuffer>();
  c.onmessage = f;
  return c;
};

export const nucleo = {
  estado: () => pede<Estado>('estado'),
  sincronizarContas: () => pede<void>('sincronizar_contas'),
  historico: (thread: string) => pede<Linha[]>('historico', { thread }),
  async escolherPasta() {
    if (!noTauri) return 'exemplo';
    const { open } = await import('@tauri-apps/plugin-dialog');
    return open({ directory: true });
  },
  async escolherArquivos() {
    if (!noTauri) return ['/exemplo/briefing.pdf'];
    const { open } = await import('@tauri-apps/plugin-dialog');
    return (await open({ multiple: true })) ?? [];
  },
  ondeNasce: () => pede<string>('onde_nasce'),
  novoProjeto: (o: { nome: string; instrucoes: string; arquivos: string[]; dentro: string | null; maquina: string | null }) =>
    pede<Projeto>('novo_projeto', o),
  abrirProjeto: (pasta: string, maquina: string | null = null) => pede<Projeto>('abrir_projeto', { pasta, maquina }),
  renomearProjeto: (projeto: string, nome: string) => pede<void>('renomear_projeto', { projeto, nome }),
  tirarProjeto: (projeto: string) => pede<void>('tirar_projeto', { projeto }),
  maquinas: () => pede<string[]>('maquinas'),
  pastasDaMaquina: (maquina: string, dir: string) => pede<{ aqui: string; pastas: string[] }>('pastas_da_maquina', { maquina, dir }),
  novoOficio: (o: { projeto: string; agente: Agente; nome: string; papel: string; gato: number }) => pede<Thread>('novo_oficio', o),
  mudarOficio: (oficio: Oficio) => pede<void>('mudar_oficio', { oficio }),
  tirarOficio: (oficio: string) => pede<void>('tirar_oficio', { oficio }),
  novaThread: (projeto: string, oficio: string) => pede<Thread>('nova_thread', { projeto, oficio }),
  mudarThread: (thread: string, muda: { nome?: string; modo?: Modo; modelo?: string; fixada?: boolean; arquivada?: boolean }) =>
    pede<void>('mudar_thread', { thread, muda }),
  tirarThread: (thread: string) => pede<void>('tirar_thread', { thread }),
  dizer: (thread: string, texto: string, anexos: Anexo[] = []) => pede<void>('dizer', { thread, texto, anexos }),
  tentarDeNovo: (thread: string) => pede<void>('tentar_de_novo', { thread }),
  conectores: (conta: string) => pede<Conector[]>('conectores', { conta }),
  conectorPor: (conta: string, nome: string, onde: string) => pede<void>('conector_por', { conta, nome, onde }),
  conectorTirar: (conta: string, nome: string) => pede<void>('conector_tirar', { conta, nome }),
  conectorEntrar: (conta: string, nome: string) => pede<void>('conector_entrar', { conta, nome }),
  buscarConversas: (projeto: string, texto: string) =>
    pede<{ thread: string; trecho: string; quando: number }[]>('buscar_conversas', { projeto, texto }),
  juntar: (thread: string, nome: string, dados: string) => pede<string>('juntar', { thread, nome, dados }),
  responder: (thread: string, id: string, sim: boolean, texto: string, sempre = false) =>
    pede<void>('responder', { thread, id, sim, sempre, texto }),
  ditar: () => pede<void>('ditar'),
  rotinas: () => pede<Rotina[]>('rotinas'),
  guardarRotina: (rotina: Rotina) => pede<Rotina>('rotina_guardar', { rotina }),
  rotinaJa: (id: string) => pede<string | null>('rotina_ja', { id }),
  buscarRotinas: () => pede<void>('rotinas_buscar'),
  tirarRotina: (id: string) => pede<void>('rotina_tirar', { id }),
  orcaVer: () => pede<{ nome: string; pasta: string; conversas: number; tem: boolean }[]>('orca_ver'),
  trazer: (pastas: string[], quantas: number) => pede<number>('trazer', { pastas, quantas }),
  trazerDoClaude: (projeto: string) => pede<number>('trazer_do_claude', { projeto }),
  responderPergunta: (id: string, texto: string, pergunta: string) => pede<void>('responder_pergunta', { id, texto, pergunta }),
  /** `oficio`: usar este, que ja existe, em vez de criar o proposto. */
  decidirProposta: (thread: string, id: string, sim: boolean, gato: number, oficio: string | null = null) =>
    pede<string | null>('decidir_proposta', { thread, id, sim, gato, oficio }),
  decidirEncaminhamento: (thread: string, id: string, sim: boolean, oficio: string, conversa: string | null) =>
    pede<string | null>('decidir_encaminhamento', { thread, id, sim, oficio, conversa }),
  parar: (thread: string) => pede<void>('parar', { thread }),
  mudarTema: (tema: Tema) => pede<void>('mudar_tema', { tema }),
  mudarTroca: (trocar: boolean) => pede<void>('mudar_troca', { trocar }),
  mudarGosto: (gosto: Gosto) => pede<void>('mudar_gosto', { gosto }),
  usarConta: (thread: string, contaId: string) => pede<void>('usar_conta', { thread, contaId }),
  selecionarContaAtiva: (contaId: string) => pede<void>('selecionar_conta_ativa', { contaId }),
  novaConta: (agente: Agente, nome?: string) => pede<Conta>('nova_conta', { agente, nome: nome ?? null }),
  conectarConta: (contaId: string) => pede<void>('conectar_conta', { contaId }),
  renomearConta: (contaId: string, nome: string) => pede<void>('renomear_conta', { contaId, nome }),
  removerConta: (contaId: string) => pede<void>('remover_conta', { contaId }),
  vpsVer: (maquina: string, agente: Agente) => pede<VpsVer>('vps_ver', { maquina, agente }),
  copiaVer: (projeto: string) => pede<{ ignorados: string[]; ramo: string; comGit: boolean; salvou: boolean }>('copia_ver', { projeto }),
  copiaLevar: (thread: string, maquina: string | null, junto: string[], modo: Modo | null) =>
    pede<void>('copia_levar', { thread, maquina, junto, modo }),
  copiaTrazer: (thread: string) => pede<Volta>('copia_trazer', { thread }),
  copiaLargar: (thread: string) => pede<void>('copia_largar', { thread }),
  vigiar: (projeto: string) => pede<void>('vigiar', { projeto }),
};
/** Abre no navegador da pessoa. So http e https passam. */
export const abreFora = async (url: string) => {
  if (!/^https?:\/\//.test(url)) return;
  if (!noTauri) {
    window.open(url, '_blank', 'noopener');
    return;
  }
  await (await import('@tauri-apps/plugin-opener')).openUrl(url);
};
export const mostraNaPasta = async (caminho: string) => {
  if (noTauri) await (await import('@tauri-apps/plugin-opener')).revealItemInDir(caminho);
};
