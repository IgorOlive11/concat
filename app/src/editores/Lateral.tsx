// As pecas dos paineis de ajuste: numero, cor e grupo.
import { createMemo, For, Show, type JSX } from 'solid-js';
import { cores } from './midia';

export function Numero(p: { nome: string; valor: number; muda: (n: number) => void; min?: number; max?: number; passo?: number }) {
  const vale = (t: string) => {
    const n = +t.replace(',', '.');
    if (t.trim() && Number.isFinite(n)) p.muda(Math.min(p.max ?? 1e5, Math.max(p.min ?? -1e5, n)));
  };
  return (
    <label class="campo-n">
      <span>{p.nome}</span>
      <input
        type="number"
        value={+p.valor.toFixed(2)}
        min={p.min}
        max={p.max}
        step={p.passo ?? 1}
        onChange={(e) => vale(e.currentTarget.value)}
      />
    </label>
  );
}
/** Cor livre, com as do tema a um clique. */
export function Cor(p: { nome: string; valor?: string; muda: (c: string | undefined) => void; vazia?: boolean; prontas?: string[] }) {
  const prontas = createMemo(() => {
    if (p.prontas) return [...new Set(p.prontas)];
    const c = cores();
    return [...new Set([c.fundo, c.painel, c.texto, c.realce, c.segundo, c.destaque])];
  });
  return (
    <div class="cor-ed" role="group" aria-label={p.nome}>
      <span>{p.nome}</span>
      <span class="amostras">
        <For each={prontas()}>
          {(c) => (
            <button
              type="button"
              class="amostra"
              aria-label={c}
              aria-pressed={p.valor === c}
              style={{ background: c }}
              onClick={() => p.muda(c)}
            />
          )}
        </For>
        <Show when={p.vazia}>
          <button
            type="button"
            class="amostra nenhuma"
            aria-label="Sem cor"
            title="Sem cor"
            aria-pressed={!p.valor}
            onClick={() => p.muda(undefined)}
          />
        </Show>
        <input
          type="color"
          aria-label={`${p.nome}, outra cor`}
          value={(p.valor ?? cores().texto).slice(0, 7)}
          onInput={(e) => p.muda(e.currentTarget.value)}
        />
      </span>
    </div>
  );
}
export function Grupo(p: { nome: string; children: JSX.Element }) {
  return (
    <section class="grupo-ed">
      <h2>{p.nome}</h2>
      {p.children}
    </section>
  );
}
