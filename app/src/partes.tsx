// Pecas que se repetem. Cada uma existe so aqui.
import {
  createEffect,
  createMemo,
  createSignal,
  For,
  Match,
  onCleanup,
  onMount,
  Show,
  splitProps,
  Switch,
  type JSX,
  ErrorBoundary,
} from 'solid-js';
import { GATOS, gato, coresFundo } from '../../tema/nucleo.js';
import { ligaFundo } from '../../tema/fundo.js';
import { gosto, tema, type Vida } from './loja';
import type { Agente } from './ponte';

export const calmo = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const ESTADO: Record<Vida, string> = { '': '', trabalha: 'Trabalhando', espera: 'Espera você', fala: 'Respondendo', dorme: 'Sem limite' };
export const estadoTexto = (v: Vida) => ESTADO[v];

export const horaCurta = (s?: number | null) =>
  s ? new Date(s * 1000).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '';

export const tempoRestante = (s?: number | null) => {
  if (!s) return '';
  const min = Math.max(1, Math.round((s * 1000 - Date.now()) / 60000));
  if (min < 60) return `volta em ${min} min`;
  const h = Math.floor(min / 60);
  const r = min % 60;
  return r ? `volta em ${h}h ${r}min` : `volta em ${h}h`;
};

/** Os gatos prontos e depois os que a pessoa montou. O numero guardado no agente conta nesta ordem. */
export const todosGatos = () => [...GATOS, ...((gosto().gatos ?? []) as unknown as typeof GATOS)];
export function Gato(p: { gato: number; vida?: Vida; lado: number }) {
  const src = createMemo(() =>
    gato(
      todosGatos()[p.gato] ?? GATOS[0],
      tema().gatos === 'Cinza' ? tema().modo : '',
      calmo && p.vida !== 'dorme' ? '' : p.vida || 'parado',
    ),
  );
  return <img class="gato" src={src()} alt="" width={p.lado} height={Math.round((p.lado * 78) / 76)} />;
}

