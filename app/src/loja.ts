// Estado da tela. A verdade esta no nucleo: aqui fica so a copia e o que esta acontecendo agora.
import { createSignal } from 'solid-js';
import { createStore, produce, reconcile } from 'solid-js/store';
import {
  nucleo,
  ouve,
  pede,
  pj,
  type Agente,
  type Anexo,
  type Cartao,
  type Coluna,
  type Conta,
  type Estado,
  type Evento,
  type Gosto,
  type Linha,
  type Modo,
  type Opcao,
  type Rotina,
  type Situacao,
  type Tema,
  type Thread,
} from './ponte';
import { PRONTOS } from '../../tema/nucleo.js';

export type Vida = '' | 'trabalha' | 'espera' | 'fala' | 'dorme';
export type Tela =
  'projeto' | 'ajustes' | 'contas' | 'tema' | 'gatos' | 'rotinas' | 'maquinas' | 'atalhos' | 'memoria' | 'conectores' | 'novo';
type Vivo = { vida: Vida; pedaco: string; permissoes: Evento[]; perguntas: Evento[]; longe: boolean; desde: number };
const NOVO: Vivo = { vida: '', pedaco: '', permissoes: [], perguntas: [], longe: false, desde: 0 };
/** O que a pessoa escreveu e ainda nao mandou, por conversa. Conversa que ainda nao nasceu usa o projeto. */
export type Rascunho = { texto: string; anexos: Anexo[] };
const VAZIO: Rascunho = { texto: '', anexos: [] };
const le = <T>(k: string, p: T): T => {
  try {
    return JSON.parse(localStorage.getItem(k) ?? 'null') ?? p;
  } catch {
    return p;
  }
};
const grava = (k: string, v: unknown) => {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch {
    /* cheio ou bloqueado: so nao lembra */
  }
};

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
  /** A tarefa que o quadro deve abrir assim que aparecer. */
  tarefa: '',
  rotinas: [] as Rotina[],
  rascunhos: le<Record<string, Rascunho>>('concat.rascunhos', {}),
  /** O que a pessoa mandou enquanto o agente trabalhava, na ordem. Vai sozinho quando ele termina. */
  filas: le<Record<string, Rascunho[]>>('concat.filas', {}),
  /** Comandos e modelos que cada agente disse que tem. */
  sabe: le<Record<string, { comandos: Opcao[]; modelos: Opcao[] }>>('concat.sabe', {}),
  /** Conversas que responderam enquanto a pessoa estava em outro lugar. */
  novas: le<string[]>('concat.novas', []),
  /** Com que modo e com que agente nasce a proxima conversa. */
  modoNovo: le<Modo>('concat.modo', 'perguntar'),
  oficioNovo: '',
  /** A ultima conversa de cada projeto, para voltar nela. */
  ultimas: le<Record<string, string>>('concat.ultimas', {}),
  /** O gato de cada agente proposto, pelo id da proposta: o cartao some e volta, o gato fica. */
  propostos: le<Record<string, number>>('concat.propostos', {}),
});

