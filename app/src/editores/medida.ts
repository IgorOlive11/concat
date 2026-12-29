// O editor cabe em meia tela: quem mede a largura dele e daqui.
import { createSignal, onCleanup } from 'solid-js';

/** A referencia para por na caixa do editor e a pergunta "e mais estreito que tanto?". */
export const usaLargura = () => {
  const [largura, poe] = createSignal(1400);
  const mede = (x: HTMLElement) => {
    const r = new ResizeObserver(([q]) => poe(Math.round(q.contentRect.width)));
    r.observe(x);
    onCleanup(() => r.disconnect());
  };
  return { mede, menorQue: (n: number) => largura() < n };
};
