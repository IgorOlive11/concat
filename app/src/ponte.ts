// Tudo que a tela pede ao nucleo, com tipo. Nenhum outro arquivo chama invoke.
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { open } from '@tauri-apps/plugin-dialog';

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

export type Projeto = { id: string; nome: string; pasta: string };
export type Thread = { id: string; projeto: string; agente: Agente; nome: string; papel: string; gato: number; conta: string | null };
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
};
export type Tema = { name: string; modo: 'Escuro' | 'Claro'; cor: string; c2: string; fundo: string; transp: number; letra: string; gatos: string };
export type Estado = {
  projetos: Projeto[];
  threads: Thread[];
  contas: Conta[];
  ativas: Partial<Record<Agente, string>>;
  tema: Tema | null;
  trocar: boolean;
  tem: Record<Agente, boolean>;
};
export type Linha = { de: 'voce' | 'agente' | 'acao' | 'aviso' | 'troca' | 'limite' | 'resposta'; texto?: string; nome?: string; sim?: boolean; volta?: number | null };
export type Evento = { tipo: 'pronto' | 'pedaco' | 'mensagem' | 'acao' | 'acaoFim' | 'permissao' | 'limite' | 'uso' | 'fim' | 'caiu' | 'semConta'; id?: string; texto?: string; nome?: string; alvo?: string; motivo?: string; erro?: string | null };

const noTauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

// Modo de previa no navegador: apenas dados ficticios para inspecao visual sem alterar o Tauri real.
const previaEstado: Estado = {
  projetos: [
    { id: 'p1', nome: 'Entregas API', pasta: 'projeto-exemplo' },
    { id: 'p2', nome: 'Central de ajuda', pasta: 'ajuda-exemplo' },
  ],
  threads: [
    { id: 't1', projeto: 'p1', agente: 'claude', nome: 'Back-end', papel: 'Corrige regras de frete e cria testes', gato: 3, conta: 'claude-2' },
    { id: 't2', projeto: 'p1', agente: 'antigravity', nome: 'Revisão', papel: 'Confere contratos e segurança', gato: 12, conta: 'antigravity' },
    { id: 't3', projeto: 'p1', agente: 'gemini', nome: 'Documentação', papel: 'Escreve notas da versão', gato: 8, conta: 'gemini' },
  ],
  contas: [
    { id: 'claude', agente: 'claude', nome: 'Padrão do sistema', email: 'pessoa@exemplo.com', organizacao: 'Equipe Principal', plano: 'Pro', padrao: true, conectada: true, volta: Math.floor(Date.now() / 1000) + 780, usado: 100 },
    { id: 'claude-2', agente: 'claude', nome: 'trabalho@exemplo.com', email: 'trabalho@exemplo.com', organizacao: 'Estúdio Exemplo', plano: 'Pro', padrao: false, conectada: true, volta: null, usado: 17 },
    { id: 'claude-3', agente: 'claude', nome: 'reserva@exemplo.com', email: 'reserva@exemplo.com', organizacao: 'Organização Extra', plano: null, padrao: false, conectada: true, volta: null, usado: null },
    { id: 'codex', agente: 'codex', nome: 'Padrão do sistema', email: null, organizacao: null, plano: null, padrao: true, conectada: false, volta: null, usado: null },
    { id: 'antigravity', agente: 'antigravity', nome: 'Padrão do sistema', email: 'pessoa@exemplo.com', organizacao: null, plano: 'Pro', padrao: true, conectada: true, volta: null, usado: 5 },
    { id: 'gemini', agente: 'gemini', nome: 'Padrão do sistema', email: 'pessoa@exemplo.com', organizacao: null, plano: null, padrao: true, conectada: true, volta: null, usado: 28 },
    { id: 'opencode', agente: 'opencode', nome: 'Padrão do sistema', email: null, organizacao: null, plano: null, padrao: true, conectada: false, volta: null, usado: null },
  ],
  ativas: { claude: 'claude-2', codex: 'codex', antigravity: 'antigravity', gemini: 'gemini', opencode: 'opencode' },
  tema: null,
  trocar: true,
  tem: { claude: true, codex: false, gemini: true, antigravity: true, opencode: false },
};
const previaLinhas: Record<string, Linha[]> = {
  t1: [
    { de: 'voce', texto: 'Pedido de R$ 199 está pagando frete. Confere a regra de desconto com cupom.' },
    { de: 'acao', nome: 'Read', texto: 'src/frete/frete.ts' },
    { de: 'agente', texto: 'A regra comparava o subtotal antes do cupom e usava maior estrito em vez de maior ou igual.\n```ts\nif (total >= LIMITE_FRETE_GRATIS) return 0;\n```\nAjustei o cálculo e rodei os testes.' },
    { de: 'troca', texto: 'trabalho@exemplo.com' },
  ],
  t2: [{ de: 'voce', texto: 'Revise se alguma outra rota calcula frete por fora.' }],
  t3: [],
};
let ouvintePrevia: (() => void) | null = null;
const clona = <T>(x: T): T => JSON.parse(JSON.stringify(x));

