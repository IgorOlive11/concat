// A barra de cima dos editores visuais: desfazer, o que cada um poe no meio e exportar.
import { Show, type JSX } from 'solid-js';
import { BotaoIcone, Icone, Menu, type ItemMenu } from '../partes';
import { loja, muda } from '../loja';

export function Barra(p: {
  d?: { desfaz: () => void; refaz: () => void; podeDesfazer: () => boolean; podeRefazer: () => boolean };
  exporta: ItemMenu[];
  mais?: ItemMenu[];
  children: JSX.Element;
}) {
  return (
    <div class="barra-ed" role="toolbar" aria-label="Editor">
      <Show when={p.d}>
        {(d) => (
          <>
            <BotaoIcone n="desfaz" nome="Desfazer" disabled={!d().podeDesfazer()} onClick={d().desfaz} />
            <BotaoIcone n="refaz" nome="Refazer" disabled={!d().podeRefazer()} onClick={d().refaz} />
          </>
        )}
      </Show>
      {p.children}
      <span class="folga" />
      <Show when={p.mais?.length}>
        <Menu nome="Mais" itens={p.mais!} />
      </Show>
      <Menu nome="Exportar" classe="comum compacto" itens={p.exporta}>
        <Icone n="baixa" />
        <span class="rotulo-ed">Exportar</span>
      </Menu>
    </div>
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
