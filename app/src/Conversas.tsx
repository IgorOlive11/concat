// A lista de conversas do projeto: por dia, com as fixadas em cima, busca e renomear no lugar.
import { createMemo, createResource, createSignal, For, onMount, Show } from 'solid-js';
import { Fio } from './Fio';
import { loja, oficioDe, threads } from './loja';
import { Icone } from './partes';
import { nucleo, type Thread } from './ponte';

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
  // Procurar no que foi dito espera a pessoa parar de escrever.
  const [ditas] = createResource(
    () => busca().trim().length > 2 && ([loja.projeto, busca().trim()] as const),
    async ([p, q]) => {
      await new Promise((r) => setTimeout(r, 250));
      return q === busca().trim() ? nucleo.buscarConversas(p, q).catch(() => []) : [];
    },
  );
  const achadas = () =>
    (busca().trim().length > 2 ? (ditas.latest ?? []) : [])
      .map((x) => ({ ...x, t: threads().find((t) => t.id === x.thread) }))
      .filter((x) => x.t && !lista().includes(x.t));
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
        <For
          each={grupos()}
          fallback={
            <Show when={!achadas().length && !ditas.loading}>
              <p class="fraco sub nada">{busca() ? 'Nada encontrado' : 'Nenhuma conversa'}</p>
            </Show>
          }
        >
          {([g, v]) => (
            <>
              <h2 class="grupo-c">{g}</h2>
              <For each={v}>{(t) => <Fio t={t} abriu={p.fecha} />}</For>
            </>
          )}
        </For>
        <Show when={achadas().length}>
          <h2 class="grupo-c">No que foi dito</h2>
          <For each={achadas()}>{(x) => <Fio t={x.t!} trecho={x.trecho} abriu={p.fecha} />}</For>
        </Show>
      </div>
      <footer>
        <button type="button" class="elo sub" aria-pressed={arquivadas()} onClick={() => veArquivadas(!arquivadas())}>
          {arquivadas() ? 'Voltar às conversas' : 'Arquivadas'}
        </button>
      </footer>
    </section>
  );
}
