// A apresentacao em tela cheia. O motor da cada quadro da troca e das animacoes; parado, nada roda.
import { createResource, createSignal, onCleanup, onMount, Show } from 'solid-js';
import { falha } from '../../loja';
import { poeNaTela, type Oficina } from '../oficina';
import type { Estado } from './nomes';

type Roteiro = { passos: { dura: number; sozinho: boolean }[]; troca: number | null; segue: number | null };
export function Mostra(p: { o: Oficina<Estado>; de: number; fecha: (n: number) => void }) {
  let caixa!: HTMLDivElement, tela!: HTMLCanvasElement;
  const e = () => p.o.e()!;
  const [n, poeN] = createSignal(p.de),
    [preto, poePreto] = createSignal(false),
    [fim, poeFim] = createSignal(false),
    [painel, poePainel] = createSignal(false),
    [rato, poeRato] = createSignal(true),
    [passou, poePassou] = createSignal(0);
  const comeco = performance.now();
  let passo = 0,
    vez = 0,
    segue = 0,
    some = 0,
    roteiro: Roteiro = { passos: [], troca: null, segue: null };
  const largura = () => {
    const k = Math.min(innerWidth / e().w, innerHeight / e().h);
    return Math.round(Math.min(e().w * k * devicePixelRatio, 1920));
  };
  /** Pede quadros ate `dura` segundos e mostra cada um na hora certa. Cancelado, larga no meio. */
  const roda = async (dura: number, faz: (t: number) => Record<string, unknown>) => {
    const eu = ++vez,
      t0 = performance.now();
    for (;;) {
      const t = Math.min(dura, (performance.now() - t0) / 1000);
      const d = await p.o.pinta({ ...faz(t), largura: largura() });
      if (eu !== vez) return false;
      poeNaTela(tela, d);
      if (t >= dura) return true;
      await new Promise(requestAnimationFrame);
    }
  };
  const toca = async (i: number) => {
    passo = i;
    const eu = n();
    if (!(await roda(roteiro.passos[i]?.dura ?? 0, (t) => ({ como: 'mostra', n: eu, passo: i, t })))) return;
    if (roteiro.passos[i + 1]?.sozinho) return toca(i + 1);
    if (i >= roteiro.passos.length - 1 && roteiro.segue !== null) segue = window.setTimeout(() => void frente(), roteiro.segue * 1000);
  };
  const entra = async (i: number, troca: boolean, noFim = false) => {
    clearTimeout(segue);
    poeN(i);
    poeFim(false);
    try {
      roteiro = await p.o.pergunta<Roteiro>('roteiro', { n: i });
      if (troca && roteiro.troca && !(await roda(roteiro.troca, (t) => ({ como: 'troca', n: i, t: t / roteiro.troca! })))) return;
      await toca(noFim ? roteiro.passos.length - 1 : 0);
    } catch (x) {
      falha(x);
    }
  };
  const vizinho = (d: 1 | -1) => {
    let i = n() + d;
    while (e().slides[i]?.escondido) i += d;
    return i;
  };
  const frente = async () => {
    clearTimeout(segue);
    if (fim()) return p.fecha(n());
    if (passo < roteiro.passos.length - 1) return toca(passo + 1);
    const i = vizinho(1);
    if (i < e().slides.length) return entra(i, true);
    vez++;
    poeFim(true);
  };
  const volta = () => {
    if (fim()) return void entra(n(), false, true);
    if (passo > 0) return void toca(passo - 1);
    const i = vizinho(-1);
    if (i >= 0) void entra(i, false, true);
  };
  const tecla = (ev: KeyboardEvent) => {
    const k = ev.key;
    if (['ArrowRight', 'ArrowDown', ' ', 'PageDown', 'Enter', 'n'].includes(k)) void frente();
    else if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace', 'p'].includes(k)) volta();
    else if (k === 'Home') void entra(0, false);
    else if (k === 'End') void entra(e().slides.length - 1, false);
    else if (k === 'b' || k === '.') poePreto((v) => !v);
    else if (k === 'a') poePainel((v) => !v);
    else if (k === 'Escape') p.fecha(n());
    else return;
    ev.preventDefault();
    ev.stopPropagation();
  };
  const mexeu = () => {
    poeRato(true);
    clearTimeout(some);
    some = window.setTimeout(() => poeRato(false), 2000);
  };
  const saiu = () => {
    if (!document.fullscreenElement) p.fecha(n());
  };
  const marca = window.setInterval(() => painel() && poePassou(Math.floor((performance.now() - comeco) / 1000)), 1000);
  onMount(() => {
    addEventListener('keydown', tecla, true);
    void caixa
      .requestFullscreen()
      .then(() => document.addEventListener('fullscreenchange', saiu))
      .catch(() => {})
      .finally(() => void entra(p.de, true));
    mexeu();
  });
  onCleanup(() => {
    vez++;
    clearTimeout(segue);
    clearTimeout(some);
    clearInterval(marca);
    removeEventListener('keydown', tecla, true);
    document.removeEventListener('fullscreenchange', saiu);
    if (document.fullscreenElement) void document.exitFullscreen();
  });
  const [nota] = createResource(
    () => (painel() ? { n: n() } : null),
    async (x) => (await p.o.pergunta<{ notes?: string }>('slide.inspect', { index: x.n })).notes ?? '',
  );
  return (
    <div
      class="sl-mostra"
      classList={{ calmo: !rato() }}
      ref={caixa}
      role="region"
      aria-label={`Apresentando. Slide ${n() + 1} de ${e().slides.length}`}
      onPointerMove={mexeu}
      onClick={() => void frente()}
      onContextMenu={(ev) => (ev.preventDefault(), volta())}
    >
      <canvas ref={tela} classList={{ apagada: preto() || fim() }} />
      <Show when={fim()}>
        <p class="sl-fim">Fim da apresentação</p>
      </Show>
      <Show when={painel()}>
        <aside class="sl-anota" onClick={(ev) => ev.stopPropagation()}>
          <span class="num">
            {n() + 1} de {e().slides.length}
          </span>
          <span class="num">
            {Math.floor(passou() / 60)}:{String(passou() % 60).padStart(2, '0')}
          </span>
          <p>{nota() || 'Sem anotações'}</p>
        </aside>
      </Show>
    </div>
  );
}
