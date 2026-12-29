// O que a pessoa escreveu enquanto o agente trabalhava. Vai sozinho, na ordem, quando ele termina.
import { For, Show } from 'solid-js';
import { chaveRascunho, loja, mandaAgora, mudaFila, mudaRascunho, rascunho } from './loja';
import { BotaoIcone, Icone } from './partes';

export function Fila(p: { id: string; volta: () => void }) {
  const v = () => loja.filas[p.id] ?? [];
  const tira = (i: number) => mudaFila(p.id, (x) => x.filter((_, j) => j !== i));
  /** Volta para a caixa, junto do que ja estava la. */
  const edita = (i: number) => {
    const m = v()[i];
    tira(i);
    mudaRascunho(
      { texto: [m.texto, rascunho().texto].filter(Boolean).join('\n\n'), anexos: [...m.anexos, ...rascunho().anexos] },
      chaveRascunho(),
    );
    p.volta();
  };
  return (
    <Show when={v().length}>
      <ol class="fila-m" aria-label="Na fila">
        <For each={v()}>
          {(m, i) => (
            <li>
              <Icone n="relogio" t={14} />
              <span class="cheio" title={m.texto}>
                {m.texto || m.anexos.map((a) => a.nome).join(', ')}
              </span>
              <BotaoIcone n="envia" nome="Mandar agora" onClick={() => void mandaAgora(p.id, i())} />
              <BotaoIcone n="lapis" nome="Editar" onClick={() => edita(i())} />
              <BotaoIcone n="fecha" nome="Tirar da fila" onClick={() => tira(i())} />
            </li>
          )}
        </For>
      </ol>
    </Show>
  );
}
