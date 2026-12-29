// Os botoes do editor na linha do nome do arquivo: desfazer, exportar e o que ele puser. O resto vai para o menu do arquivo.
import { onCleanup, Show, useContext, type JSX } from 'solid-js';
import { Portal } from 'solid-js/web';
import { Vaga } from '../abrir';
import { BotaoIcone, Menu, type ItemMenu } from '../partes';
import type { Base, Oficina } from './oficina';

export function Cabeca<E extends Base>(p: { o: Oficina<E>; exporta: ItemMenu[]; mais?: () => ItemMenu[]; children?: JSX.Element }) {
  const e = () => p.o.e()!,
    linha = useContext(Vaga);
  linha.mais(() => p.mais?.() ?? []);
  onCleanup(() => linha.mais(null));
  return (
    <Show when={linha.onde()}>
      {(onde) => (
        <Portal mount={onde()}>
          <span class="abre-vaga">
            <span class="fraco num" role="status">
              {p.o.ocupado() ? 'Trabalhando' : ''}
            </span>
            <BotaoIcone n="desfaz" nome="Desfazer (Ctrl+Z)" disabled={!e().desfaz} onClick={p.o.desfaz} />
            <BotaoIcone n="refaz" nome="Refazer (Ctrl+Y)" disabled={!e().refaz} onClick={p.o.refaz} />
            {p.children}
            <Menu nome="Exportar" n="baixa" itens={p.exporta} />
          </span>
        </Portal>
      )}
    </Show>
  );
}
