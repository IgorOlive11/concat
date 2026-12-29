import { createEffect, createMemo, createResource, createSignal, For, on, Show } from 'solid-js';
import { abreArquivo, abreFerramenta } from './abas';
import { aqui, lugar, abreThread, conversaCom, diz, falha, mexida, mudaRascunho, pedeFoco } from './loja';
import { pj, type Prova } from './ponte';
import { BotaoIcone, Icone, Menu, pergunta } from './partes';
import { escolheGato } from './Falas';

type Rodada = { provas: Prova[]; saida: string; ms: number; codigo: number };
const [rodadas, poeRodada] = createSignal<Record<string, Rodada>>({}),
  [sozinho, liga] = createSignal(false),
  [rodando, poeRodando] = createSignal('');
const DE_TESTE = /\.(test|spec)\.[mc]?[jt]sx?$|(^|\/)test_[^/]+\.py$|_test\.(go|py)$|(^|\/)tests\/[^/]+\.rs$/;
/** O comando como a pessoa escreveria: o formato de saida e assunto do Concat. */
export const semRelato = (c: string) => c.replace(/ --(json|reporter=json|test-reporter=tap)/, '');
const PAPEL = 'Escreve e conserta testes, e testa telas no navegador';
export const testaNaTela = async (pedido: string) => {
  const t = await conversaCom('Testes', PAPEL, escolheGato('teste qualidade'), pedido.slice(0, 50));
  await abreThread(t.id);
  await diz(
    t.id,
    `Teste no navegador do Concat: ${pedido}\n\nAndar pela tela como uma pessoa, um passo de cada vez, com um balao curto em cada um. Confira o resultado de cada parte. No fim, diga em poucas linhas o que passou, o que quebrou e como repetir.`,
  );
  abreFerramenta('navegador');
};
export default function Provas() {
  const [jeitos] = createResource(
      () => aqui(),
      (p) =>
        pj(p, 'provas', {}).catch((e) => {
          falha(e);
          return [];
        }),
    ),
    [qual, vai] = createSignal(''),
    jeito = () => jeitos.latest?.find((j) => j.id === qual()) ?? jeitos.latest?.[0],
    ch = () => `${aqui()}:${jeito()?.id}`,
    r = () => rodadas()[ch()],
    [aberta, abre] = createSignal('');
  const roda = async (so: string | null = null) => {
    const j = jeito();
    if (!j || rodando()) return;
    const k = ch();
    poeRodando(k);
    try {
      const x = await pj(aqui(), 'rodarProvas', { id: j.id, so });
      poeRodada((v) => ({ ...v, [k]: x }));
      abre(x.provas.find((p) => !p.passou && !p.pulou)?.nome ?? '');
    } catch (e) {
      falha(e);
    }
    poeRodando('');
  };
  createEffect(
    on(
      mexida,
      (m) => {
        if (sozinho() && m.projeto === aqui() && m.caminhos.some((c) => /\.(m?[jt]sx?|rs|py|go)$/.test(c))) void roda();
      },
      { defer: true },
    ),
  );
  const passou = createMemo(() => r()?.provas.filter((p) => p.passou).length ?? 0),
    falhou = createMemo(() => r()?.provas.filter((p) => !p.passou && !p.pulou) ?? []),
    /** Onde o teste mora: caminho dentro do projeto e a linha. */
    casa = (p: Prova) => {
      const [c, l] = (p.arquivo ?? '')
          .replaceAll('\\', '/')
          .replace(/^file:\/\//, '')
          .split(/:(?=\d)/),
        raiz = lugar().pasta.replaceAll('\\', '/');
      return { c: c.startsWith(raiz) ? c.slice(raiz.length + 1) : c, l: +l || undefined };
    },
    peso = (p: Prova) => Number(p.passou || p.pulou),
    /** Um arquivo por vez, com o que quebrou em cima. */
    grupos = createMemo(() => {
      const m = new Map<string, Prova[]>();
      for (const p of r()?.provas ?? []) m.set(casa(p).c, [...(m.get(casa(p).c) ?? []), p]);
      return [...m].map(([c, v]) => [c, v.sort((a, b) => peso(a) - peso(b))] as const).sort((a, b) => peso(a[1][0]) - peso(b[1][0]));
    });
  /** O que existe para rodar, antes da primeira vez. */
  const [arquivos] = createResource(
    () => aqui(),
    (p) =>
      pj(p, 'todos', {})
        .then((v) => v.filter((c) => DE_TESTE.test(c) && !/(^|\/)(node_modules|target|dist)\//.test(c)).slice(0, 200))
        .catch(() => []),
  );
  const umSo = () => ['vitest', 'jest', 'playwright', 'pytest', 'node'].includes(jeito()?.id ?? '');
  const manda = async (v: Prova[]) => {
    try {
      const t = await conversaCom(
        'Testes',
        PAPEL,
        escolheGato('teste qualidade'),
        v.length === 1 ? v[0].nome : `${v.length} testes falhando`,
      );
      await abreThread(t.id);
      await diz(
        t.id,
        `Estes testes falharam com \`${jeito()!.comando}\`. Ache a causa e conserte o codigo, ou o teste se ele estiver errado, e rode de novo.\n\n${v
          .slice(0, 8)
          .map((p) => `${p.nome}${p.arquivo ? ` (${p.arquivo})` : ''}\n${p.erro.slice(0, 1200)}`)
          .join('\n\n')}`,
      );
    } catch (e) {
      falha(e);
    }
  };
  const dito = () => {
    if (rodando() === ch()) return 'Rodando';
    const x = r();
    if (!x) return '';
    const n = [
      falhou().length && `${falhou().length} ${falhou().length === 1 ? 'falhou' : 'falharam'}`,
      passou() && `${passou()} ${passou() === 1 ? 'passou' : 'passaram'}`,
    ].filter(Boolean);
    return `${n.join(', ') || (x.codigo ? 'Falhou' : 'Passou')} em ${(x.ms / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} s`;
  };
  const nome = (c: string) => (
    <>
      <span class="cheio">{c.split('/').at(-1)}</span>
      <span class="fraco sub cheio">{c.split('/').slice(0, -1).join('/')}</span>
    </>
  );
  return (
    <section class="ferr" data-menu>
      <Show
        when={jeito()}
        fallback={
          <Show when={!jeitos.loading}>
            <p class="ferr-nada">Nenhum teste neste projeto</p>
            <button
              type="button"
              class="leve ferr-pede"
              onClick={() => {
                mudaRascunho({ texto: 'Crie testes para as partes mais importantes deste projeto e rode.' });
                pedeFoco();
              }}
            >
              <Icone n="gato" t={16} />
              Pedir ao agente
            </button>
          </Show>
        }
      >
        <header class="ferr-cab">
          <code class="cheio">{semRelato(jeito()!.comando)}</code>
          <span class="cheio" classList={{ quente: !rodando() && falhou().length > 0 }} role="status">
            {dito()}
          </span>
          <span class="folga" />
          <Show when={falhou().length > 1}>
            <BotaoIcone n="gato" nome="Pedir ao agente para consertar tudo" onClick={() => void manda(falhou())} />
          </Show>
          <BotaoIcone n="roda" nome="Rodar" disabled={!!rodando()} onClick={() => void roda()} />
          <Menu
            nome="Mais"
            itens={[
              { nome: 'Rodar quando um arquivo mudar', certo: sozinho(), faz: () => liga(!sozinho()) },
              {
                nome: 'Testar no navegador',
                icone: 'navegador',
                faz: async () => {
                  const q = await pergunta({ titulo: 'Testar no navegador', campo: 'O que testar', longo: true, sim: 'Testar' });
                  if (q) void testaNaTela(q);
                },
              },
              ...((jeitos.latest?.length ?? 0) > 1
                ? [
                    { nome: 'Rodar com', titulo: true, faz: () => {} },
                    ...jeitos.latest!.map((j) => ({ nome: j.nome, certo: j.id === jeito()?.id, faz: () => vai(j.id) })),
                  ]
                : []),
            ]}
          />
        </header>
        <Show
          when={grupos().length}
          fallback={
            <Show
              when={r()}
              fallback={
                <For each={arquivos.latest}>
                  {(c) => (
                    <div class="ferr-lin">
                      <button type="button" title={c} onClick={() => abreArquivo(c)}>
                        <Icone n="provas" t={15} />
                        {nome(c)}
                      </button>
                      <Show when={umSo()}>
                        <span class="ferr-faz">
                          <BotaoIcone n="roda" nome="Rodar este arquivo" disabled={!!rodando()} onClick={() => void roda(c)} />
                        </span>
                      </Show>
                    </div>
                  )}
                </For>
              }
            >
              <pre class="ferr-erro">{r()!.saida.slice(-20_000)}</pre>
            </Show>
          }
        >
          <For each={grupos()}>
            {([c, v]) => (
              <>
                <Show when={c}>
                  <div class="ferr-lin ferr-grupo">
                    <button type="button" title={c} onClick={() => abreArquivo(c)}>
                      {nome(c)}
                    </button>
                    <Show when={umSo()}>
                      <span class="ferr-faz">
                        <BotaoIcone n="roda" nome="Rodar este arquivo" disabled={!!rodando()} onClick={() => void roda(c)} />
                      </span>
                    </Show>
                  </div>
                </Show>
                <For each={v}>
                  {(p) => (
                    <>
                      <div class="ferr-lin ferr-dentro" data-como={p.pulou ? 'pulou' : p.passou ? 'passou' : 'falhou'}>
                        <button
                          type="button"
                          aria-expanded={p.erro ? aberta() === p.nome : undefined}
                          onClick={() =>
                            p.erro ? abre(aberta() === p.nome ? '' : p.nome) : casa(p).c && abreArquivo(casa(p).c, casa(p).l)
                          }
                        >
                          <Icone n={p.pulou ? 'menos' : p.passou ? 'certo' : 'fecha'} t={15} />
                          <span class="cheio">{p.nome}</span>
                          <span class="visually-hidden">{p.pulou ? 'pulou' : p.passou ? 'passou' : 'falhou'}</span>
                        </button>
                        <span class="ferr-faz">
                          <Show when={p.erro}>
                            <BotaoIcone n="gato" nome="Pedir ao agente" onClick={() => void manda([p])} />
                          </Show>
                          <Show when={casa(p).c}>
                            <BotaoIcone n="externo" nome="Abrir o teste" onClick={() => abreArquivo(casa(p).c, casa(p).l)} />
                          </Show>
                        </span>
                        <span class="num fraco sub">{p.ms !== null ? `${Math.round(p.ms)} ms` : ''}</span>
                      </div>
                      <Show when={aberta() === p.nome && p.erro}>
                        <pre class="ferr-erro">{p.erro.slice(0, 6000)}</pre>
                      </Show>
                    </>
                  )}
                </For>
              </>
            )}
          </For>
        </Show>
      </Show>
    </section>
  );
}
