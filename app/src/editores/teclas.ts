// O desfazer dos editores visuais no teclado.
/** Ctrl+Z e Ctrl+Y dentro de um editor visual. Campo de texto com foco cuida do proprio desfazer. */
export const teclaDesfaz = (e: KeyboardEvent, d: { desfaz: () => void; refaz: () => void }) => {
  const a = e.target as HTMLElement;
  if (!(e.ctrlKey || e.metaKey) || a.matches('input:not([type=range]):not([type=color]), textarea, [contenteditable=true]')) return false;
  const k = e.key.toLowerCase();
  if (k !== 'z' && k !== 'y') return false;
  e.preventDefault();
  if (k === 'y' || e.shiftKey) d.refaz();
  else d.desfaz();
  return true;
};
