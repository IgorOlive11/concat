// Os botoes do editor na linha do nome do arquivo: estado, desfazer, exportar e a acao principal.
import { Show, type JSX } from 'solid-js';
import { Portal } from 'solid-js/web';
import { vaga } from '../abrir';
import { BotaoIcone, Icone, Menu, type ItemMenu } from '../partes';
import type { Base, Oficina } from './oficina';

export function Cabeca<E extends Base>(p: { o: Oficina<E>; exporta: ItemMenu[]; children?: JSX.Element }) {
  const e = () => p.o.e()!;
  return (
    <Show when={vaga()}>
      {(onde) => (
        <Portal mount={onde()}>
          <span class="abre-vaga">
            <span class="fraco num" role="status">
              {p.o.ocupado() ? 'Trabalhando' : e().sujo ? 'Salvando' : e().desfaz ? 'Salvo' : ''}
            </span>
            <BotaoIcone n="desfaz" nome="Desfazer (Ctrl+Z)" disabled={!e().desfaz} onClick={p.o.desfaz} />
            <BotaoIcone n="refaz" nome="Refazer (Ctrl+Y)" disabled={!e().refaz} onClick={p.o.refaz} />
            <Menu nome="Exportar" classe="comum compacto" itens={p.exporta}>
              <Icone n="baixa" t={16} />
              Exportar
            </Menu>
            {p.children}
          </span>
        </Portal>
      )}
    </Show>
  );
}
