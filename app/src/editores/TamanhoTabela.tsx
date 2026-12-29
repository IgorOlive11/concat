// Passar a mao escolhe quantas linhas e colunas.
import { createSignal, For } from 'solid-js';

export function TamanhoTabela(p: { escolhe: (l: number, c: number) => void }) {
  const [t, poeT] = createSignal<[number, number]>([3, 3]);
  return (
    <div class="sl-quadrados" onPointerLeave={() => poeT([3, 3])}>
      <div>
        <For each={Array.from({ length: 80 }, (_, i) => [Math.floor(i / 10) + 1, (i % 10) + 1] as [number, number])}>
          {(q) => (
            <button
              type="button"
              aria-label={`${q[0]} linhas e ${q[1]} colunas`}
              classList={{ cheio: q[0] <= t()[0] && q[1] <= t()[1] }}
              onPointerEnter={() => poeT(q)}
              onFocus={() => poeT(q)}
              onClick={() => p.escolhe(...q)}
            />
          )}
        </For>
      </div>
      <p class="num">
        {t()[0]} × {t()[1]}
      </p>
    </div>
  );
}
