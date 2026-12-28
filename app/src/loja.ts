// Estado da tela. A verdade esta no nucleo: aqui fica so a copia e o que esta acontecendo agora.
import { createSignal } from 'solid-js';
import { createStore, produce, reconcile } from 'solid-js/store';
import {
  nucleo,
  ouve,
  pede,
  pj,
  type Agente,
  type Cartao,
  type Coluna,
  type Conta,
  type Estado,
  type Evento,
  type Gosto,
  type Linha,
  type Situacao,
  type Tema,
  type Thread,
} from './ponte';
import { PRONTOS } from '../../tema/nucleo.js';

export type Vida = '' | 'trabalha' | 'espera' | 'fala' | 'dorme';
export type Tela = 'projeto' | 'contas' | 'tema' | 'quadro' | 'gatos';
type Vivo = { vida: Vida; pedaco: string; permissoes: Evento[]; perguntas: Evento[]; longe: boolean };
const NOVO: Vivo = { vida: '', pedaco: '', permissoes: [], perguntas: [], longe: false };

export const [loja, muda] = createStore({
  pronta: false,
  sincronizando: false,
  atualizadoEm: 0,
  erro: '',
  /** Recado curto do que acabou de acontecer, como o lugar onde um arquivo foi salvo. */
  aviso: '',
  /** A versao nova: ja baixada ou nao, quanto falta (-1 parado). */
  nova: null as { versao: string; pronta: boolean; baixando: number } | null,
  projeto: '',
  thread: '',
  tela: 'projeto' as Tela,
  estado: {
    projetos: [],
    oficios: [],
    threads: [],
    contas: [],
    ativas: {},
    tema: null,
    trocar: true,
    gosto: null,
    tem: { claude: false, codex: false, gemini: false, antigravity: false, opencode: false },
  } as Estado,
  linhas: {} as Record<string, Linha[]>,
  vivo: {} as Record<string, Vivo>,
  quadro: { colunas: [] as Coluna[], cartoes: [] as Cartao[] },
  git: {} as Record<string, Situacao>,
  avisos: [] as Cartao[],
});

export const tema = (): Tema => loja.estado.tema ?? (PRONTOS[0] as Tema);
export const vivo = (id: string) => loja.vivo[id] ?? NOVO;
export const threads = () => loja.estado.threads.filter((t) => t.projeto === loja.projeto);
export const oficios = () => loja.estado.oficios.filter((o) => o.projeto === loja.projeto && !o.orquestra);
export const orquestrador = () => loja.estado.oficios.find((o) => o.projeto === loja.projeto && o.orquestra);
export const oficioDe = (t?: Thread) => loja.estado.oficios.find((o) => o.id === t?.oficio);
export const atual = (): Thread | undefined => loja.estado.threads.find((t) => t.id === loja.thread && t.projeto === loja.projeto);
export const projeto = () => loja.estado.projetos.find((p) => p.id === loja.projeto);
export const gosto = (): Gosto => loja.estado.gosto ?? {};
export const mudaGosto = async (g: Partial<Gosto>) => {
  const n = { ...gosto(), ...g };
  muda('estado', 'gosto', n);
  await tenta(nucleo.mudarGosto(JSON.parse(JSON.stringify(n))));
};

export const contaAtiva = (agente: Agente): Conta | undefined => {
  const id = loja.estado.ativas?.[agente];
  return (
    loja.estado.contas.find((c) => c.id === id) ??
    loja.estado.contas.find((c) => c.agente === agente && c.padrao) ??
    loja.estado.contas.find((c) => c.agente === agente)
  );
};
export const contaLimitada = (c?: Conta): boolean =>
  !!c && (!!(c.volta && c.volta * 1000 > Date.now()) || (c.usado !== null && c.usado >= 100));
export const rotuloConta = (c?: Conta): string =>
  !c ? 'Padrão do sistema' : c.padrao ? (c.email ? `Padrão do sistema: ${c.email}` : 'Padrão do sistema') : c.nome || c.email || 'Conta';
