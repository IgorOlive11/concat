import { createMemo, createSignal, For, onMount, Show } from 'solid-js';
import { abreArquivo } from '../abas';
import { aqui, falha } from '../loja';
import { pj, type Achado } from '../ponte';
import { BotaoIcone, Botao, pergunta } from '../partes';

const [texto, poeTexto] = createSignal(''),
  [troca, poeTroca] = createSignal(''),
  [caixa, poeCaixa] = createSignal(false),
  [exp, poeExp] = createSignal(false),
  [so, poeSo] = createSignal(''),
  [mais, veMais] = createSignal(false),
  [achados, poeAchados] = createSignal<Achado[] | null>(null);
export default function Busca() {
  let campo!: HTMLInputElement;
  const [indo, vai] = createSignal(false);
  onMount(() => campo.select());
  let vez = 0;
  const busca = async () => {
    const v = ++vez;
    if (!texto()) return poeAchados(null);
    vai(true);
    try {
      const r = await pj(aqui(), 'buscar', { texto: texto(), expressao: exp(), caixa: caixa(), so: so() });
      if (v === vez) poeAchados(r);
    } catch (e) {
      falha(e);
    }
    vai(false);
  };
  const grupos = createMemo(() => {
    const m = new Map<string, Achado[]>();
    for (const a of achados() ?? []) m.set(a.caminho, [...(m.get(a.caminho) ?? []), a]);
    return [...m];
  });
  const re = () => new RegExp(exp() ? texto() : texto().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), caixa() ? 'g' : 'gi');
  const trocaTudo = async () => {
    if (
      (await pergunta({
        titulo: `Trocar em ${grupos().length} ${grupos().length === 1 ? 'arquivo' : 'arquivos'}?`,
        texto: `“${texto()}” vira “${troca()}”.`,
        sim: 'Trocar',
      })) === null
    )
      return;
    for (const [c] of grupos())
      try {
        const a = await pj(aqui(), 'ler', { caminho: c });
        if (a.texto !== null)
          await pj(aqui(), 'gravar', {
            caminho: c,
            texto: exp() ? a.texto.replace(re(), troca()) : a.texto.replace(re(), () => troca()),
            antes: a.versao,
          });
      } catch (e) {
        falha(e);
      }
    await busca();
  };
  const parte = (a: Achado) => {
    const i = a.coluna - 1,
      c = [...a.texto],
      n = exp() ? (a.texto.slice(i).match(new RegExp(texto(), caixa() ? '' : 'i'))?.[0].length ?? 0) : [...texto()].length;
    const de = Math.max(0, i - 40);
    return [(de ? '…' : '') + c.slice(de, i).join('').trimStart(), c.slice(i, i + n).join(''), c.slice(i + n, i + n + 160).join('')];
  };
  return (
    <section class="busca">
      <form
        class="busca-form"
        onSubmit={(e) => {
          e.preventDefault();
          void busca();
        }}
      >
        <div class="uma-linha">
          <input
            ref={campo}
            value={texto()}
            onInput={(e) => poeTexto(e.currentTarget.value)}
            aria-label="Buscar"
            placeholder="Buscar"
            spellcheck={false}
          />
          <button
            type="button"
            class="chave"
            aria-pressed={caixa()}
            title="Diferenciar maiúsculas"
            aria-label="Diferenciar maiúsculas"
            onClick={() => {
              poeCaixa(!caixa());
              void busca();
            }}
          >
            Aa
          </button>
          <button
            type="button"
            class="chave"
            aria-pressed={exp()}
            title="Expressão regular"
            aria-label="Expressão regular"
            onClick={() => {
              poeExp(!exp());
              void busca();
            }}
          >
            .*
          </button>
          <BotaoIcone
            n="ajustes"
            nome="Trocar e filtrar"
            aria-pressed={mais() || !!troca() || !!so()}
            onClick={() => {
              if (mais()) {
                poeTroca('');
                if (so()) {
                  poeSo('');
                  void busca();
                }
              }
              veMais(!mais());
            }}
          />
        </div>
        <Show when={mais() || troca() || so()}>
          <div class="uma-linha">
            <input
              value={troca()}
              onInput={(e) => poeTroca(e.currentTarget.value)}
              aria-label="Trocar por"
              placeholder="Trocar por"
              spellcheck={false}
            />
            <Botao compacto disabled={!achados()?.length} onClick={() => void trocaTudo()}>
              Trocar tudo
            </Botao>
          </div>
          <input
            value={so()}
            onInput={(e) => poeSo(e.currentTarget.value)}
            onChange={() => void busca()}
            aria-label="Só em"
            placeholder="Só em, como src/ ou .ts"
            spellcheck={false}
          />
        </Show>
        <button hidden />
      </form>
      <div class="busca-lista" role="status">
        <Show when={achados()}>
          <p class="fraco sub">
            {indo()
              ? 'Buscando'
              : achados()!.length
                ? `${achados()!.length}${achados()!.length >= 2000 ? ' ou mais' : ''} em ${grupos().length} ${grupos().length === 1 ? 'arquivo' : 'arquivos'}`
                : 'Nada encontrado'}
          </p>
        </Show>
        <For each={grupos()}>
          {([c, v]) => (
            <details open>
              <summary>
                <span class="cheio">{c}</span>
                <span class="num fraco">{v.length}</span>
              </summary>
              <For each={v}>
                {(a) => {
                  const [x, y, z] = parte(a);
                  return (
                    <button type="button" class="achado mono" onClick={() => abreArquivo(c, a.linha)}>
                      <span class="num fraco">{a.linha}</span>
                      <span class="cheio">
                        {x}
                        <mark>{y}</mark>
                        {z}
                      </span>
                    </button>
                  );
                }}
              </For>
            </details>
          )}
        </For>
      </div>
    </section>
  );
}