/** Desenhos de linha. Um lugar so, para todos terem o mesmo traco. */
const TRACOS = {
  mais: 'M12 5v14M5 12h14',
  fecha: 'M6 6l12 12M18 6L6 18',
  baixo: 'M6 9l6 6 6-6',
  lado: 'M9 6l6 6-6 6',
  volta: 'M15 6l-6 6 6 6',
  envia: 'M12 20V4M5 11l7-7 7 7',
  certo: 'M5 12.5l4.5 4.5L19 7',
  terminal: 'M5 7l5 5-5 5M12 17h7',
  ajustes: 'M4 7h9M17 7h3M15 5v4M4 12h3M11 12h9M9 10v4M4 17h7M15 17h5M13 15v4',
  pessoas: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75',
  quadro: 'M4 5h4v14H4zM10 5h4v9h-4zM16 5h4v12h-4z',
  pasta: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  arquivo: 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5',
  spec: 'M9 4H6a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-3M9 3h6v3H9zM8 12h8M8 16h5',
  versoes: 'M6 4v10M6 20a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5M18 9a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5M18 9c0 5-6 4-11 7',
  pedido: 'M6 9v12M6 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6M18 15V9a3 3 0 0 0-3-3h-3M18 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6',
  provas: 'M9 3h6M10 3v6L4.5 18.5A1.7 1.7 0 0 0 6 21h12a1.7 1.7 0 0 0 1.5-2.5L14 9V3M7 15h10',
  navegador: 'M3 5h18v14H3zM3 9h18M6 7h.01M9 7h.01',
  banco: 'M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3zM4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3',
  foguete: 'M12 15l-3-3c1-5 4-8 10-9-1 6-4 9-9 10M9 12H5l2-4h4M12 15v4l4-2v-4M5 19c0-2 1-3 2-3s2 1 2 2-1 2-4 2z',
  conversa: 'M4 5h16v11H9l-5 4z',
  painel: 'M4 20V10M10 20V4M16 20v-7M21 20H3',
  busca: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14M20 20l-4-4',
  recarrega: 'M20 11a8 8 0 1 0-2.3 6M20 5v6h-6',
  mais3: 'M5 12h.01M12 12h.01M19 12h.01',
  baixa: 'M12 4v11M7 11l5 5 5-5M5 20h14',
  lixo: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13',
  lapis: 'M4 20l1-4L16 5l3 3L8 19zM14 7l3 3',
  nuvem: 'M7 18a4.5 4.5 0 0 1-.5-9A6 6 0 0 1 18 8a5 5 0 0 1-.5 10zM12 12v6',
  lua: 'M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z',
  grande: 'M4 10V4h6M20 14v6h-6M4 4l6 6M20 20l-6-6',
  olho: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6',
  roda: 'M8 5l11 7-11 7z',
  para: 'M7 7h10v10H7z',
  pausa: 'M9 5v14M15 5v14',
  tesoura: 'M8 8.500 20 18M8 15.500 20 6M6 9a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5M6 20a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5',
  ima: 'M6 4v8a6 6 0 0 0 12 0V4h-4v8a2 2 0 0 1-4 0V4zM6 8h4M14 8h4',
  encosta: 'M3 7h7v10H3zM14 7h7v10h-7zM10 12h4',
  troca: 'M4 5v14l8-7zM20 5v14l-8-7z',
  brilho: 'M12 3v5M12 16v5M3 12h5M16 12h5M6 6l3 3M15 15l3 3M18 6l-3 3M9 15l-3 3',
  olhoFechado:
    'M4 4l16 16M9.500 5.300A10 10 0 0 1 12 5c6.500 0 10 7 10 7a17 17 0 0 1-3 3.800M6 7a16 16 0 0 0-4 5s3.500 7 10 7a10 10 0 0 0 4.500-1',
  altoFalante: 'M4 9v6h4l5 4V5L8 9zM16.500 9a4 4 0 0 1 0 6M19 6.500a8 8 0 0 1 0 11',
  mudo: 'M4 9v6h4l5 4V5L8 9zM17 10l5 5M22 10l-5 5',
  cadeadoAberto: 'M6 11h12v9H6zM8 11V8a4 4 0 0 1 7.500-2',
  legenda: 'M3 6h18v12H3zM7 11h4M7 14h7M14 11h3',
  chave: 'M12 5l7 7-7 7-7-7z',
  gira: 'M20 12a8 8 0 1 1-2.500-5.800M20 4v5h-5',
  inteira: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  microfone: 'M12 15a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3M6 11v1a6 6 0 0 0 12 0v-1M12 18v3',
  salva: 'M5 4h11l3 3v13H5zM8 4v5h7V4M8 20v-6h8v6',
  funil: 'M4 5h16l-6 8v6l-4-2v-4z',
  grafico: 'M4 4v16h16M8 16v-5M12 16V7M16 16v-3',
  borda: 'M4 4h16v16H4zM12 4v16M4 12h16',
  alinha: 'M4 6h16M4 12h10M4 18h13',
  alinhaMeio: 'M4 6h16M7 12h10M5 18h14',
  alinhaFim: 'M4 6h16M10 12h10M7 18h13',
  alinhaTudo: 'M4 6h16M4 12h16M4 18h16',
  numero: 'M9 4 7 20M17 4l-2 16M4 9h17M3 15h17',
  balde: 'M5 12l7-7 7 7-7 7zM12 5 9 2M5 12h14M20 16c1 1.5 1.5 2.3 1.5 3a1.5 1.5 0 0 1-3 0c0-.7.5-1.5 1.5-3',
  mao: 'M8 12V6a1.5 1.5 0 0 1 3 0v5V4.5a1.5 1.5 0 0 1 3 0V11 6a1.5 1.5 0 0 1 3 0v8a6 6 0 0 1-6 6c-3 0-4.500-1.500-6-4.500L4 13a1.500 1.500 0 0 1 2.500-1.500z',
  externo: 'M14 4h6v6M20 4l-9 9M18 14v5H5V6h5',
  gato: 'M5 13V4l4.2 3.6a10 10 0 0 1 5.6 0L19 4v9a7 7 0 0 1-14 0zM9.6 12v1.4M14.4 12v1.4',
  frente: 'M8 8h12v12H8zM4 16V4h12',
  tras: 'M4 4h12v12H4zM20 8v12H8',
  menos: 'M5 12h14',
  diagrama: 'M9 3h6v5H9zM3 16h6v5H3zM15 16h6v5h-6zM12 8v4M6 16v-4h12v4',
  centroX: 'M12 4v16M7 8h10v8H7z',
  centroY: 'M4 12h16M8 7h8v10H8z',
  cadeado: 'M6 11h12v9H6zM8 11V8a4 4 0 0 1 8 0v3',
  desfaz: 'M4 9h10a5 5 0 0 1 0 10h-4M8 5L4 9l4 4',
  refaz: 'M20 9H10a5 5 0 0 0 0 10h4M16 5l4 4-4 4',
  circulo: 'M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16',
  texto: 'M5 7V5h14v2M12 5v14M9 19h6',
  forma: 'M4 4h10v10H4zM15 9.3a5.5 5.5 0 1 1-5.6 5.7',
  imagem: 'M4 5h16v14H4zM4 16l5-5 4 4 3-2 4 4M15.5 9.5h.01',
  video: 'M3 6h12v12H3zM15 10l6-3v10l-6-3',
  som: 'M9 18V6l10-2v12M9 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0M19 16a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0',
  corta: 'M12 3v18M4 7h4v10H4M20 7h-4v10h4',
  mira: 'M12 3v5M12 16v5M3 12h5M16 12h5',
  lateral: 'M4 5h16v14H4zM9.500 5v14',
  lista: 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01',
  numeros: 'M10 6h10M10 12h10M10 18h10M4 5l1.5-1v5M4 15.5c1-1 2.500 0 1.500 1.500L4 19h2.500',
  tarefa: 'M4 5h5v5H4zM12 7.500h8M4 14h5v5H4zM12 16.500h8',
  tabela: 'M4 5h16v14H4zM4 10h16M10 5v14',
  citar: 'M5 6v12M9 8h11M9 12h11M9 16h7',
  linha: 'M4 12h16',
  elo: 'M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1',
  codigo: 'M8 7l-5 5 5 5M16 7l5 5-5 5',
  alfinete: 'M9 4h6l-1 6 3 3v2H7v-2l3-3zM12 15v5',
  caixa: 'M4 5h16v4H4zM6 9v10h12V9M10 13h4',
  marcador: 'M4 20.500h16M9 15l-2.500 2.500h4L12 16M9 15l7-10.500L20.500 8 13 17z',
  assina: 'M3 16c3-1 6-6 6.500-10 .3-2-1.800-2-2.200 0C6.500 10 8 16 10 16s2.500-4 4-4 .5 4 2 4 2-1.500 5-1.500M3 20.500h18',
  seta: 'M5 19 19 5M9.500 5H19v9.500',
  tarja: 'M3 9h18v6H3zM7 9l-4 4M12 9l-6 6M17 9l-6 6M21 10l-5 5',
  desce: 'M12 5v14M6 13l6 6 6-6',
  entrelinha: 'M11 6h10M11 12h10M11 18h10M5 5v14M2.500 7.500 5 5l2.500 2.500M2.500 16.500 5 19l2.500-2.500',
  monitor: 'M4 5h16v11H4zM9 20h6M12 16v4',
  relogio: 'M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16M12 8v4l3 2',
  soma: 'M18 5H6l6 7-6 7h12',
  mover: 'M5 3l14 8-6 1.5L10 19z',
  area: 'M5 8V5h3M10.5 5h3M16 5h3v3M19 10.5v3M19 16v3h-3M13.5 19h-3M8 19H5v-3M5 13.5v-3',
  laco: 'M7.8 16.4c1.2.4 2.7.6 4.2.6 5 0 9-2.5 9-6s-4-6-9-6-9 2.5-9 6c0 2 1 3.7 2.7 4.7M9 17a2 2 0 1 1-4 0 2 2 0 0 1 4 0M7 19c0 1-.7 1.7-2 2',
  varinha: 'M4 20L14 10M16 3v4M14 5h4M20 10v3M18.5 11.5h3M9 4v2M8 5h2',
  borracha: 'M9 19l-5-5 9-9 7 7-7 7zM8.5 9.5l7 7M9 19h11',
  carimbo: 'M9 4h6l-1 7h4v4H6v-4h4zM5 19h14',
  contaGotas: 'M14 6l4 4M12 8l4 4-8 8H4v-4zM15 5l2-2 4 4-2 2',
  curativo: 'M8 4l12 12-4 4L4 8zM9 12h.01M12 12h.01M12 9h.01M15 12h.01M12 15h.01',
  enquadra: 'M6 2v16h16M2 6h16v16',
} as const;
export type NomeIcone = keyof typeof TRACOS;
export function Icone(p: { n: NomeIcone; t?: number }) {
  return (
    <svg
      class="icone"
      width={p.t ?? 16}
      height={p.t ?? 16}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width={p.n === 'mais3' ? 3 : 1.7}
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path d={TRACOS[p.n]} />
    </svg>
  );
}
/** Botao so de desenho. O nome aparece ao pousar e para quem usa leitor de tela. */
/** Fileira que rola de lado: a roda do mouse anda nela, e o que esta aberto fica a vista. */
export const rodaDeLado = (e: WheelEvent & { currentTarget: HTMLElement }) => {
  if (!e.deltaX) e.currentTarget.scrollLeft += e.deltaY;
};
export const mostraSe = (ligado: () => boolean) => (e: HTMLElement) =>
  createEffect(() => {
    if (ligado()) queueMicrotask(() => e.scrollIntoView({ block: 'nearest', inline: 'nearest' }));
  });
