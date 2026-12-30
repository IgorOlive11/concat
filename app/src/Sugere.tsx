// O que aparece ao escrever @ (arquivo do projeto) ou / no comeco (comando do agente).
import { createEffect, createSignal, For, on, Show } from 'solid-js';
import { aqui, loja, mudaRascunho, rascunho } from './loja';
import { NOME_AGENTE, pj, type Agente } from './ponte';

type Item = { id: string; nome: string; sobre: string };
export function usaSugere(campo: () => HTMLTextAreaElement, agente: () => Agente) {
  const [itens, poeItens] = createSignal<Item[]>([]),
    [qual, poeQual] = createSignal(0),
    [vazio, poeVazio] = createSignal('');
  let gatilho = { de: 0, ate: 0, sinal: '' },
    arquivos: { onde: string; v: string[] } | null = null;
  const fecha = () => {
    poeItens([]);
    poeVazio('');
  };
  const olha = async () => {
    const t = campo().value,
      ate = campo().selectionStart,
      m = t.slice(0, ate).match(/(?:^|\s)([@/])([^\s@]*)$/);
    if (!m || (m[1] === '/' && ate - m[2].length !== 1)) return fecha();
    gatilho = { de: ate - m[2].length - 1, ate, sinal: m[1] };
    const q = m[2].toLowerCase();
    let v: Item[];
    if (m[1] === '/')
      v = (loja.sabe[agente()]?.comandos ?? [])
        .filter((c) => c.id.toLowerCase().includes(q))
        .sort((a, b) => Number(b.id.toLowerCase().startsWith(q)) - Number(a.id.toLowerCase().startsWith(q)))
        .map((c) => ({ id: c.id, nome: `/${c.id}`, sobre: c.sobre || c.nome }));
    else {
      const onde = aqui();
      if (arquivos?.onde !== onde || !q) arquivos = { onde, v: await pj(onde, 'todos', {}).catch(() => []) };
      const nota = (c: string) => {
        const n = c.split('/').at(-1)!.toLowerCase();
        return n.startsWith(q) ? 0 : n.includes(q) ? 1 : 2;
      };
      v = arquivos.v
        .filter((c) => c.toLowerCase().includes(q))
        .sort((a, b) => nota(a) - nota(b) || a.length - b.length)
        .map((c) => ({ id: c, nome: c.split('/').at(-1)!, sobre: c.split('/').slice(0, -1).join('/') }));
    }
    poeQual(0);
    poeItens(v.slice(0, 40));
    // O agente so conta os comandos que tem quando comeca a trabalhar.
    const sabe = loja.sabe[agente()];
    poeVazio(
      m[1] !== '/' || sabe?.comandos.length
        ? ''
        : sabe
          ? `${NOME_AGENTE[agente()]} não tem comandos aqui`
          : 'Os comandos aparecem depois da primeira mensagem',
    );
  };
  const escolhe = (x: Item) => {
    const t = rascunho().texto,
      novo = `${gatilho.sinal}${x.id} `;
    mudaRascunho({ texto: t.slice(0, gatilho.de) + novo + t.slice(gatilho.ate) });
    fecha();
    queueMicrotask(() => {
      campo().focus();
      campo().setSelectionRange(gatilho.de + novo.length, gatilho.de + novo.length);
    });
  };
  /** Verdadeiro quando a tecla foi para a lista, e nao para a mensagem. */
  const tecla = (e: KeyboardEvent) => {
    const v = itens();
    if (vazio() && e.key === 'Escape') {
      fecha();
      e.preventDefault();
      e.stopPropagation();
      return true;
    }
    if (!v.length) return false;
    const d = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (d) poeQual((q) => (q + d + v.length) % v.length);
    else if ((e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.metaKey) || e.key === 'Tab') escolhe(v[qual()]);
    else if (e.key === 'Escape') fecha();
    else return false;
    e.preventDefault();
    e.stopPropagation();
    return true;
  };
  let caixa: HTMLDivElement | undefined;
  createEffect(on(qual, (i) => caixa?.children[i]?.scrollIntoView({ block: 'nearest' }), { defer: true }));
  const Lista = () => (
    <Show
      when={itens().length}
      fallback={
        <Show when={vazio()}>
          <p class="sugere fraco" role="status">
            {vazio()}
          </p>
        </Show>
      }
    >
      <div class="sugere" ref={caixa} role="listbox" aria-label={gatilho.sinal === '/' ? 'Comandos' : 'Arquivos'}>
        <For each={itens()}>
          {(x, i) => (
            <button type="button" role="option" aria-selected={i() === qual()} onPointerDown={(e) => (e.preventDefault(), escolhe(x))}>
              <span>{x.nome}</span>
              <span class="fraco cheio">{x.sobre}</span>
            </button>
          )}
        </For>
      </div>
    </Show>
  );
  return { olha, tecla, fecha, Lista };
}
