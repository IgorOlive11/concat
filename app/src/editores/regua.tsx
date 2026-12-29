// A regua com numero que todos os editores usam nos ajustes.
import { createEffect, createSignal, on, type JSX } from 'solid-js';

export const br = (n: number, casas = 1) => (+n.toFixed(casas)).toLocaleString('pt-BR');
export const doBr = (t: string) => {
  const n = +t
    .trim()
    .replace(/\s|%|°/g, '')
    .replace(',', '.');
  return t.trim() && Number.isFinite(n) ? n : null;
};
/** Um ajuste com regua, numero e, quando da para animar, o losango das chaves. */
export function Regua(p: {
  nome: string;
  valor: number;
  de: number;
  ate: number;
  passo?: number;
  un?: string;
  casas?: number;
  padrao?: number;
  muda: (n: number, arrasto?: string) => void;
  chave?: JSX.Element;
  /** So vale quando a pessoa solta: para o que demora ou refaz a linha do tempo. */
  solta?: boolean;
}) {
  let k = 0,
    pega = false;
  const [indo, poeIndo] = createSignal<number | null>(null);
  // Enquanto a pessoa arrasta, a regua segue a mao, e nao a resposta do motor, que chega um pouco depois.
  createEffect(
    on(
      () => p.valor,
      () => !pega && poeIndo(null),
      { defer: true },
    ),
  );
  const agora = () => indo() ?? p.valor;
  const pct = () => `${Math.max(0, Math.min(100, ((agora() - p.de) / (p.ate - p.de)) * 100))}%`;
  return (
    <div class="regua-a">
      <span
        class="regua-nome"
        title={p.padrao === undefined ? undefined : 'Dois cliques voltam ao começo'}
        onDblClick={() => p.padrao !== undefined && p.muda(p.padrao)}
      >
        {p.nome}
      </span>
      {p.chave}
      <span class="regua-n">
        <input
          class="num"
          aria-label={p.nome}
          value={br(agora(), p.casas ?? 0)}
          onFocus={(e) => e.currentTarget.select()}
          onKeyDown={(e) => {
            const d = { ArrowUp: 1, ArrowDown: -1 }[e.key];
            if (e.key === 'Enter') e.currentTarget.blur();
            if (d) {
              e.preventDefault();
              p.muda(+(p.valor + d * (p.passo ?? 1) * (e.shiftKey ? 10 : 1)).toFixed(4));
            }
          }}
          onChange={(e) => {
            const n = doBr(e.currentTarget.value);
            if (n === null) e.currentTarget.value = br(p.valor, p.casas ?? 0);
            else p.muda(n);
          }}
        />
        <small>{p.un}</small>
      </span>
      <input
        type="range"
        aria-label={p.nome}
        min={p.de}
        max={p.ate}
        step={p.passo ?? 1}
        value={agora()}
        style={{ '--pct': pct() }}
        onPointerDown={() => {
          k++;
          pega = true;
        }}
        onInput={(e) => {
          poeIndo(+e.currentTarget.value);
          if (!p.solta) p.muda(+e.currentTarget.value, `r${k}`);
        }}
        onChange={(e) => {
          pega = false;
          if (p.solta) p.muda(+e.currentTarget.value);
        }}
      />
    </div>
  );
}
