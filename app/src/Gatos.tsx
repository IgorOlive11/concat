import { createSignal, For, Show } from 'solid-js';
import { CORES, gato, GATOS, PECAS as P } from '../../tema/nucleo.js';
import { gosto, loja, muda, mudaGosto, oficios, recarrega, tenta, tema } from './loja';
import { nucleo } from './ponte';
import { Botao, Gato, Menu, pergunta, todosGatos } from './partes';
type G = (typeof GATOS)[number];
const PECAS = P as unknown as Record<string, [keyof G, string[] | null] | null>;
const [aba, vaiAba] = createSignal('Prontos'),
  [r, poe] = createSignal<G>({ ...GATOS[1] }),
  [de, poeDe] = createSignal<number | null>(1),
  [vida, viva] = createSignal('parado');
export default function Gatos() {
  const peca = () => PECAS[aba()],
    cinza = () => (tema().gatos === 'Cinza' ? tema().modo : ''),
    meus = () => (gosto().gatos ?? []) as unknown as G[];
  const troca = (k: keyof G, v: string) => {
    poe((x) => ({ ...x, [k]: v }));
    if (de() !== null && de()! < GATOS.length) poeDe(null);
  };
  const salva = async () => {
    const n = await pergunta({
      titulo: 'Nome do gato',
      campo: 'Nome',
      valor: de() !== null && de()! >= GATOS.length ? r().nome : '',
      sim: 'Salvar',
    });
    if (!n) return;
    const g = { ...r(), nome: n },
      i = de();
    if (i !== null && i >= GATOS.length)
      await mudaGosto({ gatos: meus().map((x, j) => (j === i - GATOS.length ? g : x)) as unknown as Record<string, unknown>[] });
    else {
      await mudaGosto({ gatos: [...meus(), g] as unknown as Record<string, unknown>[] });
      poeDe(GATOS.length + meus().length - 1);
    }
    poe(g);
  };
  const usa = async (id: string) => {
    let i = de();
    if (i === null) {
      await mudaGosto({ gatos: [...meus(), r()] as unknown as Record<string, unknown>[] });
      i = GATOS.length + meus().length - 1;
      poeDe(i);
    }
    const o = oficios().find((x) => x.id === id);
    if (o) {
      await tenta(nucleo.mudarOficio({ ...o, gato: i }));
      await recarrega();
    }
  };
  return (
    <section class="gatos-tela">
      <div class="gato-grande">
        <img src={gato(r(), cinza(), vida())} alt="" />
        <div class="acoes">
          <For
            each={[
              ['parado', 'Parado'],
              ['trabalha', 'Trabalhando'],
              ['fala', 'Falando'],
              ['dorme', 'Dormindo'],
            ]}
          >
            {([v, n]) => (
              <button type="button" class="elo sub" aria-pressed={vida() === v} onClick={() => viva(v)}>
                {n}
              </button>
            )}
          </For>
        </div>
      </div>
      <div class="gato-pecas">
        <div class="cabecalho-tela">
          <h1>CATegorias</h1>
          <div class="acoes">
            <Show when={oficios().length}>
              <Menu nome="Usar em um agente" classe="comum" itens={oficios().map((o) => ({ nome: o.nome, faz: () => void usa(o.id) }))}>
                Usar em um agente
              </Menu>
            </Show>
            <Botao principal onClick={() => void salva()}>
              Salvar gato
            </Botao>
          </div>
        </div>
        <div class="abas-soltas" role="tablist">
          <For each={Object.keys(PECAS)}>
            {(k) => (
              <button type="button" role="tab" aria-selected={aba() === k} onClick={() => vaiAba(k)}>
                {k}
              </button>
            )}
          </For>
        </div>
        <Show when={aba() === 'Prontos'}>
          <div class="quadros">
            <For each={todosGatos()}>
              {(g, i) => (
                <button
                  type="button"
                  class="quadro gato-q"
                  aria-pressed={de() === i()}
                  onClick={() => {
                    poe({ ...g });
                    poeDe(i());
                  }}
                >
                  <Gato gato={i()} lado={84} />
                  <span class="cheio">{g.nome}</span>
                </button>
              )}
            </For>
          </div>
        </Show>
        <Show when={aba() === 'Cor'}>
          <div class="cores">
            <For
              each={[...CORES, ...GATOS.map((g) => [g.nome, g.cor] as [string, string])].filter(
                ([, c], i, v) => v.findIndex((x) => x[1] === c) === i,
              )}
            >
              {([n, c]) => (
                <button type="button" aria-label={n} title={n} aria-pressed={r().cor === c} onClick={() => troca('cor', c)}>
                  <span style={{ background: c }} />
                </button>
              )}
            </For>
          </div>
        </Show>
        <Show when={peca()?.[1]}>
          {(v) => (
            <div class="quadros">
              <For each={v()}>
                {(x) => (
                  <button type="button" class="quadro gato-q" aria-pressed={r()[peca()![0]] === x} onClick={() => troca(peca()![0], x)}>
                    <img src={gato({ ...r(), [peca()![0]]: x }, cinza(), '')} alt="" width="84" height="86" />
                    <span class="cheio">{x}</span>
                  </button>
                )}
              </For>
            </div>
          )}
        </Show>
      </div>
    </section>
  );
}
void loja;
void muda;
