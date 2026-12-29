// A lista de conversas do projeto: por dia, com as fixadas em cima, busca e renomear no lugar.
import { createMemo, createSignal, For, onMount } from 'solid-js';
import { Fio } from './Fio';
import { oficioDe, threads } from './loja';
import { Icone } from './partes';
import type { Thread } from './ponte';

const meiaNoite = (d = 0) => {
  const h = new Date();
  h.setHours(0, 0, 0, 0);
  return +h / 1000 - d * 86400;
};
const DIAS: [string, number][] = [
  ['Hoje', 0],
  ['Ontem', 1],
  ['Últimos 7 dias', 7],
  ['Últimos 30 dias', 30],
];
const grupoDe = (t: Thread) => DIAS.find(([, d]) => (t.mexida ?? 0) >= meiaNoite(d))?.[0] ?? 'Antes';

export function Conversas(p: { fecha: () => void }) {
  const [busca, poeBusca] = createSignal(''),
    [arquivadas, veArquivadas] = createSignal(false);

  let campo!: HTMLInputElement;
  onMount(() => campo.focus());
  const lista = createMemo(() => {
    const q = busca().trim().toLowerCase();
    return threads()
      .filter((t) => !!t.arquivada === arquivadas() && (!q || `${t.nome} ${oficioDe(t)?.nome}`.toLowerCase().includes(q)))
      .sort((a, b) => (b.mexida ?? 0) - (a.mexida ?? 0));
  });
  const grupos = createMemo((): [string, Thread[]][] => {
    const m = new Map<string, Thread[]>();
    for (const t of lista()) {
      const g = t.fixada && !arquivadas() ? 'Fixadas' : grupoDe(t);
      m.set(g, [...(m.get(g) ?? []), t]);
    }
    return [...m].sort(([a], [b]) => Number(b === 'Fixadas') - Number(a === 'Fixadas'));
  });
  return (
    <section
      class="conversas"
      aria-label="Conversas"
      onKeyDown={(e) => {
        if (e.key === 'Escape') p.fecha();
      }}
    >
      <div class="conversas-busca">
        <Icone n="busca" />
        <input
          ref={campo}
          value={busca()}
          onInput={(e) => poeBusca(e.currentTarget.value)}
          aria-label="Buscar conversa"
          placeholder="Buscar"
        />
      </div>
      <div class="conversas-lista">
        <For each={grupos()} fallback={<p class="fraco sub nada">{busca() ? 'Nada encontrado' : 'Nenhuma conversa'}</p>}>
          {([g, v]) => (
            <>
              <h2 class="grupo-c">{g}</h2>
              <For each={v}>{(t) => <Fio t={t} abriu={p.fecha} />}</For>
            </>
          )}
        </For>
      </div>
      <footer>
        <button type="button" class="elo sub" aria-pressed={arquivadas()} onClick={() => veArquivadas(!arquivadas())}>
          {arquivadas() ? 'Voltar às conversas' : 'Arquivadas'}
        </button>
      </footer>
    </section>
  );
}
