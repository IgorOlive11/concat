import { createEffect, createMemo, createResource, createSignal, For, onMount } from 'solid-js';
import { abas, abreArquivo } from './abas';
import { comandos, LISTA, teclaDe } from './comandos';
import { aqui, juntaNaMensagem, lugar } from './loja';
import { tipoMime } from './abrir';
import { pj } from './ponte';

/** Letras na ordem, com premio para o comeco das palavras e para o nome do arquivo. */
export const nota = (o_que: string, onde: string): number => {
  const q = o_que.toLowerCase(),
    t = onde.toLowerCase(),
    nome = t.lastIndexOf('/') + 1;
  if (!q) return 1;
  const d = t.indexOf(q, nome);
  if (d >= 0) return 1000 - (d - nome) - t.length / 100;
  let i = 0,
    n = 0,
    ant = -2;
  for (let k = 0; k < t.length && i < q.length; k++)
    if (t[k] === q[i]) {
      n += (k === ant + 1 ? 6 : 1) + (k === 0 || '/._-'.includes(t[k - 1]) ? 5 : 0) + (k >= nome ? 3 : 0);
      ant = k;
      i++;
    }
  return i === q.length ? n - t.length / 100 : 0;
};
export default function Paleta(p: { modo: 'arquivos' | 'comandos' | 'juntar'; fecha: () => void }) {
  // Escolher fecha a paleta, e depois disso `p.modo` ja nao existe.
  const modo = p.modo;
  const [texto, poe] = createSignal(modo === 'comandos' ? '>' : ''),
    [i, vai] = createSignal(0),
    [todos] = createResource(
      () => aqui(),
      (x) => (x ? pj(x, 'todos', {}).catch(() => []) : []),
    );
  let caixa!: HTMLDialogElement, lista!: HTMLDivElement;
  onMount(() => {
    caixa.showModal();
    // O WebKit deixa o cursor antes do `>`, e o que se digita sai na frente dele.
    const campo = caixa.querySelector('input')!;
    campo.setSelectionRange(campo.value.length, campo.value.length);
  });
  const comando = () => texto().startsWith('>');
  const itens = createMemo<{ nome: string; mais: string; faz: () => void }[]>(() => {
    if (comando()) {
      const q = texto().slice(1).trim();
      return LISTA.filter(([c]) => comandos[c] && c !== 'comandos')
        .map(([c, n]) => ({ nome: n, mais: teclaDe(c), faz: () => comandos[c](), n: nota(q, n) }))
        .filter((x) => x.n > 0)
        .sort((a, b) => (q ? b.n - a.n : 0));
    }
    const [q, linha] = texto().trim().split(':');
    const v = q
      ? (todos() ?? [])
      : [
          ...new Set([
            ...abas()
              .filter((a) => a.tipo === 'arquivo')
              .map((a) => a.caminho!)
              .reverse(),
            ...(todos() ?? []),
          ]),
        ];
    return v
      .map((c) => ({ c, n: nota(q, c) }))
      .filter((x) => x.n > 0)
      .sort((a, b) => (q ? b.n - a.n : 0))
      .slice(0, 60)
      .map(({ c }) => ({
        nome: c.split('/').at(-1)!,
        mais: c.split('/').slice(0, -1).join('/'),
        faz: () =>
          modo === 'juntar'
            ? juntaNaMensagem({ nome: c.split('/').at(-1)!, caminho: `${lugar().pasta}/${c}`, tipo: tipoMime(c) })
            : abreArquivo(c, +linha || undefined),
      }));
  });
  createEffect(() => {
    texto();
    vai(0);
  });
  createEffect(() => lista.children[i()]?.scrollIntoView({ block: 'nearest' }));
  const usa = (n: number) => {
    const x = itens()[n];
    if (x) {
      p.fecha();
      x.faz();
    }
  };
  return (
    <dialog
      class="paleta"
      ref={caixa}
      aria-label="Ir para"
      onClose={p.fecha}
      onClick={(e) => {
        if (e.target === caixa) p.fecha();
      }}
    >
      <input
        value={texto()}
        onInput={(e) => poe(e.currentTarget.value)}
        aria-label="Arquivo ou comando"
        placeholder="Arquivo, ou > para comandos"
        spellcheck={false}
        role="combobox"
        aria-expanded="true"
        aria-controls="paleta-lista"
        aria-activedescendant={`pl${i()}`}
        onKeyDown={(e) => {
          const d = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
          if (d) {
            e.preventDefault();
            vai((x) => Math.max(0, Math.min(itens().length - 1, x + d)));
          } else if (e.key === 'Enter') {
            e.preventDefault();
            usa(i());
          }
        }}
      />
      <div class="paleta-lista" id="paleta-lista" role="listbox" ref={lista}>
        <For each={itens()} fallback={<p class="fraco">Nada encontrado</p>}>
          {(x, n) => (
            <button type="button" id={`pl${n()}`} role="option" tabindex="-1" aria-selected={n() === i()} onClick={() => usa(n())}>
              <span>{x.nome}</span>
              <span class="fraco sub cheio">{x.mais}</span>
            </button>
          )}
        </For>
      </div>
    </dialog>
  );
}
