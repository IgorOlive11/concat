// O calendario que escolhe a data de uma celula. Le e devolve o texto como a pessoa digita: `28/12/2026`.
import { createEffect, createMemo, createSignal, For, on } from 'solid-js';
import { Botao, BotaoIcone } from '../partes';

const SEMANA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const dois = (n: number) => String(n).padStart(2, '0');
export const textoDaData = (d: Date) => `${dois(d.getDate())}/${dois(d.getMonth() + 1)}/${d.getFullYear()}`;
/** A data no comeco do texto, e o que vem depois dela, como a hora. Data que nao existe, como 31/02, nao vale. */
export const dataDoTexto = (t: string): [Date, string] | null => {
  const m = t.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(\s.*)?$/);
  if (!m) return null;
  const d = new Date(+m[3], +m[2] - 1, +m[1]);
  return d.getDate() === +m[1] && d.getMonth() === +m[2] - 1 ? [d, m[4] ?? ''] : null;
};
/** O formato mostra dia ou ano? O que esta entre aspas, colchetes ou depois de barra invertida e so enfeite. */
export const formatoDeData = (f: string) => {
  const x = f.replace(/"[^"]*"|\[[^\]]*\]|\\./g, '').toLowerCase();
  return x !== 'general' && (x.includes('y') || (x.includes('d') && x.includes('m')));
};

export function Calendario(p: { valor: string; escolhe: (texto: string) => void }) {
  const hoje = new Date();
  const lida = createMemo(() => dataDoTexto(p.valor));
  // O dia em foco manda no mes que aparece.
  const [foco, poeFoco] = createSignal(lida()?.[0] ?? hoje);
  createEffect(on(lida, (d) => d && poeFoco(d[0]), { defer: true }));
  let grade!: HTMLDivElement;
  const mes = createMemo(() => foco().getFullYear() * 12 + foco().getMonth());
  const dias = createMemo(() => {
    const [a, m] = [Math.floor(mes() / 12), mes() % 12],
      antes = new Date(a, m, 1).getDay();
    return Array.from({ length: 42 }, (_, i) => new Date(a, m, 1 - antes + i));
  });
  /** Outro mes no mesmo dia; 31 vira o ultimo dia de um mes mais curto. */
  const outroMes = (n: number) =>
    poeFoco(
      (d) =>
        new Date(d.getFullYear(), d.getMonth() + n, Math.min(d.getDate(), new Date(d.getFullYear(), d.getMonth() + n + 1, 0).getDate())),
    );
  const usa = (d: Date) => p.escolhe(textoDaData(d) + (lida()?.[1] ?? ''));
  const anda = (e: KeyboardEvent) => {
    const passo = ({ ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 } as Record<string, number>)[e.key];
    if (passo) poeFoco((d) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + passo));
    else if (e.key === 'PageUp' || e.key === 'PageDown') outroMes(e.key === 'PageDown' ? 1 : -1);
    else return;
    e.preventDefault();
    grade.querySelector<HTMLElement>('[tabindex="0"]')?.focus();
  };
  const igual = (a: Date, b?: Date) => !!b && textoDaData(a) === textoDaData(b);
  return (
    <>
      <div class="cal-topo">
        <strong aria-live="polite">{foco().toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })}</strong>
        <BotaoIcone n="volta" nome="Mês anterior" onClick={() => outroMes(-1)} />
        <BotaoIcone n="lado" nome="Próximo mês" onClick={() => outroMes(1)} />
      </div>
      <div class="cal-dias" role="group" aria-label="Dias" ref={grade} onKeyDown={anda}>
        <For each={SEMANA}>{(s) => <abbr title={s}>{s[0].toUpperCase()}</abbr>}</For>
        <For each={dias()}>
          {(d) => (
            <button
              type="button"
              class="num"
              classList={{ fora: d.getMonth() !== mes() % 12, hoje: igual(d, hoje) }}
              tabindex={igual(d, foco()) ? 0 : -1}
              aria-label={d.toLocaleDateString('pt-BR', { dateStyle: 'full' })}
              aria-pressed={igual(d, lida()?.[0])}
              onClick={() => usa(d)}
            >
              {d.getDate()}
            </button>
          )}
        </For>
      </div>
      <Botao compacto onClick={() => usa(hoje)}>
        Hoje
      </Botao>
    </>
  );
}
