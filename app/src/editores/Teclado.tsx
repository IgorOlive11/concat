// O campo escondido que recebe o teclado das folhas desenhadas pelo motor: letras, acentos, atalhos, copiar e colar.
import { createSignal } from 'solid-js';
import { falha } from '../loja';
import { paraBase64 } from './midia';
import type { Base, Oficina } from './oficina';

export const focaTeclado = () => document.querySelector<HTMLElement>('.of-teclado')?.focus({ preventScroll: true });
export const [comFoco, poeComFoco] = createSignal(false);
/** O clique na folha nao tira o teclado do campo escondido. */
export const guardaFoco = (ev: MouseEvent) => {
  if (!(ev.target as HTMLElement).closest('input, textarea, select, button, [contenteditable]')) ev.preventDefault();
};
/** Poe no arquivo as imagens que chegaram coladas ou arrastadas. */
export const recebeImagens = async <E extends Base>(o: Oficina<E>, v: Iterable<File>) => {
  for (const f of v)
    if (f.type.startsWith('image/'))
      await o.manda('insert.picture', { data: paraBase64(new Uint8Array(await f.arrayBuffer())), name: f.name });
};
export function Teclado<E extends Base>(p: {
  o: Oficina<E>;
  nome: string;
  /** Tem onde escrever ou o que copiar agora? */
  escreve: () => boolean;
  temTrecho: () => boolean;
  /** Trata a tecla antes do motor. Devolve verdadeiro se ja cuidou dela. */
  antes?: (e: KeyboardEvent, letra: boolean) => boolean;
  /** O motor sabe montar acento e ideograma no lugar; sem isso, o texto entra pronto. */
  compoe?: boolean;
}) {
  let campo!: HTMLTextAreaElement,
    compondo = false;
  const tecla = (ev: KeyboardEvent) => {
    if (compondo || ev.isComposing || ev.key === 'Process' || ev.key === 'Dead') return;
    const ctrl = ev.ctrlKey || ev.metaKey,
      letra = ev.key.length === 1 && (!ctrl || ev.getModifierState('AltGraph'));
    // Copiar, recortar e colar passam pela area de transferencia do sistema.
    if (ctrl && ['c', 'x', 'v'].includes(ev.key.toLowerCase()) && !ev.shiftKey && !ev.altKey) return;
    if (['Shift', 'Control', 'Alt', 'Meta', 'CapsLock', 'AltGraph'].includes(ev.key)) return;
    if (p.antes?.(ev, letra)) {
      ev.preventDefault();
      ev.stopPropagation();
      return;
    }
    if (letra) return;
    ev.preventDefault();
    ev.stopPropagation();
    p.o.gesto({ g: 'tecla', tecla: ev.key, shift: ev.shiftKey, alt: ev.altKey, ctrl });
  };
  const entra = () => {
    if (compondo) return;
    const t = campo.value;
    campo.value = '';
    if (t && p.escreve()) p.o.gesto({ g: 'texto', texto: t });
  };
  const copia = async (ev: ClipboardEvent, qual: 'copy' | 'cut') => {
    ev.preventDefault();
    if (!p.temTrecho()) return;
    const r = await p.o.manda<{ text?: string }>(`edit.${qual}`);
    if (r?.text !== undefined) await navigator.clipboard.writeText(r.text).catch(falha);
  };
  const cola = async (ev: ClipboardEvent) => {
    ev.preventDefault();
    const d = ev.clipboardData!,
      text = d.getData('text/plain').replaceAll('\r\n', '\n'),
      html = d.getData('text/html');
    if (!text && d.files.length) return recebeImagens(p.o, [...d.files]);
    await p.o.manda('edit.paste', text ? { text, ...(html ? { html } : {}) } : {});
  };
  return (
    <textarea
      ref={campo}
      class="of-teclado"
      aria-label={p.nome}
      autocomplete="off"
      spellcheck={false}
      onKeyDown={tecla}
      onInput={entra}
      onCompositionStart={() => (compondo = true)}
      onCompositionUpdate={(ev) => p.compoe && p.o.gesto({ g: 'compoe', texto: ev.data })}
      onCompositionEnd={(ev) => {
        compondo = false;
        campo.value = '';
        if (p.compoe) p.o.gesto({ g: 'compoe', texto: ev.data, pronto: true });
        else if (ev.data) p.o.gesto({ g: 'texto', texto: ev.data });
      }}
      onCopy={(ev) => void copia(ev, 'copy')}
      onCut={(ev) => void copia(ev, 'cut')}
      onPaste={(ev) => void cola(ev)}
      onFocus={() => poeComFoco(true)}
      onBlur={() => poeComFoco(false)}
    />
  );
}
