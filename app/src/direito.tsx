// O botao direito, no app inteiro: um lugar so decide o menu. O do navegador nunca aparece.
// Texto e campo ja vem prontos. Quem tem acoes proprias registra com `comMenu`; o `Menu` de uma linha com `data-menu` se registra sozinho.
import { createSignal, onCleanup, onMount, Show } from 'solid-js';
import { comandos, teclaDe } from './comandos';
import { falha, juntaNaMensagem, loja, noGeral } from './loja';
import { abreFora } from './ponte';
import { Itens, menusDaLinha, type ItemMenu, type NomeIcone } from './partes';

/** `ref={comMenu(() => [...])}`: as acoes desta linha tambem no botao direito. */
export const comMenu = (itens: () => ItemMenu[]) => (e: Element) => void menusDaLinha.set(e, itens);
export const copia = (t: string) => void navigator.clipboard.writeText(t).catch(falha);

const fio: ItemMenu = { nome: '', titulo: true, faz: () => {} };
const EDITA = 'textarea, input:not([type=checkbox], [type=radio], [type=range], [type=color], [type=file]), [contenteditable=true]';

const doCampo = (c: HTMLElement): ItemMenu[] => {
  const campo = c instanceof HTMLInputElement || c instanceof HTMLTextAreaElement ? c : null,
    escolhido = campo ? campo.selectionStart !== campo.selectionEnd : !getSelection()?.isCollapsed,
    faz = (f: string) => () => {
      c.focus();
      document.execCommand(f);
    };
  return [
    { nome: 'Recortar', atalho: 'Ctrl+X', desligado: !escolhido, faz: faz('cut') },
    { nome: 'Copiar', atalho: 'Ctrl+C', desligado: !escolhido, faz: faz('copy') },
    {
      nome: 'Colar',
      atalho: 'Ctrl+V',
      faz: async () => {
        const t = await navigator.clipboard.readText().catch(() => '');
        c.focus();
        // Entra como se a pessoa tivesse digitado: o desfazer do campo continua valendo.
        if (t) document.execCommand('insertText', false, t);
      },
    },
    { nome: 'Escolher tudo', atalho: 'Ctrl+A', faz: faz('selectAll') },
  ];
};
const doTexto = (t: string): ItemMenu[] => [
  { nome: 'Copiar', icone: 'frente', atalho: 'Ctrl+C', faz: () => copia(t) },
  { nome: 'Juntar à mensagem', icone: 'conversa', faz: () => juntaNaMensagem({ nome: t.replace(/\s+/g, ' ').slice(0, 40), texto: t }) },
];
/** Os botoes de icone que a linha ou o cabecalho ja mostra viram itens, com o mesmo nome. */
const dosBotoes = (e: Element | null, quais: string): ItemMenu[] =>
  [...(e?.querySelectorAll<HTMLButtonElement>(quais) ?? [])]
    .filter((b) => b.getAttribute('aria-label') && !b.hasAttribute('aria-haspopup') && !b.closest('.menu-flut'))
    .map((b) => ({ nome: b.getAttribute('aria-label')!, desligado: b.disabled, faz: () => b.click() }));
const comando = (c: string, nome: string, icone: NomeIcone): ItemMenu =>
  !!comandos[c] && { nome, icone, atalho: teclaDe(c) || undefined, faz: () => comandos[c]() };
/** Em lugar vazio: o que se faz dali, e nada sobre a pagina. */
const doLugar = (): ItemMenu[] => [
  comando('novaConversa', 'Nova conversa', 'conversa'),
  loja.tela === 'projeto' && !noGeral() && comando('novoArquivo', 'Novo arquivo', 'arquivo'),
  loja.tela === 'projeto' && !noGeral() && comando('irParaArquivo', 'Ir para arquivo', 'busca'),
  loja.tela === 'projeto' && comando('terminal', 'Terminal', 'terminal'),
  comando('comandos', 'Todos os comandos', 'lista'),
];