export function BotaoIcone(p: { n: NomeIcone; nome: string } & JSX.ButtonHTMLAttributes<HTMLButtonElement>) {
  const [, r] = splitProps(p, ['n', 'nome', 'class']);
  return (
    <button type="button" {...r} class={`icone-btn${p.class ? ' ' + p.class : ''}`} aria-label={p.nome} title={p.nome}>
      <Icone n={p.n} />
    </button>
  );
}
/** Menu que abre num botao. Fecha ao escolher, ao clicar fora e no Esc. */
export type ItemMenu =
  | {
      nome: string;
      faz: () => void;
      quente?: boolean;
      desligado?: boolean;
      icone?: NomeIcone;
      certo?: boolean;
      titulo?: boolean;
      atalho?: string;
    }
  | false
  | undefined
  | null
  | '';
/** Encosta uma caixa solta num ponto da tela, do lado em que ela cabe. */
export const encosta = (e: HTMLElement, r: { left: number; right: number; top: number; bottom: number }, direita = false) => {
  const k = e.getBoundingClientRect(),
    x = direita ? r.right - k.width : r.left,
    embaixo = r.bottom + 4 + k.height <= innerHeight - 8;
  e.style.left = `${Math.max(8, Math.min(x, innerWidth - k.width - 8))}px`;
  e.style.top = `${embaixo ? r.bottom + 4 : Math.max(8, r.top - 4 - k.height)}px`;
};
/** A lista de um menu, solta por cima de tudo. `em`: o ponto ou o botao de onde ela sai. */
export function Itens(p: {
  em: () => { left: number; right: number; top: number; bottom: number };
  itens: ItemMenu[];
  fecha: (volta?: boolean) => void;
  direita?: boolean;
}) {
  let caixa!: HTMLDivElement;
  onMount(() => {
    caixa.showPopover();
    encosta(caixa, p.em(), p.direita);
    caixa.querySelector<HTMLElement>('button:not(:disabled)')?.focus({ preventScroll: true });
    const fora = (e: Event) => {
      if (!caixa.contains(e.target as Node)) p.fecha();
    };
    // Espera o clique que abriu terminar, para ele nao fechar a propria lista.
    const t = setTimeout(() => document.addEventListener('pointerdown', fora, true));
    window.addEventListener('blur', fora);
    onCleanup(() => {
      clearTimeout(t);
      document.removeEventListener('pointerdown', fora, true);
      window.removeEventListener('blur', fora);
    });
  });
  const anda = (e: KeyboardEvent) => {
    if (e.key === 'Escape' || e.key === 'Tab') {
      e.preventDefault();
      e.stopPropagation();
      p.fecha(true);
    }
    const d = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const v = [...caixa.querySelectorAll<HTMLElement>('button:not(:disabled)')];
    v[(v.indexOf(document.activeElement as HTMLElement) + d + v.length) % v.length]?.focus();
  };
  return (
    <div class="menu-flut" popover="manual" role="menu" ref={caixa} onKeyDown={anda}>
      <For each={p.itens.filter(Boolean) as Exclude<ItemMenu, false | undefined | null | ''>[]}>
        {(i) => (
          <Show when={!i.titulo} fallback={i.nome ? <p class="fraco sub">{i.nome}</p> : <hr />}>
            <button
              type="button"
              role={i.certo === undefined ? 'menuitem' : 'menuitemradio'}
              aria-checked={i.certo}
              classList={{ quente: i.quente }}
              disabled={i.desligado}
              onClick={() => {
                p.fecha();
                i.faz();
              }}
            >
              <Show when={i.icone}>
                <Icone n={i.icone!} />
              </Show>
              <span class="cheio">{i.nome}</span>
              <Show when={i.atalho}>
                <kbd class="atalho-menu">{i.atalho}</kbd>
              </Show>
              <Show when={i.certo}>
                <Icone n="certo" />
              </Show>
            </button>
          </Show>
        )}
      </For>
    </div>
  );
}
/** As acoes de cada linha, para o botao direito abrir as mesmas do `⋯`. Some junto com a linha. */
export const menusDaLinha = new WeakMap<Element, () => ItemMenu[]>();
export function Menu(p: { nome: string; itens: ItemMenu[]; n?: NomeIcone; children?: JSX.Element; classe?: string; desligado?: boolean }) {
  const [aberto, abre] = createSignal(false);
  let botao!: HTMLButtonElement;
  onMount(() => {
    const linha = botao.closest('[data-menu]');
    if (linha) menusDaLinha.set(linha, () => p.itens);
  });
  return (
    <>
      <button
        ref={botao}
        type="button"
        class={p.classe ?? 'icone-btn'}
        aria-label={p.nome}
        title={p.children ? undefined : p.nome}
        aria-haspopup="menu"
        aria-expanded={aberto()}
        disabled={p.desligado}
        onClick={() => abre(!aberto())}
      >
        {p.children ?? <Icone n={p.n ?? 'mais3'} />}
      </button>
      <Show when={aberto()}>
        <Itens
          em={() => botao.getBoundingClientRect()}
          itens={p.itens}
          direita={botao.getBoundingClientRect().left > innerWidth / 2}
          fecha={(volta) => {
            abre(false);
            if (volta) botao.focus();
          }}
        />
      </Show>
    </>
  );
}
/** Pergunta curta no meio da tela, com campo ou so confirmacao. Devolve o texto, ou null. */
type Dialogo = {
  titulo: string;
  texto?: string;
  valor?: string;
  campo?: string;
  /** Campo de varias linhas. */
  longo?: boolean;
  sim: string;
  perigo?: boolean;
  fim: (v: string | null) => void;
};
const [dialogo, poeDialogo] = createSignal<Dialogo | null>(null);
export const pergunta = (d: Omit<Dialogo, 'fim'>) =>
  new Promise<string | null>((fim) =>
    poeDialogo({
      ...d,
      fim: (v) => {
        poeDialogo(null);
        fim(v);
      },
    }),
  );
