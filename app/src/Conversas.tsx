// A lista de conversas do projeto: por dia, com as fixadas em cima, busca e renomear no lugar.
import { createMemo, createSignal, For, onMount, Show } from 'solid-js';
import { abreThread, loja, noGeral, novaConversa, oficioDe, oficios, recarrega, tenta, threads, vivo } from './loja';
import { nucleo, type Oficio, type Thread } from './ponte';
import { BotaoIcone, estadoTexto, Gato, Icone, Itens, Menu, pergunta, type ItemMenu } from './partes';
import { Novo } from './Projeto';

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
    [arquivadas, veArquivadas] = createSignal(false),
    [renomeando, renomeia] = createSignal(''),
    [novo, abreNovo] = createSignal(false),
    [menu, abreMenu] = createSignal<{ t: Thread; x: number; y: number } | null>(null);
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
  const muda = (t: Thread, m: Parameters<typeof nucleo.mudarThread>[1]) => tenta(nucleo.mudarThread(t.id, m)).then(recarrega);
  const grava = (t: Thread, n: string) => {
    renomeia('');
    if (n.trim() && n.trim() !== t.nome) void muda(t, { nome: n.trim() });
  };
  const apaga = async (t: Thread) => {
    if ((await pergunta({ titulo: `Apagar “${t.nome}”?`, texto: 'A conversa some do Concat. Os arquivos ficam.', sim: 'Apagar' })) === null)
      return;
    if (loja.thread === t.id) await abreThread('');
    await tenta(nucleo.tirarThread(t.id));
    await recarrega();
  };
  const itens = (t: Thread): ItemMenu[] => [
    { nome: 'Renomear', icone: 'lapis', faz: () => renomeia(t.id) },
    !t.arquivada && { nome: t.fixada ? 'Desafixar' : 'Fixar', icone: 'alfinete', faz: () => void muda(t, { fixada: !t.fixada }) },
    { nome: t.arquivada ? 'Desarquivar' : 'Arquivar', icone: 'caixa', faz: () => void muda(t, { arquivada: !t.arquivada }) },
    { nome: 'Apagar', icone: 'lixo', quente: true, faz: () => void apaga(t) },
  ];
  const mudaAgente = async (o: Oficio, k: 'nome' | 'papel') => {
    const n = await pergunta({
      titulo: k === 'nome' ? 'Nome do agente' : 'O que ele faz',
      campo: k === 'nome' ? 'Nome' : 'O que ele faz',
      valor: o[k],
      sim: 'Salvar',
    });
    if (n !== null) await tenta(nucleo.mudarOficio({ ...o, [k]: n })).then(recarrega);
  };
  const tiraAgente = async (o: Oficio) => {
    if (
      (await pergunta({
        titulo: `Tirar ${o.nome} do projeto?`,
        texto: 'As conversas dele somem do Concat. Os arquivos ficam.',
        sim: 'Tirar',
      })) === null
    )
      return;
    await tenta(nucleo.tirarOficio(o.id)).then(recarrega);
  };
  return (
    <section
      class="conversas"
      aria-label="Conversas"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !renomeando()) p.fecha();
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
        <Show when={!busca() && !arquivadas() && !noGeral()}>
          <h2 class="grupo-c">
            Agentes
            <BotaoIcone n={novo() ? 'fecha' : 'mais'} nome={novo() ? 'Cancelar' : 'Novo agente'} onClick={() => abreNovo(!novo())} />
          </h2>
          <Show when={novo()}>
            <Novo fecha={() => abreNovo(false)} />
          </Show>
          <For each={oficios()}>
            {(o) => (
              <div class="fio-c">
                <button
                  type="button"
                  title={o.papel || o.nome}
                  onClick={() => {
                    void novaConversa(o.id);
                    p.fecha();
                  }}
                >
                  <Gato gato={o.gato} lado={24} />
                  <span class="cheio">{o.nome}</span>
                </button>
                <Menu
                  nome={`Ações de ${o.nome}`}
                  itens={[
                    { nome: 'Renomear', icone: 'lapis', faz: () => void mudaAgente(o, 'nome') },
                    { nome: 'Mudar o que ele faz', icone: 'texto', faz: () => void mudaAgente(o, 'papel') },
                    { nome: 'Tirar do projeto', icone: 'lixo', quente: true, faz: () => void tiraAgente(o) },
                  ]}
                />
              </div>
            )}
          </For>
        </Show>
        <For each={grupos()} fallback={<p class="fraco sub nada">{busca() ? 'Nada encontrado' : 'Nenhuma conversa'}</p>}>
          {([g, v]) => (
            <>
              <h2 class="grupo-c">{g}</h2>
              <For each={v}>
                {(t) => (
                  <div
                    class="fio-c"
                    classList={{ ligado: t.id === loja.thread }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      abreMenu({ t, x: e.clientX, y: e.clientY });
                    }}
                  >
                    <Show
                      when={renomeando() !== t.id}
                      fallback={
                        <input
                          value={t.nome}
                          aria-label="Nome da conversa"
                          maxLength={80}
                          ref={(e) => queueMicrotask(() => e.select())}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') grava(t, e.currentTarget.value);
                            if (e.key === 'Escape') {
                              e.stopPropagation();
                              renomeia('');
                            }
                          }}
                          onBlur={(e) => renomeando() === t.id && grava(t, e.currentTarget.value)}
                        />
                      }
                    >
                      <button
                        type="button"
                        title={t.nome}
                        onClick={() => {
                          void abreThread(t.id);
                          p.fecha();
                        }}
                      >
                        <Gato gato={oficioDe(t)?.gato ?? 0} vida={vivo(t.id).vida} lado={24} />
                        <span class="cheio">{t.nome}</span>
                        <Show
                          when={vivo(t.id).vida}
                          fallback={
                            <Show when={loja.novas.includes(t.id)}>
                              <i class="nova-resposta" role="img" aria-label="Resposta nova" />
                            </Show>
                          }
                        >
                          <span class="sub" classList={{ quente: vivo(t.id).vida === 'espera', fraco: vivo(t.id).vida !== 'espera' }}>
                            {estadoTexto(vivo(t.id).vida)}
                          </span>
                        </Show>
                      </button>
                      <Menu nome={`Ações de ${t.nome}`} itens={itens(t)} />
                    </Show>
                  </div>
                )}
              </For>
            </>
          )}
        </For>
      </div>
      <footer>
        <button type="button" class="elo sub" aria-pressed={arquivadas()} onClick={() => veArquivadas(!arquivadas())}>
          {arquivadas() ? 'Voltar às conversas' : 'Arquivadas'}
        </button>
      </footer>
      <Show when={menu()} keyed>
        {(m) => <Itens em={() => ({ left: m.x, right: m.x, top: m.y, bottom: m.y })} itens={itens(m.t)} fecha={() => abreMenu(null)} />}
      </Show>
    </section>
  );
}
