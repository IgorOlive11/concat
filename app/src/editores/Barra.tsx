// Os editores que nao tem motor em Rust usam a mesma linha de cima: desfazer e exportar ao lado do nome do arquivo.
import { onCleanup, Show, useContext, type JSX } from 'solid-js';
import { Portal } from 'solid-js/web';
import { Vaga } from '../abrir';
import { BotaoIcone, Menu, type ItemMenu } from '../partes';
import { loja, muda } from '../loja';
import { Pilula } from './Pilula';

export function Barra(p: {
  d?: { desfaz: () => void; refaz: () => void; podeDesfazer: () => boolean; podeRefazer: () => boolean };
  exporta: ItemMenu[];
  mais?: ItemMenu[];
  /** Com o caminho do arquivo, os botoes vao para a pilula embaixo; sem ele, ficam numa linha em cima. */
  pilula?: string;
  children: JSX.Element;
}) {
  const linha = useContext(Vaga);
  linha.mais(() => p.mais ?? []);
  onCleanup(() => linha.mais(null));
  return (
    <>
      <Show when={linha.onde()}>
        {(onde) => (
          <Portal mount={onde()}>
            <span class="abre-vaga">
              <Show when={p.d}>
                {(d) => (
                  <>
                    <BotaoIcone n="desfaz" nome="Desfazer (Ctrl+Z)" disabled={!d().podeDesfazer()} onClick={d().desfaz} />
                    <BotaoIcone n="refaz" nome="Refazer (Ctrl+Y)" disabled={!d().podeRefazer()} onClick={d().refaz} />
                  </>
                )}
              </Show>
              <Menu nome="Exportar" n="baixa" itens={p.exporta} />
            </span>
          </Portal>
        )}
      </Show>
      <Show
        when={p.pilula}
        fallback={
          <div class="barra-ed" role="toolbar" aria-label="Editor">
            {p.children}
          </div>
        }
      >
        <Pilula nome="Editor" caminho={p.pilula!}>
          {p.children}
        </Pilula>
      </Show>
    </>
  );
}
export function Aviso() {
  return (
    <>
      <Show when={loja.aviso}>
        <div class="aviso-solto" role="status">
          <span class="cheio">{loja.aviso}</span>
          <BotaoIcone n="fecha" nome="Fechar" onClick={() => muda('aviso', '')} />
        </div>
      </Show>
    </>
  );
}