export function Dialogos() {
  return (
    <Show when={dialogo()} keyed>
      {(d) => {
        let caixa!: HTMLDialogElement, campo: HTMLInputElement | HTMLTextAreaElement | undefined;
        onMount(() => {
          caixa.showModal();
          campo?.select();
        });
        return (
          <dialog
            class="dialogo"
            ref={caixa}
            onCancel={(e) => {
              e.preventDefault();
              d.fim(null);
            }}
          >
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (d.campo && !campo!.value.trim()) return;
                d.fim(campo?.value.trim() ?? '');
              }}
            >
              <h2>{d.titulo}</h2>
              <Show when={d.texto}>
                <p>{d.texto}</p>
              </Show>
              <Show when={d.campo}>
                <Show
                  when={d.longo}
                  fallback={<input ref={(x) => (campo = x)} value={d.valor ?? ''} aria-label={d.campo} spellcheck={false} />}
                >
                  <textarea ref={(x) => (campo = x)} rows={8} value={d.valor ?? ''} aria-label={d.campo} placeholder={d.campo} />
                </Show>
              </Show>
              <div class="acoes fim">
                <Botao onClick={() => d.fim(null)}>Cancelar</Botao>
                <button class="principal">{d.sim}</button>
              </div>
            </form>
          </dialog>
        );
      }}
    </Show>
  );
}
export const quanto = (s: number) => {
  const d = (Date.now() / 1000 - s) / 60;
  if (d < 1) return 'agora';
  if (d < 60) return `há ${Math.round(d)} min`;
  if (d < 1440) return `há ${Math.round(d / 60)} h`;
  if (d < 2880) return 'ontem';
  if (d < 43200) return `há ${Math.round(d / 1440)} dias`;
  return new Date(s * 1000).toLocaleDateString('pt-BR');
};
/** Borda que se arrasta. Mexe numa variavel do CSS, sem redesenhar a tela. */
export function Divisa(p: {
  nome: string;
  guarda: string;
  padrao: number;
  min: number;
  max: number;
  deitada?: boolean;
  inverte?: boolean;
}) {
  let b!: HTMLDivElement;
  const poe = (v: number) => {
    const x = Math.min(p.max, Math.max(p.min, v));
    document.documentElement.style.setProperty(`--${p.guarda}`, `${x}px`);
    b?.setAttribute('aria-valuenow', String(Math.round(x)));
    return x;
  };
  let agora = p.padrao;
  onMount(() => {
    try {
      agora = +(localStorage.getItem(`concat.${p.guarda}`) ?? p.padrao) || p.padrao;
    } catch {
      /* sem memoria */
    }
    agora = poe(agora);
  });
  const solta = () => {
    try {
      localStorage.setItem(`concat.${p.guarda}`, String(agora));
    } catch {
      /* sem memoria */
    }
  };
  const pega = (e: PointerEvent) => {
    b.setPointerCapture(e.pointerId);
    const de = p.deitada ? e.clientY : e.clientX,
      antes = agora;
    const anda = (m: PointerEvent) => {
      agora = poe(antes + ((p.deitada ? m.clientY : m.clientX) - de) * (p.inverte ? -1 : 1));
    };
    b.addEventListener('pointermove', anda);
    b.addEventListener(
      'pointerup',
      () => {
        b.removeEventListener('pointermove', anda);
        solta();
      },
      { once: true },
    );
  };
  return (
    <div
      ref={b}
      class="divisa"
      classList={{ deitada: p.deitada }}
      role="separator"
      tabindex="0"
      aria-label={p.nome}
      aria-orientation={p.deitada ? 'horizontal' : 'vertical'}
      aria-valuemin={p.min}
      aria-valuemax={p.max}
      onPointerDown={pega}
      onKeyDown={(e) => {
        const d = { ArrowLeft: -16, ArrowUp: -16, ArrowRight: 16, ArrowDown: 16 }[e.key];
        if (d) {
          e.preventDefault();
          agora = poe(agora + d * (p.inverte ? -1 : 1));
          solta();
        }
      }}
    />
  );
}

