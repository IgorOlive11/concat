// Tudo que a tela pede ao nucleo, com tipo. Nenhum outro arquivo chama invoke.
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { open } from '@tauri-apps/plugin-dialog';

export type Agente = 'claude' | 'codex';
export type Projeto = { id: string; nome: string; pasta: string };
export type Thread = { id: string; projeto: string; agente: Agente; nome: string; papel: string; gato: number; conta: string | null };
export type Conta = { id: string; agente: Agente; nome: string; volta: number | null; usado: number | null };
export type Tema = { name: string; modo: 'Escuro' | 'Claro'; cor: string; c2: string; fundo: string; transp: number; letra: string; gatos: string };
export type Estado = { projetos: Projeto[]; threads: Thread[]; contas: Conta[]; tema: Tema | null; trocar: boolean; tem: Record<Agente, boolean> };
export type Linha = { de: 'voce' | 'agente' | 'acao' | 'aviso' | 'troca' | 'limite' | 'resposta'; texto?: string; nome?: string; sim?: boolean; volta?: number | null };
export type Evento = { tipo: 'pronto' | 'pedaco' | 'mensagem' | 'acao' | 'acaoFim' | 'permissao' | 'limite' | 'uso' | 'fim' | 'caiu' | 'semConta'; id?: string; texto?: string; nome?: string; alvo?: string; motivo?: string; erro?: string | null };

export const nucleo = {
  estado: () => invoke<Estado>('estado'),
  historico: (thread: string) => invoke<Linha[]>('historico', { thread }),
  async escolherProjeto() { const pasta = await open({ directory: true }); return pasta ? invoke<Projeto>('abrir_projeto', { pasta }) : null; },
  tirarProjeto: (projeto: string) => invoke<void>('tirar_projeto', { projeto }),
  novaThread: (t: { projeto: string; agente: Agente; nome: string; papel: string; gato: number }) => invoke<Thread>('nova_thread', t),
  tirarThread: (thread: string) => invoke<void>('tirar_thread', { thread }),
  dizer: (thread: string, texto: string) => invoke<void>('dizer', { thread, texto }),
  responder: (thread: string, id: string, sim: boolean, texto: string) => invoke<void>('responder', { thread, id, sim, texto }),
  parar: (thread: string) => invoke<void>('parar', { thread }),
  mudarTema: (tema: Tema) => invoke<void>('mudar_tema', { tema }),
  mudarTroca: (trocar: boolean) => invoke<void>('mudar_troca', { trocar }),
  usarConta: (thread: string, conta: string) => invoke<void>('usar_conta', { thread, conta }),
  novaConta: (agente: Agente, nome: string) => invoke<void>('nova_conta', { agente, nome }),
  ouvir: (f: { linha: (thread: string, l: Linha) => void; evento: (thread: string, e: Evento) => void; estado: () => void }) => Promise.all([
    listen<{ thread: string; linha: Linha }>('linha', (e) => f.linha(e.payload.thread, e.payload.linha)), listen<{ thread: string; evento: Evento }>('evento', (e) => f.evento(e.payload.thread, e.payload.evento)), listen('estado', () => f.estado())
  ])
};
