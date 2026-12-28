// Pecas que se repetem. Cada uma existe so aqui.
import { createEffect, createMemo, createSignal, For, Match, onCleanup, onMount, Show, splitProps, Switch, type JSX } from 'solid-js';
import { GATOS, gato, coresFundo } from '../../tema/nucleo.js';
import { ligaFundo } from '../../tema/fundo.js';
import { tema, type Vida } from './loja';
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

export function Gato(p: { gato: number; vida?: Vida; lado: number }) {
  const src = createMemo(() =>
    gato(GATOS[p.gato] ?? GATOS[0], tema().gatos === 'Cinza' ? tema().modo : '', calmo && p.vida !== 'dorme' ? '' : p.vida ?? ''),
  );
  return <img class="gato" src={src()} alt="" width={p.lado} height={Math.round((p.lado * 78) / 76)} />;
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
export function Interruptor(p: { ligado: boolean; muda: (v: boolean) => void; texto: string }) {
  return (
    <button type="button" class="linha-inter" role="switch" aria-checked={p.ligado} onClick={() => p.muda(!p.ligado)}>
      <span>{p.texto}</span>
      <span class="sw" classList={{ ativo: p.ligado }} aria-hidden="true">
        <span />
      </span>
    </button>
  );
}

/** Duas a quatro opcoes curtas num controle so. */
export function Escolha<T extends string>(p: { nome: string; opcoes: readonly (readonly [T, string])[]; valor: T; muda: (v: T) => void }) {
  return (
    <span class="escolha" role="group" aria-label={p.nome}>
      <For each={p.opcoes}>
        {([v, n]) => (
          <button type="button" aria-pressed={p.valor === v} onClick={() => p.muda(v)}>
            {n}
          </button>
        )}
      </For>
    </span>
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
          <svg width={t()} height={t()} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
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
          <svg width={t()} height={t()} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M5 19L12 4l7 15M8.5 13.5c2-1.4 5-1.4 7 0" />
          </svg>
        </Match>
        <Match when={p.agente === 'opencode'}>
          <svg width={t()} height={t()} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <rect x="4" y="5" width="16" height="14" rx="2" />
            <path d="M9 10l2.5 2L9 14M13 14h2.5" />
          </svg>
        </Match>
      </Switch>
    </span>
  );
}

/** Texto do agente. Nunca vira HTML: so separa os blocos de codigo. */
export function Texto(p: { t: string }) {
  const blocos = createMemo(() => p.t.split(/```(?:[\w+-]*)\n?/));
  return (
    <For each={blocos()}>
      {(b, i) => <Show when={b.trim()}>{i() % 2 ? <pre>{b.replace(/\n$/, '')}</pre> : <p>{b.trim()}</p>}</Show>}
    </For>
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
    onCleanup(() => { clearTimeout(e); f?.tira(); });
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