export function Botao(p: { principal?: boolean; compacto?: boolean } & JSX.ButtonHTMLAttributes<HTMLButtonElement>) {
  const [, r] = splitProps(p, ['principal', 'compacto', 'class']);
  return (
    <button
      type="button"
      {...r}
      class={`${p.principal ? 'principal' : 'comum'}${p.compacto ? ' compacto' : ''}${p.class ? ' ' + p.class : ''}`}
    />
  );
}

/** Interruptor deslizante no padrao do prototipo. */
export function Interruptor(p: { ligado: boolean; muda: (v: boolean) => void; texto: string; nome?: string }) {
  return (
    <button type="button" class="linha-inter" role="switch" aria-label={p.nome} aria-checked={p.ligado} onClick={() => p.muda(!p.ligado)}>
      <span>{p.texto}</span>
      <span class="sw" classList={{ ativo: p.ligado }} aria-hidden="true">
        <span />
      </span>
    </button>
  );
}

/** Poucas opcoes ficam lado a lado, todas a vista; da quinta em diante, viram uma lista. */
export function Escolha<T extends string>(p: {
  nome: string;
  opcoes: readonly (readonly [T, string])[];
  valor: T;
  muda: (v: T) => void;
  lista?: boolean;
}) {
  return (
    <Show
      when={p.lista || p.opcoes.length > 4}
      fallback={
        <span class="escolha" role="group" aria-label={p.nome}>
          <For each={p.opcoes}>
            {([v, n]) => (
              <button type="button" aria-pressed={p.valor === v} onClick={() => p.muda(v)}>
                {n}
              </button>
            )}
          </For>
        </span>
      }
    >
      <label class="campo-n">
        <span>{p.nome}</span>
        <select onChange={(e) => p.muda(e.currentTarget.value as T)}>
          <For each={p.opcoes}>
            {([v, n]) => (
              <option value={v} selected={p.valor === v}>
                {n}
              </option>
            )}
          </For>
        </select>
      </label>
    </Show>
  );
}
export const palavras = (n: number) => `${n.toLocaleString('pt-BR')} ${n === 1 ? 'palavra' : 'palavras'}`;
/** Uma janela por cima, com nome e botao de fechar. */
export function Janela(p: { nome: string; classe?: string; fecha: () => void; children: JSX.Element }) {
  let caixa!: HTMLDialogElement;
  onMount(() => caixa.showModal());
  return (
    <dialog class={`dialogo ${p.classe ?? ''}`} ref={caixa} aria-label={p.nome} onClose={p.fecha}>
      <header>
        <h2>{p.nome}</h2>
        <BotaoIcone n="fecha" nome="Fechar" onClick={p.fecha} />
      </header>
      {p.children}
    </dialog>
  );
}

