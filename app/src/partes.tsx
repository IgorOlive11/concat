// Pecas que se repetem. Cada uma existe so aqui.
import { createEffect, createMemo, createSignal, For, onCleanup, onMount, Show, splitProps, type JSX } from 'solid-js';
import { GATOS, gato, coresFundo } from '../../tema/nucleo.js';
import { ligaFundo } from '../../tema/fundo.js';
import { tema, type Vida } from './loja';

export const calmo = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const ESTADO: Record<Vida, string> = { '': '', trabalha: 'Trabalhando', espera: 'Espera você', fala: 'Respondendo', dorme: 'Sem limite' };
export const estadoTexto = (v: Vida) => ESTADO[v];

export function Gato(p: { gato: number; vida?: Vida; lado: number }) {
  const src = createMemo(() => gato(GATOS[p.gato] ?? GATOS[0], tema().gatos === 'Cinza' ? tema().modo : '', calmo && p.vida !== 'dorme' ? '' : p.vida ?? ''));
  return <img class="gato" src={src()} alt="" width={p.lado} height={Math.round(p.lado * 78 / 76)} />;
}

export function Botao(p: { principal?: boolean } & JSX.ButtonHTMLAttributes<HTMLButtonElement>) { const [, r] = splitProps(p, ['principal']); return <button type="button" {...r} class={p.principal ? 'principal' : 'comum'} />; }

/** Duas a quatro opcoes curtas num controle so. */
export function Escolha<T extends string>(p: { nome: string; opcoes: readonly (readonly [T, string])[]; valor: T; muda: (v: T) => void }) {
  return <span class="escolha" role="group" aria-label={p.nome}><For each={p.opcoes}>{([v, n]) => <button type="button" aria-pressed={p.valor === v} onClick={() => p.muda(v)}>{n}</button>}</For></span>;
}

/** Texto do agente. Nunca vira HTML: so separa os blocos de codigo. */
export function Texto(p: { t: string }) {
  const blocos = createMemo(() => p.t.split(/```(?:[\w+-]*)\n?/));
  return <For each={blocos()}>{(b, i) => <Show when={b.trim()}>{i() % 2 ? <pre>{b.replace(/\n$/, '')}</pre> : <p>{b.trim()}</p>}</Show>}</For>;
}

/** O fundo animado. So anda na tela de projeto; atras de uma conversa ele para. */
export function Fundo(p: { anda: boolean }) {
  let alvo!: HTMLDivElement; const [ligado, liga] = createSignal(false); let f: ReturnType<typeof ligaFundo> | undefined, nome = '';
  onMount(() => { const e = setTimeout(() => liga(true), 120); onCleanup(() => { clearTimeout(e); f?.tira(); }); });
  createEffect(() => { if (!ligado()) return; const t = tema(), anda = p.anda && !calmo, c = coresFundo(t, .55); if (t.fundo !== nome) { f?.tira(); nome = t.fundo; f = nome === 'Liso' ? undefined : ligaFundo(alvo, nome, c, anda); } else { f?.muda(c); f?.move(anda); } });
  return <div class="fundo" ref={alvo} aria-hidden="true" />;
}