export const rotuloCurtoConta = (c?: Conta): string =>
  !c ? 'Padrão do sistema' : c.padrao ? (c.email ?? 'Padrão do sistema') : c.nome || c.email || 'Conta';

const comVivo = (id: string, f: (v: Vivo) => void) =>
  muda(
    produce((s) => {
      f((s.vivo[id] ??= { ...NOVO, permissoes: [], perguntas: [] }));
    }),
  );

/** As frases do nucleo nao tem acento no codigo; a tela devolve os que aparecem mais. */
const ACENTO: [RegExp, string][] = [
  [/\bnao\b/g, 'não'],
  [/\bNao\b/g, 'Não'],
  [/\bvoce\b/g, 'você'],
  [/\bVoce\b/g, 'Você'],
  [/\bja\b/g, 'já'],
  [/\bJa\b/g, 'Já'],
  [/\besta\b/g, 'está'],
  [/\bversoes\b/g, 'versões'],
  [/\bversao\b/g, 'versão'],
  [/\bso\b/g, 'só'],
  [/\bha\b/g, 'há'],
  [/\bmaquina\b/g, 'máquina'],
  [/\bconexao\b/g, 'conexão'],
  [/\bpagina\b/g, 'página'],
  [/\bendereco\b/g, 'endereço'],
  [/\bexpressao\b/g, 'expressão'],
  [/\btitulo\b/g, 'título'],
  [/\bIsso nao\b/g, 'Isso não'],
  [/\bsumiu\b/g, 'sumiu'],
  [/\bAinda ha\b/g, 'Ainda há'],
  [/\bnumeros\b/g, 'números'],
  [/\bhifen\b/g, 'hífen'],
  [/\bacao\b/g, 'ação'],
  [/\bcopia\b/g, 'cópia'],
  [/\bconferencia\b/g, 'conferência'],
];
export const acentua = (t: string) => ACENTO.reduce((x, [r, n]) => x.replace(r, n), t);
export const falha = (e: unknown) => muda('erro', acentua(e instanceof Error ? e.message : String(e)));
/** Roda um pedido ao nucleo. O erro aparece na tela, nunca some calado. */
export const tenta = async <T>(p: Promise<T>): Promise<T | undefined> => {
  try {
    const r = await p;
    muda('erro', '');
    return r;
  } catch (e) {
    falha(e);
  }
};

export const recarrega = async () => {
  const e = await tenta(nucleo.estado());
  if (e) {
    muda('estado', reconcile(e));
    if (!projeto()) muda('projeto', e.projetos[0]?.id ?? '');
  }
};
export const recarregaQuadro = async () => {
  const q = await tenta(pede<{ colunas: Coluna[]; cartoes: Cartao[] }>('quadro'));
  if (q) muda('quadro', reconcile(q));
};
export const recarregaGit = async (p = loja.projeto) => {
  if (!p) return;
  try {
    muda('git', p, reconcile(await pj(p, 'situacao', {})));
  } catch {
    /* sem Git ou sem conexao: a tela de versoes diz o motivo */
  }
};
export const sincronizarContas = async () => {
  if (loja.sincronizando) return;
  muda('sincronizando', true);
  await tenta(nucleo.sincronizarContas());
  await recarrega();
  muda({ sincronizando: false, atualizadoEm: Date.now() });
};

export const abreThread = async (id: string) => {
  const t = loja.estado.threads.find((x) => x.id === id);
  muda({ thread: id, ...(t && t.projeto !== loja.projeto ? { projeto: t.projeto } : {}), tela: 'projeto' });
  if (id && !loja.linhas[id]) muda('linhas', id, (await tenta(nucleo.historico(id))) ?? []);
};
export const abreProjeto = (id: string) => {
  muda({ projeto: id, thread: '', tela: 'projeto' });
  void recarregaGit(id);
  void nucleo.vigiar(id).catch(() => {});
};
export const abreTela = (tela: Tela) => muda('tela', loja.tela === tela ? 'projeto' : tela);
export const veste = (t: Tema) => {
  muda('estado', 'tema', t);
  void tenta(nucleo.mudarTema(JSON.parse(JSON.stringify(t))));
};

