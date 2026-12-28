// A cara do que a conversa mexe: o comeco do arquivo ou a propria imagem, bem pequeno.
import { createEffect, createResource, createSignal, For, on, Show } from 'solid-js';
import { loja, mexida } from './loja';
import { pj, type Thread } from './ponte';
import { Gato, Icone } from './partes';
import { oficioDe } from './loja';

const IMAGEM = /\.(png|jpe?g|webp|gif|svg)$/i;
export const tipoMime = (c: string) =>
  ({
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    webp: 'image/webp',
    gif: 'image/gif',
    svg: 'image/svg+xml',
    mp4: 'video/mp4',
    webm: 'video/webm',
    mp3: 'audio/mpeg',
    pdf: 'application/pdf',
  })[c.split('.').at(-1)!.toLowerCase()] ?? 'application/octet-stream';
export function Miniatura(p: { t: Thread; grande?: boolean }) {
  const [vez, conta] = createSignal(0);
  createEffect(
    on(
      mexida,
      (m) => {
        if (m.projeto === p.t.projeto && p.t.arquivo && m.caminhos.includes(p.t.arquivo)) conta((n) => n + 1);
      },
      { defer: true },
    ),
  );
  const [d] = createResource(
    () => (p.t.arquivo ? ([p.t.arquivo, vez(), p.grande] as const) : null),
    async ([c, , g]) => {
      try {
        if (IMAGEM.test(c)) return { img: `data:${tipoMime(c)};base64,${await pj(p.t.projeto, 'bytes', { caminho: c })}` };
        const a = await pj(p.t.projeto, 'ler', { caminho: c });
        return {
          linhas: (a.texto ?? '')
            .split('\n')
            .slice(0, g ? 14 : 12)
            .map((l) => l.slice(0, 60)),
        };
      } catch {
        return null;
      }
    },
  );
  return (
    <span class="miniatura" classList={{ grande: p.grande }} aria-hidden="true">
      <Show
        when={d.latest}
        fallback={
          <Show when={p.grande} fallback={<Icone n="conversa" t={18} />}>
            <Gato gato={oficioDe(p.t)?.gato ?? 0} lado={56} />
          </Show>
        }
      >
        {(x) => (
          <Show
            when={x().img}
            fallback={
              <span class="miniatura-texto">
                <For each={x().linhas}>{(l) => <span>{l || ' '}</span>}</For>
              </span>
            }
          >
            <img src={x().img} alt="" />
          </Show>
        )}
      </Show>
    </span>
  );
}
void loja;
