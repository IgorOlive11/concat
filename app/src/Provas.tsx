import { createEffect, createMemo, createResource, createSignal, For, on, Show } from 'solid-js';
import { abreArquivo, abreFerramenta } from './abas';
import { aqui, lugar, abreThread, conversaCom, diz, falha, mexida } from './loja';
import { pj, type Prova } from './ponte';
import { Botao, Interruptor } from './partes';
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
    [aberta, abre] = createSignal(''),
    [pedido, escreve] = createSignal('');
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
    lista = createMemo(() => [...(r()?.provas ?? [])].sort((a, b) => Number(a.passou || a.pulou) - Number(b.passou || b.pulou)));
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
  return (
    <section class="tela-ed provas">
      <div class="cabecalho-tela">
        <h1>
          {r()
            ? r()!.provas.length
              ? falhou().length
                ? `${passou()} de ${r()!.provas.length} passaram`
                : `${passou()} passaram`
              : r()!.codigo
                ? 'Falhou'
                : 'Passou'
            : 'Testes'}
        </h1>
        <div class="acoes">
          <Show when={(jeitos.latest?.length ?? 0) > 1}>
            <label class="campo-select">
              <select aria-label="Com o quê" value={jeito()?.id} onChange={(e) => vai(e.currentTarget.value)}>
                <For each={jeitos.latest}>{(j) => <option value={j.id}>{j.nome}</option>}</For>
              </select>
            </label>
          </Show>
          <Show when={falhou().length > 1}>
            <Botao onClick={() => void manda(falhou())}>Mandar para o agente</Botao>
          </Show>
          <Show when={jeito()}>
            <Botao principal disabled={!!rodando()} onClick={() => void roda()}>
              {rodando() === ch() ? 'Rodando' : 'Rodar'}
            </Botao>
          </Show>
        </div>
      </div>
      <Show when={r()?.provas.length}>
        <div class="progresso" role="img" aria-label={`${passou()} de ${r()!.provas.length} passaram`}>
          <span style={{ width: `${(passou() / r()!.provas.length) * 100}%` }} />
          <span class="ruim" style={{ width: `${(falhou().length / r()!.provas.length) * 100}%` }} />
        </div>
      </Show>
      <form
        class="testa-tela"
        onSubmit={(e) => {
          e.preventDefault();
          if (pedido().trim()) {
            void testaNaTela(pedido().trim());
            escreve('');
          }
        }}
      >
        <input
          value={pedido()}
          onInput={(e) => escreve(e.currentTarget.value)}
          aria-label="O que testar na tela"
          placeholder="Comprar com cupom em localhost:3000"
        />
        <Botao type="submit" disabled={!pedido().trim()}>
          Testar no navegador
        </Botao>
      </form>
      <Show
        when={jeito()}
        fallback={
          <Show when={!jeitos.loading}>
            <p class="fraco">Nenhum teste neste projeto ainda.</p>
          </Show>
        }
      >
        <div class="painel linhas">
          <div class="linha">
            <code class="cheio">{semRelato(jeito()!.comando)}</code>
            <span class="fraco sub">{r() ? `${(r()!.ms / 1000).toFixed(1)} s` : 'Não rodou'}</span>
          </div>
          <Interruptor ligado={sozinho()} texto="Rodar quando um arquivo mudar" muda={liga} />
        </div>
      </Show>
      <Show
        when={r()?.provas.length}
        fallback={
          <Show
            when={r()}
            fallback={
              <Show when={arquivos.latest?.length}>
                <div class="provas-lista">
                  <For each={arquivos.latest}>
                    {(c) => (
                      <div class="prova prova-arquivo">
                        <button type="button" class="cheio" title={c} onClick={() => abreArquivo(c)}>
                          {c.split('/').at(-1)}
                          <span class="fraco sub">{c.split('/').slice(0, -1).join('/')}</span>
                        </button>
                        <Show when={umSo()}>
                          <Botao compacto disabled={!!rodando()} onClick={() => void roda(c)}>
                            Rodar
                          </Botao>
                        </Show>
                      </div>
                    )}
                  </For>
                </div>
              </Show>
            }
          >
            <pre class="saida">{r()!.saida.slice(-20_000)}</pre>
          </Show>
        }
      >
        <div class="provas-lista">
          <For each={lista()}>
            {(p) => (
              <div class="prova">
                <button
                  type="button"
                  class="prova-nome"
                  aria-expanded={p.erro ? aberta() === p.nome : undefined}
                  onClick={() => abre(aberta() === p.nome ? '' : p.nome)}
                >
                  <span class="ponto" data-como={p.pulou ? 'pulou' : p.passou ? 'passou' : 'falhou'} />
                  <span classList={{ quente: !p.passou && !p.pulou }}>{p.pulou ? 'Pulou' : p.passou ? 'Passou' : 'Falhou'}</span>
                  <span class="cheio">{p.nome}</span>
                  <span class="num fraco">{p.ms !== null ? `${Math.round(p.ms)} ms` : ''}</span>
                </button>
                <Show when={aberta() === p.nome && p.erro}>
                  <div class="prova-erro">
                    <pre>{p.erro.slice(0, 6000)}</pre>
                    <div class="acoes">
                      <Botao compacto onClick={() => void manda([p])}>
                        Mandar para o agente
                      </Botao>
                      <Show when={p.arquivo}>
                        <button
                          type="button"
                          class="leve"
                          onClick={() => {
                            const [c, l] = p
                              .arquivo!.replaceAll('\\', '/')
                              .replace(/^file:\/\//, '')
                              .split(/:(?=\d)/);
                            const raiz = lugar().pasta.replaceAll('\\', '/');
                            abreArquivo(c.startsWith(raiz) ? c.slice(raiz.length + 1) : c, +l || undefined);
                          }}
                        >
                          Abrir teste
                        </button>
                      </Show>
                    </div>
                  </div>
                </Show>
              </div>
            )}
          </For>
        </div>
      </Show>
    </section>
  );
}