/** A conversa em que a pessoa escreve quando nenhuma esta aberta: a do orquestrador. */
export const conversaDoOrquestrador = async (): Promise<string | undefined> => {
  const o = orquestrador();
  if (!o) return;
  const t = threads()
    .filter((x) => x.oficio === o.id)
    .at(-1);
  if (t) return t.id;
  const n = await tenta(nucleo.novaThread(loja.projeto, o.id));
  if (n) {
    await recarrega();
    return n.id;
  }
};
export const novaConversa = async (oficio: string) => {
  const n = await tenta(nucleo.novaThread(loja.projeto, oficio));
  if (n) {
    await recarrega();
    await abreThread(n.id);
  }
  return n?.id;
};

export const diz = async (id: string, texto: string) => {
  comVivo(id, (v) => {
    v.vida = 'trabalha';
  });
  try {
    await nucleo.dizer(id, texto);
    muda('erro', '');
    return true;
  } catch (e) {
    comVivo(id, (v) => {
      v.vida = '';
    });
    falha(e);
    return false;
  }
};
const vidaDe = (v: Vivo): Vida => (v.permissoes.length || v.perguntas.length ? 'espera' : 'trabalha');
export const responde = (id: string, p: Evento, sim: boolean) => {
  comVivo(id, (v) => {
    v.permissoes = v.permissoes.filter((x) => x.id !== p.id);
    v.vida = vidaDe(v);
  });
  void tenta(nucleo.responder(id, p.id!, sim, p.alvo || p.nome || ''));
};
export const respondePergunta = (id: string, p: Evento, texto: string) => {
  comVivo(id, (v) => {
    v.perguntas = v.perguntas.filter((x) => x.id !== p.id);
    v.vida = vidaDe(v);
  });
  void tenta(nucleo.responderPergunta(p.id!, texto, p.texto ?? ''));
};

// O texto chega em muitos pedacos por segundo: junta e escreve uma vez por quadro.
const junta = new Map<string, string>();
let quadro = 0;
const despeja = () => {
  quadro = 0;
  for (const [id, t] of junta)
    comVivo(id, (v) => {
      v.pedaco += t;
      v.vida = 'fala';
    });
  junta.clear();
};

/** O que mudou na pasta. Cada tela aberta escuta e decide se le de novo. */
export type Mexida = { projeto: string; caminhos: string[]; git: boolean };
export const [mexida, avisaMexida] = createSignal<Mexida>({ projeto: '', caminhos: [], git: false }, { equals: false });
let esperaGit = 0;
const mexeu = (m: Mexida) => {
  avisaMexida(m);
  clearTimeout(esperaGit);
  esperaGit = window.setTimeout(() => void recarregaGit(m.projeto), 250);
};