export const tema = (): Tema => loja.estado.tema ?? (PRONTOS[0] as Tema);
export const vivo = (id: string) => loja.vivo[id] ?? NOVO;
export const threads = () => loja.estado.threads.filter((t) => t.projeto === loja.projeto);
export const oficios = () => loja.estado.oficios.filter((o) => o.projeto === loja.projeto && !o.orquestra);
export const orquestrador = () => loja.estado.oficios.find((o) => o.projeto === loja.projeto && o.orquestra);
export const oficioDe = (t?: Thread) => loja.estado.oficios.find((o) => o.id === t?.oficio);
export const atual = (): Thread | undefined => loja.estado.threads.find((t) => t.id === loja.thread && t.projeto === loja.projeto);
/** O lugar que a tela mostra: a pasta do projeto ou, com a conversa numa copia, a copia dela. */
export const aqui = () => (atual()?.copia ? `${loja.projeto}~${loja.thread}` : loja.projeto);
/** A pasta e a maquina desse lugar. */
export const lugar = () => {
  const c = atual()?.copia,
    p = projeto();
  return { pasta: c?.pasta ?? p?.pasta ?? '', maquina: (c ? c.maquina : p?.maquina) ?? null };
};
export const geral = () => loja.estado.projetos.find((p) => p.geral);
export const noGeral = () => !!projeto()?.geral;
export const projetos = () => loja.estado.projetos.filter((p) => !p.geral);
export const chaveRascunho = () => loja.thread || `novo:${loja.projeto}`;
export const rascunho = () => loja.rascunhos[chaveRascunho()] ?? VAZIO;
export const mudaRascunho = (m: Partial<Rascunho>, k = chaveRascunho()) => {
  const n = { ...(loja.rascunhos[k] ?? VAZIO), ...m };
  muda('rascunhos', k, n.texto || n.anexos.length ? n : undefined!);
  // A miniatura pode ser grande demais para a memoria do navegador; sem ela o anexo continua valendo.
  grava('concat.rascunhos', loja.rascunhos);
};
/** Junta algo a mensagem que a pessoa esta escrevendo: um arquivo, um trecho de codigo, um pedaco da pagina. */
export const juntaNaMensagem = (a: Anexo) => {
  const v = rascunho().anexos;
  if (v.some((x) => x.nome === a.nome && x.caminho === a.caminho && x.texto === a.texto)) return;
  mudaRascunho({ anexos: [...v, a] });
  pedeFoco();
};
export const [focoNaCaixa, pedeFoco] = createSignal<void>(undefined, { equals: false });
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
  !!c && (!!(c.volta && c.volta * 1000 > Date.now()) || (c.usado !== null && c.usado >= 100 && !c.volta));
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
let ditoAqui = '';
export const falha = (e: unknown) => {
  ditoAqui = loja.projeto;
  muda('erro', acentua(e instanceof Error ? e.message : String(e)));
};
/** O erro e do projeto em que aconteceu: trocar de projeto leva ele embora. */
export const limpaErro = () => {
  if (loja.erro && ditoAqui !== loja.projeto) muda('erro', '');
};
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

/** Le de novo em segundo plano. Dar certo nao apaga o erro que a pessoa ainda nao leu. */
const calado = <T>(p: Promise<T>): Promise<T | undefined> => p.catch((e) => void falha(e));
export const recarrega = async () => {
  const e = await calado(nucleo.estado());
  if (e) {
    muda('estado', reconcile(e));
    if (!projeto()) abreProjeto((e.projetos.find((p) => !p.geral) ?? e.projetos[0])?.id ?? '');
  }
};
export const recarregaQuadro = async () => {
  const q = await calado(pede<{ colunas: Coluna[]; cartoes: Cartao[] }>('quadro'));
  if (q) muda('quadro', reconcile(q));
};
export const recarregaRotinas = async () => {
  const r = await calado(nucleo.rotinas());
  if (r) muda('rotinas', reconcile(r));
};
export const recarregaGit = async (p = aqui()) => {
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
  muda({ thread: id, ...(t ? { projeto: t.projeto } : {}), tela: 'projeto' });
  limpaErro();
  muda('ultimas', loja.projeto, id);
  grava('concat.ultimas', loja.ultimas);
  vista(id);
  if (id && !loja.linhas[id]) muda('linhas', id, (await tenta(nucleo.historico(id))) ?? []);
};
export const abreProjeto = (id: string) => {
  // Volta para a conversa em que a pessoa estava, ou para a mais recente do projeto.
  const daqui = loja.estado.threads.filter((t) => t.projeto === id && !t.arquivada),
    antes = daqui.find((t) => t.id === loja.ultimas[id]) ?? [...daqui].sort((a, b) => (b.mexida ?? 0) - (a.mexida ?? 0))[0];
  muda({ projeto: id, thread: '', tela: 'projeto' });
  limpaErro();
  if (antes && loja.ultimas[id] !== '') void abreThread(antes.id);
};
export const mudaProposto = (id: string, gato: number) => {
  muda('propostos', id, gato);
  grava('concat.propostos', loja.propostos);
};
export const mudaModoNovo = (m: Modo) => {
  muda('modoNovo', m);
  grava('concat.modo', m);
};
/** A pessoa viu a resposta: tira a marca. */
const vista = (id: string) => {
  if (!loja.novas.includes(id)) return;
  muda('novas', (v) => v.filter((x) => x !== id));
  grava('concat.novas', loja.novas);
};
export const abreTela = (tela: Tela) => muda('tela', loja.tela === tela ? 'projeto' : tela);
export const veste = (t: Tema) => {
  muda('estado', 'tema', t);
  void tenta(nucleo.mudarTema(JSON.parse(JSON.stringify(t))));
};

