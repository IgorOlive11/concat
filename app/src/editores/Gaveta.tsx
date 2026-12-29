import { createSignal, onCleanup, onMount, Show, type JSX } from 'solid-js';
import { encosta } from '../partes';

/** Um botao que abre uma caixa com o que escolher. Fecha ao escolher, ao clicar fora e no Esc. */
export function Gaveta(p: { nome: string; icone?: JSX.Element; classe?: string; children: (fecha: () => void) => JSX.Element }) {
  const [aberta, abre] = createSignal(false);
  let botao!: HTMLButtonElement;
  function Caixa() {
    let caixa!: HTMLDivElement;
    onMount(() => {
      caixa.showPopover();
      encosta(caixa, botao.getBoundingClientRect(), botao.getBoundingClientRect().left > innerWidth / 2);
      caixa.querySelector<HTMLElement>('button, input')?.focus({ preventScroll: true });
      const fora = (e: Event) => !caixa.contains(e.target as Node) && !botao.contains(e.target as Node) && abre(false);
      document.addEventListener('pointerdown', fora, true);
      onCleanup(() => document.removeEventListener('pointerdown', fora, true));
    });
    return (
      <div
        class="menu-flut of-gaveta"
        popover="manual"
        ref={caixa}
        role="dialog"
        aria-label={p.nome}
        onKeyDown={(e) => {
          if (e.key !== 'Escape') return;
          e.stopPropagation();
          abre(false);
          botao.focus();
        }}
      >
        {p.children(() => abre(false))}
      </div>
    );
  }
  return (
    <>
      <button
        ref={botao}
        type="button"
        class={p.classe ?? 'comum compacto'}
        aria-label={p.nome}
        title={p.nome}
        aria-haspopup="dialog"
        aria-expanded={aberta()}
        onClick={() => abre(!aberta())}
      >
        {p.icone}
      </button>
      <Show when={aberta()}>
        <Caixa />
      </Show>
    </>
  );
}