/** Simbolo discreto de cada provedor de agente, sempre herdando a cor do tema. */
export function IconeAgente(p: { agente: Agente; tamanho?: number }) {
  const t = () => p.tamanho ?? 16;
  return (
    <span class="icone-agente" classList={{ destaque: p.agente === 'claude' || p.agente === 'antigravity' }} aria-hidden="true">
      <Switch>
        <Match when={p.agente === 'claude'}>
          <svg width={t()} height={t()} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
            <path d="M12 3v18M3 12h18M5.6 5.6l12.8 12.8M18.4 5.6L5.6 18.4" />
          </svg>
        </Match>
        <Match when={p.agente === 'codex'}>
          <svg
            width={t()}
            height={t()}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <circle cx="12" cy="12" r="8" />
            <path d="M9.5 9.5L7 12l2.5 2.5M14.5 9.5L17 12l-2.5 2.5" />
          </svg>
        </Match>
        <Match when={p.agente === 'gemini'}>
          <svg width={t()} height={t()} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round">
            <path d="M12 2.5C13.2 8.2 15.8 10.8 21.5 12c-5.7 1.2-8.3 3.8-9.5 9.5-1.2-5.7-3.8-8.3-9.5-9.5 5.7-1.2 8.3-3.8 9.5-9.5Z" />
          </svg>
        </Match>
        <Match when={p.agente === 'antigravity'}>
          <svg
            width={t()}
            height={t()}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <path d="M5 19L12 4l7 15M8.5 13.5c2-1.4 5-1.4 7 0" />
          </svg>
        </Match>
        <Match when={p.agente === 'opencode'}>
          <svg
            width={t()}
            height={t()}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <rect x="4" y="5" width="16" height="14" rx="2" />
            <path d="M9 10l2.5 2L9 14M13 14h2.5" />
          </svg>
        </Match>
      </Switch>
    </span>
  );
}