export const nucleo = {
  estado: () => (noTauri ? invoke<Estado>('estado') : Promise.resolve(clona(previaEstado))),
  sincronizarContas: () => (noTauri ? invoke<void>('sincronizar_contas') : Promise.resolve()),
  historico: (thread: string) => (noTauri ? invoke<Linha[]>('historico', { thread }) : Promise.resolve(clona(previaLinhas[thread] ?? []))),
  async escolherProjeto() {
    if (!noTauri) {
      const p: Projeto = { id: 'p' + Date.now(), nome: 'Novo projeto', pasta: 'novo-projeto' };
      previaEstado.projetos.push(p);
      ouvintePrevia?.();
      return p;
    }
    const pasta = await open({ directory: true });
    return pasta ? invoke<Projeto>('abrir_projeto', { pasta }) : null;
  },
  tirarProjeto: (projeto: string) => (noTauri ? invoke<void>('tirar_projeto', { projeto }) : Promise.resolve()),
  novaThread: (t: { projeto: string; agente: Agente; nome: string; papel: string; gato: number }) => {
    if (!noTauri) {
      const nova: Thread = { ...t, id: 't' + Date.now(), conta: previaEstado.ativas[t.agente] ?? null };
      previaEstado.threads.push(nova);
      ouvintePrevia?.();
      return Promise.resolve(nova);
    }
    return invoke<Thread>('nova_thread', t);
  },
  tirarThread: (thread: string) => (noTauri ? invoke<void>('tirar_thread', { thread }) : Promise.resolve()),
  dizer: (thread: string, texto: string) => (noTauri ? invoke<void>('dizer', { thread, texto }) : Promise.resolve()),
  responder: (thread: string, id: string, sim: boolean, texto: string) => (noTauri ? invoke<void>('responder', { thread, id, sim, texto }) : Promise.resolve()),
  parar: (thread: string) => (noTauri ? invoke<void>('parar', { thread }) : Promise.resolve()),
  mudarTema: (tema: Tema) => {
    if (!noTauri) { previaEstado.tema = tema; return Promise.resolve(); }
    return invoke<void>('mudar_tema', { tema });
  },
  mudarTroca: (trocar: boolean) => {
    if (!noTauri) { previaEstado.trocar = trocar; ouvintePrevia?.(); return Promise.resolve(); }
    return invoke<void>('mudar_troca', { trocar });
  },
  usarConta: (thread: string, contaId: string) => {
    if (!noTauri) {
      const c = previaEstado.contas.find((x) => x.id === contaId);
      const t = previaEstado.threads.find((x) => x.id === thread);
      if (c && t) { t.agente = c.agente; t.conta = c.id; }
      ouvintePrevia?.();
      return Promise.resolve();
    }
    return invoke<void>('usar_conta', { thread, contaId });
  },
  selecionarContaAtiva: (contaId: string) => {
    if (!noTauri) {
      const c = previaEstado.contas.find((x) => x.id === contaId);
      if (c) previaEstado.ativas[c.agente] = c.id;
      ouvintePrevia?.();
      return Promise.resolve();
    }
    return invoke<void>('selecionar_conta_ativa', { contaId });
  },
  novaConta: (agente: Agente, nome?: string) => {
    if (!noTauri) {
      const n = previaEstado.contas.filter((c) => c.agente === agente).length + 1;
      const nova: Conta = {
        id: `${agente}-${Date.now()}`,
        agente,
        nome: nome?.trim() || `conta${n}@exemplo.com`,
        email: `conta${n}@exemplo.com`,
        organizacao: null,
        plano: 'Pro',
        padrao: false,
        conectada: true,
        volta: null,
        usado: 0,
      };
      previaEstado.contas.push(nova);
      previaEstado.ativas[agente] = nova.id;
      ouvintePrevia?.();
      return Promise.resolve(nova);
    }
    return invoke<Conta>('nova_conta', { agente, nome: nome ?? null });
  },
  conectarConta: (contaId: string) => {
    if (!noTauri) {
      const c = previaEstado.contas.find((x) => x.id === contaId);
      if (c) { c.conectada = true; c.email ??= 'pessoa@exemplo.com'; }
      ouvintePrevia?.();
      return Promise.resolve();
    }
    return invoke<void>('conectar_conta', { contaId });
  },
  renomearConta: (contaId: string, nome: string) => {
    if (!noTauri) {
      const c = previaEstado.contas.find((x) => x.id === contaId);
      if (c) c.nome = nome;
      ouvintePrevia?.();
      return Promise.resolve();
    }
    return invoke<void>('renomear_conta', { contaId, nome });
  },
  removerConta: (contaId: string) => {
    if (!noTauri) {
      previaEstado.contas = previaEstado.contas.filter((x) => x.id !== contaId);
      ouvintePrevia?.();
      return Promise.resolve();
    }
    return invoke<void>('remover_conta', { contaId });
  },
  ouvir: (f: { linha: (thread: string, l: Linha) => void; evento: (thread: string, e: Evento) => void; estado: () => void }) => {
    if (!noTauri) {
      ouvintePrevia = f.estado;
      return Promise.resolve([]);
    }
    return Promise.all([
      listen<{ thread: string; linha: Linha }>('linha', (e) => f.linha(e.payload.thread, e.payload.linha)),
      listen<{ thread: string; evento: Evento }>('evento', (e) => f.evento(e.payload.thread, e.payload.evento)),
      listen('estado', () => f.estado()),
    ]);
  },
};