/** A conversa nasce na primeira fala, com o agente escolhido na tela vazia ou o do projeto. */
export const nasceConversa = async (): Promise<string | undefined> => {
  const o = loja.estado.oficios.find((x) => x.id === loja.oficioNovo && x.projeto === loja.projeto) ?? orquestrador();
  if (!o) return;
  const n = await tenta(nucleo.novaThread(loja.projeto, o.id));
  if (!n) return;
  if (loja.modoNovo !== 'perguntar') await tenta(nucleo.mudarThread(n.id, { modo: loja.modoNovo }));
  await recarrega();
  return n.id;
};
/** Abre a tela vazia; nada e criado ate a pessoa falar. */
export const novaConversa = async (oficio = '') => {
  muda('oficioNovo', oficio);
  await abreThread('');
  pedeFoco();
};
export const diz = async (id: string, texto: string, anexos: Anexo[] = []) => {
  comVivo(id, (v) => {
    v.vida = 'trabalha';
    v.desde = Date.now();
  });
  try {
    // Trecho de codigo ou de pagina vai dentro da mensagem; arquivo vai pelo caminho.
    const trechos = anexos.filter((a) => a.texto).map((a) => `${a.nome}\n\`\`\`\n${a.texto}\n\`\`\``);
    await nucleo.dizer(
      id,
      [texto, ...trechos].filter(Boolean).join('\n\n'),
      anexos.filter((a) => a.caminho).map((a) => ({ tipo: '', ...a })),
    );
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
/** Agente que termina a vez antes de ouvir outra coisa: para falar com ele agora, e preciso parar. */
const OUVE_NO_MEIO: Agente[] = ['claude'];
export const mudaFila = (id: string, f: (v: Rascunho[]) => Rascunho[]) => {
  const v = f(loja.filas[id] ?? []);
  muda('filas', id, v.length ? v : undefined!);
  grava('concat.filas', loja.filas);
};
/** Quem mandou parar quer falar antes: o que esperava continua na fila. */
const paradas = new Set<string>();
export const para = (id: string) => {
  paradas.add(id);
  void tenta(nucleo.parar(id));
};
const proximaDaFila = async (id: string) => {
  const m = loja.filas[id]?.[0];
  if (!m || paradas.delete(id)) return;
  mudaFila(id, (v) => v.slice(1));
  if (!(await diz(id, m.texto, m.anexos))) mudaFila(id, (v) => [m, ...v]);
};
/** Passa na frente de todo mundo. */
export const mandaAgora = async (id: string, i: number) => {
  const m = loja.filas[id]?.[i];
  if (!m) return;
  const t = loja.estado.threads.find((x) => x.id === id),
    ocupado = ['trabalha', 'fala', 'espera'].includes(vivo(id).vida);
  if (ocupado && !OUVE_NO_MEIO.includes(t?.agente ?? 'claude')) {
    mudaFila(id, (v) => [m, ...v.filter((_, j) => j !== i)]);
    return void (await tenta(nucleo.parar(id)));
  }
  mudaFila(id, (v) => v.filter((_, j) => j !== i));
  if (!(await diz(id, m.texto, m.anexos))) mudaFila(id, (v) => [m, ...v]);
};
export const deNovo = async (id: string) => {
  comVivo(id, (v) => {
    v.vida = 'trabalha';
    v.desde = Date.now();
  });
  if ((await tenta(nucleo.tentarDeNovo(id).then(() => true))) === undefined)
    comVivo(id, (v) => {
      v.vida = '';
    });
};
const vidaDe = (v: Vivo): Vida => (v.permissoes.length || v.perguntas.length ? 'espera' : 'trabalha');
export const responde = (id: string, p: Evento, sim: boolean, sempre = false) => {
  comVivo(id, (v) => {
    v.permissoes = v.permissoes.filter((x) => x.id !== p.id);
    v.vida = vidaDe(v);
  });
  void tenta(nucleo.responder(id, p.id!, sim, p.nome === 'ExitPlanMode' ? 'o plano' : p.alvo || p.nome || '', sempre));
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
    ouve('rotinas', () => void recarregaRotinas()),
    ouve<Cartao>('lembrete', (c) => muda('avisos', (a) => [...a.filter((x) => x.id !== c.id), c])),
    ouve<Mexida>('arquivos', mexeu),
    ouve<{ thread: string; evento: Evento }>('evento', ({ thread: t, evento: e }) => {
      if (e.tipo === 'pedaco') {
        junta.set(t, (junta.get(t) ?? '') + e.texto);
        quadro ||= requestAnimationFrame(despeja);
        return;
      }
      if (e.tipo === 'sabe') {
        const a = loja.estado.threads.find((x) => x.id === t)?.agente;
        if (!a) return;
        const antes = loja.sabe[a];
        muda('sabe', a, {
          comandos: e.comandos?.length ? e.comandos : (antes?.comandos ?? []),
          modelos: e.modelos?.length ? e.modelos : (antes?.modelos ?? []),
        });
        return grava('concat.sabe', loja.sabe);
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
          if (e.tipo === 'comecou' || !v.vida) v.desde = Date.now();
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
      // So a janela principal cuida da fila: a do lado mostra, nao manda.
      if (e.tipo === 'fim' && !e.erro && !location.hash) void proximaDaFila(t);
      if (e.tipo === 'fim' && (loja.thread !== t || loja.tela !== 'projeto' || !document.hasFocus()) && !loja.novas.includes(t)) {
        muda('novas', (x) => [...x, t]);
        grava('concat.novas', loja.novas);
      }
    }),
  ]);
  window.addEventListener('focus', () => loja.thread && vista(loja.thread));
  await Promise.all([recarrega(), recarregaQuadro(), recarregaRotinas()]);
  // Uma janela que abriu agora nao viu o comeco: pergunta quem esta trabalhando.
  const agindo = await pede<[string, boolean][]>('trabalhando').catch(() => []);
  for (const [id, espera] of agindo ?? [])
    comVivo(id, (v) => {
      v.vida ||= espera ? 'espera' : 'trabalha';
      v.desde ||= Date.now();
    });
  muda('pronta', true);
  // Sincroniza status real das contas em segundo plano sem travar a abertura.
  void sincronizarContas();
};

/** Uma conversa com um agente pelo nome; se ele ainda nao existe, nasce. */
export const conversaCom = async (nome: string, papel: string, gato: number, titulo?: string): Promise<Thread> => {
  const p = loja.projeto,
    o = loja.estado.oficios.find((x) => x.projeto === p && x.nome.toLowerCase() === nome.toLowerCase());
  const agente = o?.agente ?? orquestrador()?.agente ?? 'claude';
  const t = o ? await nucleo.novaThread(p, o.id) : await nucleo.novoOficio({ projeto: p, agente, nome, papel, gato });
  if (titulo) await nucleo.mudarThread(t.id, { nome: titulo });
  await recarrega();
  return loja.estado.threads.find((x) => x.id === t.id) ?? t;
};