/** O fundo animado. So anda na tela de projeto; atras de uma conversa ele para. */
export function Fundo(p: { anda: boolean }) {
  let alvo!: HTMLDivElement;
  const [ligado, liga] = createSignal(false);
  let f: ReturnType<typeof ligaFundo> | undefined;
  let nome = '';
  onMount(() => {
    const e = setTimeout(() => liga(true), 120);
    onCleanup(() => {
      clearTimeout(e);
      f?.tira();
    });
  });
  createEffect(() => {
    if (!ligado()) return;
    const t = tema();
    const anda = p.anda && !calmo;
    const c = coresFundo(t, 0.55);
    if (t.fundo !== nome) {
      f?.tira();
      nome = t.fundo;
      f = nome === 'Liso' ? undefined : ligaFundo(alvo, nome, c, anda);
    } else {
      f?.muda(c);
      f?.move(anda);
    }
  });
  return <div class="fundo" ref={alvo} aria-hidden="true" />;
}

/** Um pedaco da tela que, se quebrar, quebra sozinho: diz o que houve e abre de novo sem levar o resto. */
export function Firme(p: { nome: string; children: JSX.Element }) {
  return (
    <ErrorBoundary
      fallback={(e, volta) => {
        console.error(e);
        return (
          <div class="quebrou" role="alert">
            <Gato gato={0} vida="dorme" lado={72} />
            <strong>{p.nome} parou de funcionar</strong>
            <code class="sub fraco">{e instanceof Error ? e.message : String(e)}</code>
            <Botao onClick={volta}>Abrir de novo</Botao>
          </div>
        );
      }}
    >
      {p.children}
    </ErrorBoundary>
  );
}