const junta = (...partes: ItemMenu[][]) =>
  partes
    .map((v) => v.filter(Boolean))
    .filter((v) => v.length)
    .flatMap((v, i) => (i ? [fio, ...v] : v));

const itensDe = (alvo: Element): ItemMenu[] => {
  const campo = alvo.closest<HTMLElement>(EDITA);
  if (campo) return doCampo(campo);
  const s = getSelection(),
    texto = s && !s.isCollapsed && s.containsNode(alvo, true) ? s.toString().trim() : '',
    link = alvo.closest<HTMLAnchorElement>('a[href^="http"]')?.href;
  let dono: Element | null = alvo;
  while (dono && !menusDaLinha.has(dono)) dono = dono.parentElement;
  const linha = alvo.closest('.ferr-lin, .conector'),
    /** O menu da tela inteira vale no vazio dela, nao em cima de uma linha. */
    tela = !linha && !!dono?.matches('.ferr'),
    abre = linha?.querySelector<HTMLButtonElement>(':scope > button:first-child');
  const daqui = junta(
    texto ? doTexto(texto) : [],
    link
      ? [
          { nome: 'Abrir no navegador', icone: 'externo', faz: () => void abreFora(link) },
          { nome: 'Copiar endereço', icone: 'frente', faz: () => copia(link) },
        ]
      : [],
    tela ? dosBotoes(dono, '.ferr-cab button') : [],
    dono && (!linha || linha.contains(dono)) ? menusDaLinha.get(dono)!() : [],
    linha ? [...(abre ? [{ nome: 'Abrir', faz: () => abre.click() }] : []), ...dosBotoes(linha, 'button')] : [],
  );
  if (daqui.length) return daqui;
  // Na tela vazia, primeiro o que a tela sabe fazer.
  return junta(dosBotoes(alvo.closest('.ferr, .mesa-lado'), '.ferr-cab button, .abre-com button'), doLugar());
};

export function Direito() {
  const [m, abre] = createSignal<{ x: number; y: number; itens: ItemMenu[]; de: HTMLElement | null } | null>(null);
  onMount(() => {
    // Soltar o botao direito nao clica no que esta embaixo: ha motor que avisa a soltura como clique comum.
    let abriu = false;
    const desce = () => (abriu = false),
      clica = (e: MouseEvent) => {
        if (!abriu || !e.detail) return;
        abriu = false;
        e.preventDefault();
        e.stopPropagation();
      },
      sempre = () => (abriu = true);
    const f = (e: MouseEvent) => {
      // Editor, planilha e arvore ja abriram o deles.
      if (e.defaultPrevented) return;
      e.preventDefault();
      const alvo = e.target as Element;
      // Pela tecla de menu nao ha ponteiro: abre embaixo de quem tem o foco.
      const r = e.clientX || e.clientY ? null : alvo.getBoundingClientRect(),
        itens = alvo.closest('.menu-flut') ? [] : itensDe(alvo);
      abre(null);
      if (itens.length) abre({ x: r ? r.left : e.clientX, y: r ? r.bottom : e.clientY, itens, de: document.activeElement as HTMLElement });
    };
    window.addEventListener('contextmenu', f);
    window.addEventListener('contextmenu', sempre, true);
    window.addEventListener('pointerdown', desce, true);
    window.addEventListener('click', clica, true);
    onCleanup(() => {
      window.removeEventListener('contextmenu', f);
      window.removeEventListener('contextmenu', sempre, true);
      window.removeEventListener('pointerdown', desce, true);
      window.removeEventListener('click', clica, true);
    });
  });
  return (
    <Show when={m()} keyed>
      {(v) => (
        <Itens
          em={() => ({ left: v.x, right: v.x, top: v.y, bottom: v.y })}
          itens={v.itens}
          fecha={(volta) => {
            abre(null);
            if (volta) v.de?.focus();
          }}
        />
      )}
    </Show>
  );
}