export const liga = async () => {
  await Promise.all([
    ouve<{ thread: string; linha: Linha }>('linha', ({ thread: t, linha: l }) => {
      if (l.de === 'agente') {
        junta.delete(t);
        comVivo(t, (v) => {
          v.pedaco = '';
        });
      }
      if (loja.linhas[t]) muda('linhas', t, (x) => [...x, l]);
    }),
    ouve('estado', () => void recarrega()),
    ouve('quadro', () => void recarregaQuadro()),
    ouve<Cartao>('lembrete', (c) => muda('avisos', (a) => [...a.filter((x) => x.id !== c.id), c])),
    ouve<Mexida>('arquivos', mexeu),
    ouve<{ thread: string; evento: Evento }>('evento', ({ thread: t, evento: e }) => {
      if (e.tipo === 'pedaco') {
        junta.set(t, (junta.get(t) ?? '') + e.texto);
        quadro ||= requestAnimationFrame(despeja);
        return;
      }
      comVivo(t, (v) => {
        if (e.tipo === 'permissao') {
          v.permissoes = [...v.permissoes.filter((x) => x.id !== e.id), e];
          v.vida = 'espera';
        } else if (e.tipo === 'pergunta') {
          v.perguntas = [...v.perguntas, e];
          v.vida = 'espera';
        } else if (e.tipo === 'perguntaFim') {
          v.perguntas = v.perguntas.filter((x) => x.id !== e.id);
          if (v.vida === 'espera') v.vida = vidaDe(v);
        } else if (e.tipo === 'acao' || e.tipo === 'comecou') {
          if (v.vida !== 'espera') v.vida = 'trabalha';
        } else if (e.tipo === 'longe') v.longe = true;
        else if (e.tipo === 'perto') v.longe = false;
        else if (e.tipo === 'semConta') {
          v.vida = 'dorme';
          v.permissoes = [];
          v.perguntas = [];
        } else if (e.tipo === 'caiu' && e.continua) v.longe = true;
        else if (e.tipo === 'fim' || e.tipo === 'caiu') {
          if (v.vida !== 'dorme') v.vida = '';
          v.pedaco = '';
          v.permissoes = [];
          v.perguntas = [];
        }
      });
    }),
  ]);
  await Promise.all([recarrega(), recarregaQuadro()]);
  if (loja.projeto) {
    void recarregaGit();
    void nucleo.vigiar(loja.projeto).catch(() => {});
  }
  muda('pronta', true);
  // Sincroniza status real das contas em segundo plano sem travar a abertura.
  void sincronizarContas();
};

/** Pede um texto a um agente e espera ele terminar. A conversa fica no projeto, para a pessoa ver de onde veio. */
const fins = new Map<string, ((erro: string | null) => void)[]>();
void ouve<{ thread: string; evento: Evento }>('evento', ({ thread, evento: e }) => {
  if (e.tipo !== 'fim' && e.tipo !== 'semConta' && !(e.tipo === 'caiu' && !e.continua)) return;
  const f = fins.get(thread);
  if (!f) return;
  fins.delete(thread);
  const erro =
    e.tipo === 'semConta' ? 'Todas as contas estão no limite' : e.tipo === 'caiu' ? e.motivo || 'O agente fechou' : (e.erro ?? null);
  setTimeout(() => f.forEach((x) => x(erro)), 60);
});
export const esperaFim = (thread: string) =>
  new Promise<void>((ok, ruim) => fins.set(thread, [...(fins.get(thread) ?? []), (e) => (e ? ruim(new Error(e)) : ok())]));
export const ultimaFala = async (thread: string) => (await nucleo.historico(thread)).filter((l) => l.de === 'agente').at(-1)?.texto ?? '';
export const conversaCom = async (nome: string, papel: string, gato: number, titulo?: string): Promise<Thread> => {
  const p = loja.projeto,
    o = loja.estado.oficios.find((x) => x.projeto === p && x.nome.toLowerCase() === nome.toLowerCase());
  const agente = o?.agente ?? orquestrador()?.agente ?? 'claude';
  const t = o ? await nucleo.novaThread(p, o.id) : await nucleo.novoOficio({ projeto: p, agente, nome, papel, gato });
  if (titulo) await nucleo.mudarThread(t.id, { nome: titulo });
  await recarrega();
  return loja.estado.threads.find((x) => x.id === t.id) ?? t;
};
export const pedeTexto = async (nome: string, papel: string, gato: number, titulo: string, pedido: string) => {
  const t = await conversaCom(nome, papel, gato, titulo),
    f = esperaFim(t.id);
  if (!(await diz(t.id, pedido))) throw new Error(loja.erro || 'O agente não abriu');
  await f;
  return ultimaFala(t.id);
};
