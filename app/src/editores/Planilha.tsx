// Planilha: Excel, CSV e os formatos antigos. O motor (nucleo/planilha) abre, calcula e grava; esta tela mostra e manda.
import { createEffect, createMemo, createSignal, For, on, onCleanup, onMount, Show } from 'solid-js';
import { chaveSujo, marcaSujo } from '../abas';
import { comandos } from '../comandos';
import { aqui, falha, mexida } from '../loja';
import { Botao, BotaoIcone, encosta, Icone, Itens, Menu, pergunta, type ItemMenu, type NomeIcone } from '../partes';
import { ouve, pede } from '../ponte';
import { teclaDesfaz } from './teclas';
import { Abrindo } from './Abrindo';
import { Barra } from './Barra';
import { Calendario, formatoDeData } from './Calendario';
import { cores, deBase64, paraBase64 } from './midia';
import { exporta, semFim } from './exporta';
import { Zoom } from './Pilula';
import { Grade, letra, nomeCelula, nomeFaixa, type Faixa, type Janela, type Objeto, type Ponto, type Vista } from './Grade';

type Estado = {
  folhas: { nome: string; cor: string | null; oculta: boolean }[];
  atual: number;
  sujo: boolean;
  desfaz: boolean;
  refaz: boolean;
  versao: number;
  soLe: boolean;
  /** As cores do tema do arquivo e as fixas do Excel. */
  paleta: string[];
  resposta?: Record<string, unknown>;
};
type Conteudo = {
  texto: string;
  nota: string | null;
  elo: string | null;
  opcoes: string[] | null;
  formato: string;
  junta: [number, number, number, number] | null;
  estilo: { n: boolean; i: boolean; s: boolean; t: boolean; z: number; h: string | null; w: boolean; c: string | null; f: string | null };
};
type Resumo = { cheias: number; numeros: number; soma: number; media: number | null; min: number; max: number };

const FORMATOS: [string, Record<string, string>][] = [
  ['Automático', { format: 'General' }],
  ['Número', { code: '#,##0.00' }],
  ['Moeda', { code: '"R$" #,##0.00' }],
  ['Porcentagem', { code: '0.00%' }],
  ['Data', { code: 'dd/mm/yyyy' }],
  ['Data e hora', { code: 'dd/mm/yyyy hh:mm' }],
  ['Hora', { code: 'hh:mm' }],
  ['Texto', { format: 'Text' }],
];
const BORDAS: [string, string][] = [
  ['Todas', 'all'],
  ['Em volta', 'outside'],
  ['Em volta, grossa', 'thickOutside'],
  ['Embaixo', 'bottom'],
  ['Em cima', 'top'],
  ['À esquerda', 'left'],
  ['À direita', 'right'],
  ['Nenhuma', 'none'],
];
const GRAFICOS: [string, string, string?][] = [
  ['Colunas', 'column'],
  ['Colunas empilhadas', 'column', 'stacked'],
  ['Barras', 'bar'],
  ['Linhas', 'line'],
  ['Área', 'area'],
  ['Pizza', 'pie'],
  ['Rosca', 'doughnut'],
  ['Dispersão', 'scatter'],
];
const numero = (x: number) => x.toLocaleString('pt-BR', { maximumFractionDigits: 2 });

/** Cor de letra ou de fundo: as do tema da pessoa e mais uma qualquer. */
function Tinta(p: { n: NomeIcone; nome: string; valor: string | null; paleta: string[]; escolhe: (c: string | null) => void }) {
  const [aberta, abre] = createSignal(false);
  let botao!: HTMLButtonElement;
  const usa = (c: string | null) => {
    abre(false);
    p.escolhe(c);
  };
  return (
    <>
      <button
        ref={botao}
        type="button"
        class="icone-btn tinta"
        aria-label={p.nome}
        title={p.nome}
        aria-expanded={aberta()}
        style={{ '--tinta': p.valor ?? 'transparent' }}
        onClick={() => abre(!aberta())}
      >
        <Icone n={p.n} />
      </button>
      <Show when={aberta()}>
        <Solta em={() => botao.getBoundingClientRect()} fecha={() => abre(false)} classe="tintas">
          <For each={p.paleta}>
            {(c) => (
              <button
                type="button"
                class="amostra"
                aria-label={c}
                aria-pressed={p.valor === c}
                style={{ background: c }}
                onClick={() => usa(c)}
              />
            )}
          </For>
          <button type="button" class="amostra nenhuma" aria-label="Sem cor" title="Sem cor" onClick={() => usa(null)} />
          <input
            type="color"
            aria-label="Outra cor"
            value={p.valor?.slice(0, 7) ?? cores().realce}
            onChange={(e) => usa(e.currentTarget.value)}
          />
        </Solta>
      </Show>
    </>
  );
}
/** Uma caixa solta por cima de tudo, que fecha com Esc ou clicando fora. */
function Solta(p: {
  em: () => DOMRect;
  fecha: () => void;
  classe: string;
  /** Quem escreve na celula continua com o teclado. */
  semFoco?: boolean;
  children: import('solid-js').JSX.Element;
}) {
  let caixa!: HTMLDivElement;
  onMount(() => {
    caixa.showPopover();
    encosta(caixa, p.em());
    // A celula ganha o foco logo depois, e a grade rola se ela estava cortada.
    if (p.semFoco) queueMicrotask(() => encosta(caixa, p.em()));
    else (caixa.querySelector<HTMLElement>('[tabindex="0"]') ?? caixa.querySelector<HTMLElement>('input, button'))?.focus();
    const fora = (e: Event) => {
      if (!caixa.contains(e.target as Node)) p.fecha();
    };
    const t = setTimeout(() => addEventListener('pointerdown', fora, true));
    addEventListener('wheel', fora, { capture: true, passive: true });
    onCleanup(() => {
      clearTimeout(t);
      removeEventListener('pointerdown', fora, true);
      removeEventListener('wheel', fora, true);
    });
  });
  return (
    <div
      class={`menu-flut ${p.classe}`}
      popover="manual"
      ref={caixa}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Escape') p.fecha();
      }}
    >
      {p.children}
    </div>
  );
}
/** Marcar os valores que ficam numa coluna. */
function Filtro(p: {
  em: DOMRect;
  valores: [string, boolean][];
  aplica: (v: string[] | null) => void;
  ordena: (d: 1 | -1) => void;
  fecha: () => void;
}) {
  const [busca, poe] = createSignal(''),
    [fora, tira] = createSignal(new Set(p.valores.filter((v) => !v[1]).map((v) => v[0])));
  const vistos = createMemo(() => p.valores.filter((v) => v[0].toLowerCase().includes(busca().toLowerCase())).slice(0, 300));
  const alterna = (v: string[], fica: boolean) =>
    tira((s) => {
      const n = new Set(s);
      for (const x of v)
        if (fica) n.delete(x);
        else n.add(x);
      return n;
    });
  return (
    <Solta em={() => p.em} fecha={p.fecha} classe="filtro-pl">
      <input value={busca()} onInput={(e) => poe(e.currentTarget.value)} aria-label="Buscar valor" placeholder="Buscar" />
      <div class="filtro-ordem">
        <Botao compacto onClick={() => p.ordena(1)}>
          A a Z
        </Botao>
        <Botao compacto onClick={() => p.ordena(-1)}>
          Z a A
        </Botao>
      </div>
      <div class="filtro-lista">
        <label>
          <input
            type="checkbox"
            checked={vistos().every((v) => !fora().has(v[0]))}
            onChange={(e) =>
              alterna(
                vistos().map((v) => v[0]),
                e.currentTarget.checked,
              )
            }
          />
          <span>Todos</span>
        </label>
        <For each={vistos()}>
          {(v) => (
            <label>
              <input type="checkbox" checked={!fora().has(v[0])} onChange={(e) => alterna([v[0]], e.currentTarget.checked)} />
              <span class="cheio">{v[0] || 'Vazias'}</span>
            </label>
          )}
        </For>
      </div>
      <div class="acoes">
        <Botao compacto onClick={() => p.aplica(null)}>
          Limpar
        </Botao>
        <Botao
          compacto
          principal
          disabled={fora().size === p.valores.length}
          onClick={() => p.aplica(p.valores.map((v) => v[0]).filter((v) => !fora().has(v)))}
        >
          Filtrar
        </Botao>
      </div>
    </Solta>
  );
}

export default function Planilha(p: { caminho: string }) {
  const projeto = aqui(),
    chave = chaveSujo(p.caminho, projeto);
  const fala = <T,>(faz: string, args: Record<string, unknown> = {}) =>
    pede<T>('planilha', { projeto, caminho: p.caminho, pedido: { faz, ...args } });
  const [estado, poeEstado] = createSignal<Estado | null>(null),
    [falhou, poeFalhou] = createSignal(''),
    [vista, poeVista] = createSignal<Vista | null>(null),
    [objetos, poeObjetos] = createSignal<Objeto[]>([]),
    [sel, poeSel] = createSignal<{ a: Ponto; b: Ponto }>({ a: { l: 0, c: 0 }, b: { l: 0, c: 0 } }),
    [celula, poeCelula] = createSignal<Conteudo | null>(null),
    [resumo, poeResumo] = createSignal<Resumo | null>(null),
    [editando, edita] = createSignal<string | null>(null),
    [objeto, escolheObjeto] = createSignal(''),
    [menu, abreMenu] = createSignal<{ r: { left: number; right: number; top: number; bottom: number }; itens: ItemMenu[] } | null>(null),
    [filtro, abreFiltro] = createSignal<{ em: DOMRect; coluna: string; valores: [string, boolean][] } | null>(null),
    [procura, abreProcura] = createSignal(false),
    [zoom, mudaZoom] = createSignal(1),
    [calendario, abreCalendario] = createSignal<(() => DOMRect) | null>(null),
    [dispensado, dispensa] = createSignal(false);
  const poeZoom = (z: number) => mudaZoom(Math.max(0.25, Math.min(4, z)));
  /** De dez em dez, sempre num numero redondo. */
  const passoZoom = (d: 1 | -1) => poeZoom((d > 0 ? Math.floor(zoom() * 10 + 1.001) : Math.ceil(zoom() * 10 - 1.001)) / 10);
  let grade: { foca: () => void; mostra: (q: Ponto) => void; pagina: () => number } | undefined;
  const nome = semFim(p.caminho);
  const faixa = createMemo<Faixa>(() => {
    const { a, b } = sel();
    return { l0: Math.min(a.l, b.l), c0: Math.min(a.c, b.c), l1: Math.max(a.l, b.l), c1: Math.max(a.c, b.c) };
  });
  const una = () => faixa().l0 === faixa().l1 && faixa().c0 === faixa().c1;

  // ---- o que o motor conta para a tela
  let janela: Omit<Janela, 'tem'> | null = null,
    objetosDe = 0,
    vez = 0,
    viva = true;
  onCleanup(() => (viva = false));
  const ve = async (j = janela) => {
    if (!j) return;
    janela = j;
    const n = ++vez;
    try {
      const v = await fala<Vista>('ver', { janela: { ...j, tem: objetosDe } });
      // So a resposta mais nova vale: rolando depressa, as do meio do caminho chegam fora de hora.
      if (!viva || n !== vez) return;
      if (v.objetos) {
        objetosDe = v.versao;
        poeObjetos(v.objetos);
      }
      poeVista(v);
    } catch (e) {
      falha(e);
    }
  };
  let vezC = 0;
  const olha = async () => {
    const n = ++vezC,
      { l, c } = sel().a;
    try {
      const [x, r] = await Promise.all([fala<Conteudo>('celula', { l, c }), una() ? null : fala<Resumo>('resumo', { em: faixa() })]);
      if (!viva || n !== vezC) return;
      poeCelula(x);
      poeResumo(r);
    } catch (e) {
      falha(e);
    }
  };
  createEffect(on(sel, () => estado() && void olha(), { defer: true }));
  const recebe = (e: Estado) => {
    const trocou = estado()?.atual !== e.atual;
    poeEstado(e);
    marcaSujo(chave, e.sujo);
    if (trocou) {
      objetosDe = 0;
      poeObjetos([]);
      escolheObjeto('');
    }
  };
  let fila = Promise.resolve<unknown>(undefined);
  /** Uma mudanca de cada vez, na ordem em que a pessoa fez. */
  const muda = (faz: string, args: Record<string, unknown>) => {
    const r = fila.then(async () => {
      try {
        const e = await fala<Estado>(faz, args);
        if (viva) {
          recebe(e);
          await Promise.all([ve(), olha()]);
        }
        return e;
      } catch (x) {
        falha(x);
        return null;
      }
    });
    fila = r;
    return r;
  };
  const manda = (comando: string, params: Record<string, unknown> = {}, em: Faixa | null = faixa()) =>
    muda('comando', { comando, params, em });
  const abre = async (deNovo = false) => {
    try {
      poeFalhou('');
      const e = await fala<Estado>('abrir', { deNovo });
      if (!viva) return;
      recebe(e);
      objetosDe = 0;
      await Promise.all([ve(), olha()]);
    } catch (e) {
      if (estado()) falha(e);
      else poeFalhou(String(e));
    }
  };
  void abre();

  // ---- salvar, desfazer e o que muda por fora
  let meu = false;
  const salvar = async () => {
    if (editando() !== null) confirma(0, 0);
    await fila;
    if (!estado()?.sujo) return;
    if (estado()!.soLe) return void exporta(`${nome}.xlsx`, bytes('xlsx'), p.caminho);
    meu = true;
    await muda('salvar', {});
    setTimeout(() => (meu = false), 1500);
  };
  const manda2 = () => void salvar();
  comandos.salvar = manda2;
  onCleanup(() => {
    if (comandos.salvar === manda2) delete comandos.salvar;
    // Mudanca nao salva continua no motor: voltar para a aba encontra tudo como estava.
    if (!estado()?.sujo) void fala('fechar').catch(() => {});
  });
  const bytes = (fim: string) => async () => deBase64(await fala<string>('exportar', { nome: `${nome}.${fim}` }));
  const d = {
    desfaz: () => void manda('edit.undo', {}, null),
    refaz: () => void manda('edit.redo', {}, null),
    podeDesfazer: () => !!estado()?.desfaz,
    podeRefazer: () => !!estado()?.refaz,
  };
  createEffect(
    on(
      mexida,
      async (m) => {
        if (m.projeto !== projeto || !m.caminhos.includes(p.caminho) || meu) return;
        if (
          !estado()?.sujo ||
          (await pergunta({
            titulo: 'O arquivo mudou no disco',
            texto: `Alguém gravou ${p.caminho} enquanto você editava.`,
            sim: 'Ler o novo',
          })) !== null
        )
          await abre(true);
      },
      { defer: true },
    ),
  );
  onMount(() => {
    // O agente mexeu nesta planilha: a tela acompanha.
    const solta = ouve<{ projeto: string; caminho: string }>('planilha', (e) => {
      if (e.projeto === projeto && e.caminho === p.caminho) {
        meu = true;
        setTimeout(() => (meu = false), 1500);
        void abre();
      }
    });
    onCleanup(() => void solta.then((f) => f()));
    const tecla = (e: KeyboardEvent) => {
      if (editando() === null) teclaDesfaz(e, d);
    };
    addEventListener('keydown', tecla);
    onCleanup(() => removeEventListener('keydown', tecla));
  });

  // ---- andar e escrever
  const vai = (l: number, c: number, estende = false) => {
    const t = vista();
    const q = { l: Math.max(0, Math.min((t?.nL ?? 1e6) - 1, l)), c: Math.max(0, Math.min((t?.nC ?? 1e4) - 1, c)) };
    poeSel((s) => (estende ? { a: s.a, b: q } : { a: q, b: q }));
    grade?.mostra(q);
  };
  /** Linha escondida pelo filtro nao conta. */
  const vizinha = (eixo: 'linhas' | 'colunas', i: number, passo: number) => {
    const v = vista()?.[eixo] ?? [],
      k = v.findIndex((x) => x[0] === i);
    return k < 0 ? i + passo : (v[k + passo]?.[0] ?? Math.max(0, i + passo));
  };
  const confirma = (dl: number, dc: number) => {
    const t = editando(),
      { a } = sel();
    edita(null);
    if (t !== null && t !== celula()?.texto) void muda('escreve', { l: a.l, c: a.c, texto: t });
    if (dl || dc) vai(dl ? vizinha('linhas', a.l, dl) : a.l, dc ? vizinha('colunas', a.c, dc) : a.c);
    grade?.foca();
  };
  // Celula de data: a conta fica de fora, para o calendario nao apagar a formula.
  const ehData = () => !!celula() && formatoDeData(celula()!.formato) && !(editando() ?? celula()!.texto).startsWith('=');
  let secao!: HTMLElement;
  createEffect(on([editando, sel], () => (abreCalendario(null), editando() === null && dispensa(false)), { defer: true }));
  /** Escrevendo na celula ele abre sozinho, embaixo dela. Fora disso, abre pelo botao ou com Alt e seta. */
  const naCelula = () => secao.querySelector('.cel-ed-caixa')!.getBoundingClientRect();
  const lugarDoCalendario = createMemo(() => {
    if (!ehData()) return null;
    return editando() !== null && !dispensado() ? naCelula : calendario();
  });
  const fechaCalendario = () => {
    abreCalendario(null);
    if (editando() !== null) dispensa(true);
  };
  const usaData = (t: string) => {
    const { l, c } = sel().a;
    abreCalendario(null);
    edita(null);
    void muda('escreve', { l, c, texto: t });
    grade?.foca();
  };
  const comeca = () => {
    if (!estado()) return;
    edita(celula()?.texto ?? '');
  };
  const teclas = (e: KeyboardEvent) => {
    if (editando() !== null) return;
    const ctrl = e.ctrlKey || e.metaKey,
      { a, b } = sel(),
      k = e.key,
      de = e.shiftKey ? b : a,
      baixa = k.toLowerCase();
    const seta = ({ ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] } as Record<string, [number, number]>)[k];
    if (objeto() && (k === 'Delete' || k === 'Backspace')) apagaObjeto();
    else if (k === 'ArrowDown' && e.altKey && ehData()) {
      const r = [...secao.querySelectorAll('.sel-ed .funil')].map((x) => x.getBoundingClientRect());
      if (r[0]) abreCalendario(() => () => r[0]);
    } else if (seta && ctrl)
      void fala<[number, number]>('pula', { l: de.l, c: de.c, dl: seta[0], dc: seta[1] })
        .then(([l, c]) => vai(l, c, e.shiftKey))
        .catch(falha);
    else if (seta) vai(seta[0] ? vizinha('linhas', de.l, seta[0]) : de.l, seta[1] ? vizinha('colunas', de.c, seta[1]) : de.c, e.shiftKey);
    else if (k === 'Tab') vai(a.l, vizinha('colunas', a.c, e.shiftKey ? -1 : 1));
    else if (k === 'Enter') vai(vizinha('linhas', a.l, e.shiftKey ? -1 : 1), a.c);
    else if (k === 'F2') comeca();
    else if (k === 'Delete' || k === 'Backspace') void manda('edit.clearContents');
    else if (k === 'PageDown' || k === 'PageUp') vai(de.l + (k === 'PageDown' ? 1 : -1) * (grade?.pagina() ?? 20), de.c, e.shiftKey);
    else if (k === 'Home') vai(ctrl ? 0 : de.l, 0, e.shiftKey);
    else if (k === 'End') vai(ctrl ? (vista()?.usada[0] ?? 1) - 1 : de.l, (vista()?.usada[1] ?? 1) - 1, e.shiftKey);
    else if (ctrl && baixa === 'a') poeSel({ a: { l: 0, c: 0 }, b: { l: (vista()?.usada[0] ?? 1) - 1, c: (vista()?.usada[1] ?? 1) - 1 } });
    else if (ctrl && baixa === 'b') void manda('home.bold');
    else if (ctrl && baixa === 'i') void manda('home.italic');
    else if (ctrl && baixa === 'u') void manda('home.underline');
    else if (ctrl && baixa === 'd') void manda('edit.fillDown');
    else if (ctrl && baixa === 'r') void manda('edit.fillRight');
    else if (ctrl && (baixa === 'f' || baixa === 'h')) abreProcura(true);
    else if (ctrl && (k === '=' || k === '+')) passoZoom(1);
    else if (ctrl && k === '-') passoZoom(-1);
    else if (ctrl && k === '0') poeZoom(1);
    else if (ctrl && k === ' ') poeSel({ a: { l: 0, c: a.c }, b: { l: 1048575, c: b.c } });
    else if (e.shiftKey && k === ' ') poeSel({ a: { l: a.l, c: 0 }, b: { l: b.l, c: 16383 } });
    else if (!ctrl && !e.altKey && k.length === 1) edita(k);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
  // Copiar guarda o texto para fora e a celula inteira no motor: colar aqui leva formula e formato junto.
  let copiado = '';
  const copia = (e: ClipboardEvent, tira: boolean) => {
    if (editando() !== null) return;
    e.preventDefault();
    const f = faixa(),
      v = vista();
    const visivel = new Map((v?.celulas ?? []).map((c) => [`${c[0]}:${c[1]}`, c[2]]));
    const cabe = !!v && f.l1 <= v.linhas.at(-1)![0] && f.c1 <= v.colunas.at(-1)![0] && f.l0 >= v.linhas[0][0] && f.c0 >= v.colunas[0][0];
    const junta = (q: string[][]) =>
      q.map((r) => r.map((t) => (/[\t\n"]/.test(t) ? `"${t.replaceAll('"', '""')}"` : t)).join('\t')).join('\n');
    if (cabe) {
      copiado = junta(
        Array.from({ length: f.l1 - f.l0 + 1 }, (_, l) =>
          Array.from({ length: f.c1 - f.c0 + 1 }, (_, c) => visivel.get(`${f.l0 + l}:${f.c0 + c}`) ?? ''),
        ),
      );
      e.clipboardData!.setData('text/plain', copiado);
    } else
      // Maior que a tela: o motor conta o resto.
      void fala<string[][]>('textos', { em: f })
        .then((q) => navigator.clipboard.writeText((copiado = junta(q))))
        .catch(falha);
    void manda(tira ? 'edit.cut' : 'edit.copy');
  };
  const cola = (e: ClipboardEvent) => {
    if (editando() !== null) return;
    const t = (e.clipboardData?.getData('text/plain') ?? '').replaceAll('\r\n', '\n');
    if (!t) return;
    e.preventDefault();
    const { l0, c0 } = faixa();
    if (t === copiado) return void manda('edit.paste');
    const q = quadroDe(t.replace(/\n$/, ''));
    void muda('cola', { l: l0, c: c0, quadro: q }).then(() =>
      poeSel({ a: { l: l0, c: c0 }, b: { l: l0 + q.length - 1, c: c0 + Math.max(...q.map((r) => r.length)) - 1 } }),
    );
  };

  // ---- menus
  const linhasDe = () => `${faixa().l0 + 1}:${Math.min(faixa().l1, 1048574) + 1}`,
    colunasDe = () => `${letra(faixa().c0)}:${letra(faixa().c1)}`;
  const nota = async () => {
    const t = await pergunta({
      titulo: `Nota em ${nomeCelula(sel().a.l, sel().a.c)}`,
      campo: 'Nota',
      valor: celula()?.nota ?? '',
      sim: 'Salvar',
    });
    const cell = nomeCelula(sel().a.l, sel().a.c);
    if (t === null) return;
    if (celula()?.nota) await manda('review.deleteComment', { cell }, null);
    if (t.trim()) await manda('review.newNote', { cell, text: t.trim() }, null);
  };
  const elo = async () => {
    const t = await pergunta({ titulo: 'Link', campo: 'https://', valor: celula()?.elo ?? '', sim: 'Salvar' });
    if (t === null) return;
    await manda('insert.link', { cell: nomeCelula(sel().a.l, sel().a.c), ...(t.trim() ? { target: t.trim() } : { remove: true }) }, null);
  };
  const lista = async () => {
    const t = await pergunta({ titulo: 'Lista de opções', texto: nomeFaixa(faixa()), campo: 'Sim, Não, Talvez', sim: 'Criar' });
    if (t === null) return;
    const v = t
      .split(/[;,]/)
      .map((x) => x.trim())
      .filter(Boolean);
    await manda('data.validation', v.length ? { type: 'list', formula1: v.join(',') } : { type: 'any' });
  };
  const realca = async (tipo: 'maior' | 'menor' | 'texto') => {
    const t = await pergunta({
      titulo: tipo === 'texto' ? 'Realçar o que contém' : tipo === 'maior' ? 'Realçar maiores que' : 'Realçar menores que',
      campo: tipo === 'texto' ? 'Texto' : 'Valor',
      sim: 'Realçar',
    });
    if (!t?.trim()) return;
    const style = 'ruim',
      v = t
        .trim()
        .replace(/\.(?=\d{3})/g, '')
        .replace(',', '.');
    await manda('home.conditionalFormat', {
      rule:
        tipo === 'texto'
          ? { type: 'containsText', text: t.trim(), style }
          : { type: 'cellIs', operator: tipo === 'maior' ? 'greater' : 'less', formula1: v, style },
    });
  };
  const condicional = (): ItemMenu[] => [
    { nome: 'Maiores que', faz: () => void realca('maior') },
    { nome: 'Menores que', faz: () => void realca('menor') },
    { nome: 'Que contém um texto', faz: () => void realca('texto') },
    {
      nome: 'Repetidos',
      faz: () => void manda('home.conditionalFormat', { rule: { type: 'duplicate', style: 'atencao' } }),
    },
    { nome: 'Barras de dados', faz: () => void manda('home.conditionalFormat', { rule: { type: 'dataBar' } }) },
    {
      nome: 'Escala de cor',
      faz: () => void manda('home.conditionalFormat', { rule: { type: 'colorScale' } }),
    },
    { nome: 'Limpar daqui', icone: 'fecha', quente: true, faz: () => void manda('home.clearRules', { range: nomeFaixa(faixa()) }) },
  ];
  const insere = (tipo: string, subtype?: string) => manda('insert.chart', { type: tipo, ...(subtype && { subtype }) });
  const foto = async (f: File) => {
    const b = new Uint8Array(await f.arrayBuffer());
    await manda('insert.picture', { base64: paraBase64(b), mime: f.type, at: nomeCelula(sel().a.l, sel().a.c) }, null);
  };
  let campoFoto!: HTMLInputElement;
  const [queObjeto, qualObjeto] = [() => objeto().split(':')[0], () => +objeto().split(':')[1]];
  const apagaObjeto = () => {
    const x = { kind: queObjeto(), id: qualObjeto() };
    escolheObjeto('');
    void manda('object.delete', x, null);
  };
  const itensDe = (em: 'celula' | 'linha' | 'coluna' | 'objeto'): ItemMenu[] => {
    if (em === 'objeto') {
      const g = queObjeto() === 'chart',
        chart = qualObjeto();
      return [
        g && {
          nome: 'Título do gráfico',
          icone: 'texto',
          faz: () =>
            void pergunta({ titulo: 'Título do gráfico', campo: 'Título', sim: 'Usar' }).then((t) =>
              t !== null ? manda('chart.set', { chart, title: t }, null) : null,
            ),
        },
        ...(g
          ? GRAFICOS.map(([nome, type, subtype]) => ({
              nome,
              faz: () => void manda('chart.changeType', { chart, type, ...(subtype && { subtype }) }, null),
            }))
          : []),
        { nome: 'Apagar', icone: 'lixo', quente: true, faz: apagaObjeto },
      ];
    }
    const l = em !== 'coluna' && [
        { nome: 'Linha acima', faz: () => void manda('home.insertRows', { rows: linhasDe() }) },
        { nome: 'Linha abaixo', faz: () => void manda('home.insertRows', { rows: `${faixa().l1 + 2}:${faixa().l1 + 2}` }) },
        { nome: 'Esconder linhas', faz: () => void manda('home.hideRows', { rows: linhasDe() }) },
        { nome: 'Apagar linhas', quente: true, faz: () => void manda('home.deleteRows', { rows: linhasDe() }) },
      ],
      c = em !== 'linha' && [
        { nome: 'Coluna à esquerda', faz: () => void manda('home.insertColumns', { cols: colunasDe() }) },
        {
          nome: 'Coluna à direita',
          faz: () => void manda('home.insertColumns', { cols: `${letra(faixa().c1 + 1)}:${letra(faixa().c1 + 1)}` }),
        },
        { nome: 'Ajustar largura', faz: () => void manda('home.autofitColumnWidth', { cols: colunasDe() }) },
        { nome: 'Esconder colunas', faz: () => void manda('home.hideColumns', { cols: colunasDe() }) },
        { nome: 'Apagar colunas', quente: true, faz: () => void manda('home.deleteColumns', { cols: colunasDe() }) },
      ];
    return [
      ...(l || []),
      ...(c || []),
      em === 'celula' && { nome: celula()?.nota ? 'Editar nota' : 'Nota', icone: 'texto', faz: () => void nota() },
      em === 'celula' && { nome: 'Link', icone: 'elo', faz: () => void elo() },
      em === 'linha' && { nome: 'Mostrar escondidas', faz: () => void manda('home.unhideRows', { rows: linhasDe() }) },
      em === 'coluna' && { nome: 'Mostrar escondidas', faz: () => void manda('home.unhideColumns', { cols: colunasDe() }) },
    ];
  };
  const resto = (): ItemMenu[] => [
    { nome: 'Formato de tabela', icone: 'tabela', faz: () => void manda('insert.table') },
    { nome: 'Lista de opções', icone: 'lista', faz: () => void lista() },
    { nome: 'Tirar repetidos', faz: () => void manda('data.removeDuplicates') },
    { nome: 'Imagem', icone: 'imagem', faz: () => campoFoto.click() },
    {
      nome: 'Congelar até esta célula',
      faz: () => void manda('view.freezePanes', { cell: nomeCelula(sel().a.l, sel().a.c) }, null),
    },
    { nome: 'Congelar primeira linha', faz: () => void manda('view.freezeTopRow', {}, null) },
    { nome: 'Congelar primeira coluna', faz: () => void manda('view.freezeFirstColumn', {}, null) },
    !!(vista()?.preso.l || vista()?.preso.c) && { nome: 'Descongelar', faz: () => void manda('view.unfreezePanes', {}, null) },
    {
      nome: vista()?.grade ? 'Esconder linhas de grade' : 'Mostrar linhas de grade',
      faz: () => void manda('view.gridlines', { on: !vista()?.grade }, null),
    },
    { nome: 'Limpar formato', faz: () => void manda('edit.clearFormats') },
  ];
  const ordena = (d: 1 | -1, c = sel().a.c) =>
    manda(
      d === 1 ? 'data.sortAscending' : 'data.sortDescending',
      { column: letra(c) },
      una() ? { l0: sel().a.l, c0: c, l1: sel().a.l, c1: c } : faixa(),
    );
  const pedeFiltro = async (l: number, c: number, em: DOMRect) => {
    try {
      const r = await fala<{ coluna: string; valores: [string, boolean][] }>('filtro', { l, c });
      abreFiltro({ em, ...r });
    } catch (e) {
      falha(e);
    }
  };
  const folhas = () => (estado()?.folhas ?? []).map((f, i) => ({ ...f, i })).filter((f) => !f.oculta);
  const itensFolha = (i: number): ItemMenu[] => {
    const f = estado()!.folhas[i],
      ocultas = estado()!.folhas.filter((x) => x.oculta);
    return [
      {
        nome: 'Renomear',
        icone: 'lapis',
        faz: () =>
          void pergunta({ titulo: 'Nome da folha', campo: 'Nome', valor: f.nome, sim: 'Salvar' }).then((n) =>
            n?.trim() ? manda('sheet.rename', { sheet: i, name: n.trim() }, null) : null,
          ),
      },
      { nome: 'Duplicar', faz: () => void manda('sheet.move', { sheet: i, to: i + 1, copy: true }, null) },
      { nome: 'Mover para a esquerda', desligado: !i, faz: () => void manda('sheet.move', { sheet: i, to: i - 1 }, null) },
      { nome: 'Esconder', desligado: folhas().length < 2, faz: () => void manda('sheet.hide', { sheet: i }, null) },
      ...ocultas.map((x) => ({ nome: `Mostrar ${x.nome}`, faz: () => void manda('sheet.unhide', { sheet: x.nome }, null) })),
      {
        nome: 'Apagar',
        icone: 'lixo',
        quente: true,
        desligado: folhas().length < 2,
        faz: () =>
          void pergunta({ titulo: `Apagar a folha “${f.nome}”?`, sim: 'Apagar' }).then((r) =>
            r !== null ? manda('home.deleteSheet', { sheet: i }, null) : null,
          ),
      },
    ];
  };
  const e = () => celula()?.estilo;
  const Letra = (q: { t: string; nome: string; on?: boolean; c: string; estilo: string }) => (
    <button
      type="button"
      class={`icone-btn ${q.estilo}`}
      aria-label={q.nome}
      title={q.nome}
      aria-pressed={!!q.on}
      onClick={() => void manda(q.c)}
    >
      {q.t}
    </button>
  );
  const campo = (onde: 'barra' | 'celula') => (
    <Escreve
      onde={onde}
      nome={nomeCelula(sel().a.l, sel().a.c)}
      valor={editando() ?? celula()?.texto ?? ''}
      funcoes={funcoes}
      edita={edita}
      confirma={confirma}
      desiste={() => {
        edita(null);
        grade?.foca();
      }}
    />
  );
  let nomes: Promise<string[]> | undefined;
  const funcoes = () => (nomes ??= fala<string[]>('funcoes'));

  return (
    <Show when={estado()} fallback={<Abrindo caminho={p.caminho} erro={falhou()} deNovo={() => void abre()} />}>
      <section class="editor-v planilha" ref={secao}>
        <Barra
          d={d}
          exporta={[
            { nome: 'Excel', faz: () => void exporta(`${nome}.xlsx`, bytes('xlsx'), p.caminho) },
            { nome: 'CSV', faz: () => void exporta(`${nome}.csv`, bytes('csv'), p.caminho) },
            { nome: 'PDF', faz: () => void exporta(`${nome}.pdf`, bytes('pdf'), p.caminho) },
          ]}
          mais={resto()}
        >
          <Letra t="N" nome="Negrito (Ctrl+B)" c="home.bold" on={e()?.n} estilo="negrito" />
          <Letra t="I" nome="Itálico (Ctrl+I)" c="home.italic" on={e()?.i} estilo="italico" />
          <Letra t="S" nome="Sublinhado (Ctrl+U)" c="home.underline" on={e()?.s} estilo="sublinhado" />
          <label class="corpo-ed" title="Tamanho da letra">
            <input
              type="number"
              min="6"
              max="96"
              aria-label="Tamanho da letra"
              value={e()?.z ?? 11}
              onChange={(x) => +x.currentTarget.value >= 1 && void manda('home.fontSize', { size: +x.currentTarget.value })}
            />
          </label>
          <Tinta
            n="texto"
            nome="Cor da letra"
            paleta={estado()!.paleta}
            valor={e()?.c ?? null}
            escolhe={(c) => void manda('home.fontColor', { color: c ?? 'auto' })}
          />
          <Tinta
            n="balde"
            nome="Cor do fundo"
            paleta={estado()!.paleta}
            valor={e()?.f ?? null}
            escolhe={(c) => void manda('home.fillColor', { color: c ?? 'none' })}
          />
          <Menu
            nome="Bordas"
            n="borda"
            itens={BORDAS.map(([nome, preset]) => ({ nome, faz: () => void manda('home.borders', { preset }) }))}
          />
          <Menu
            nome="Alinhar"
            n="alinha"
            itens={[
              { nome: 'À esquerda', certo: e()?.h === 'left', faz: () => void manda('home.alignLeft') },
              { nome: 'No centro', certo: e()?.h === 'center', faz: () => void manda('home.alignCenter') },
              { nome: 'À direita', certo: e()?.h === 'right', faz: () => void manda('home.alignRight') },
              { nome: 'No meio da altura', faz: () => void manda('home.alignMiddle') },
              { nome: 'Quebrar texto', certo: !!e()?.w, faz: () => void manda('home.wrapText', { on: !e()?.w }) },
              celula()?.junta
                ? { nome: 'Separar células', faz: () => void manda('home.unmergeCells') }
                : { nome: 'Mesclar e centralizar', desligado: una(), faz: () => void manda('home.mergeCenter') },
            ]}
          />
          <Menu
            nome="Formato do número"
            n="numero"
            itens={[
              ...FORMATOS.map(([nome, x]) => ({
                nome,
                certo: celula()?.formato === (x.code ?? (x.format === 'Text' ? '@' : x.format)),
                faz: () => void manda('home.numberFormat', x),
              })),
              { nome: 'Mais casas', faz: () => void manda('home.increaseDecimal') },
              { nome: 'Menos casas', faz: () => void manda('home.decreaseDecimal') },
            ]}
          />
          <BotaoIcone n="soma" nome="Somar" onClick={() => void manda('formulas.autoSum')} />
          <Menu
            nome="Ordenar e filtrar"
            n="funil"
            itens={[
              { nome: 'Ordenar de A a Z', faz: () => void ordena(1) },
              { nome: 'Ordenar de Z a A', faz: () => void ordena(-1) },
              { nome: 'Filtro nas colunas', certo: vista()?.celulas.some((c) => c[5]?.filtro), faz: () => void manda('data.filter') },
            ]}
          />
          <Menu nome="Realçar" n="olho" itens={condicional()} />
          <Menu nome="Gráfico" n="grafico" itens={GRAFICOS.map(([nome, t, s]) => ({ nome, faz: () => void insere(t, s) }))} />
        </Barra>
        <div class="conta-ed">
          <input
            class="mono conta-onde"
            aria-label="Ir para a célula"
            spellcheck={false}
            value={nomeFaixa({ ...faixa(), l1: Math.min(faixa().l1, vista()?.nL ?? 1e6), c1: Math.min(faixa().c1, vista()?.nC ?? 1e4) })}
            onKeyDown={(x) => {
              if (x.key !== 'Enter') return;
              const m = x.currentTarget.value.trim().match(/^([a-z]{1,3})(\d+)$/i);
              if (!m) return;
              vai(+m[2] - 1, [...m[1].toUpperCase()].reduce((n, k) => n * 26 + k.charCodeAt(0) - 64, 0) - 1);
              grade?.foca();
            }}
          />
          {campo('barra')}
        </div>
        <Show when={procura()}>
          <Procura
            fecha={() => {
              abreProcura(false);
              grade?.foca();
            }}
            acha={async (what) => {
              const r = await manda('edit.find', { what, lookIn: 'values' }, null);
              const c = (r?.resposta as { cell?: string } | null)?.cell?.match(/([A-Z]+)(\d+)$/);
              if (!c) return false;
              vai(+c[2] - 1, [...c[1]].reduce((n, k) => n * 26 + k.charCodeAt(0) - 64, 0) - 1);
              return true;
            }}
            troca={async (what, por) =>
              ((await manda('edit.replace', { what, with: por, all: true }, null))?.resposta as { replaced?: number } | undefined)
                ?.replaced ?? 0
            }
          />
        </Show>
        <Grade
          nome={`${p.caminho}, ${estado()!.folhas[estado()!.atual]?.nome}`}
          vista={vista()}
          objetos={objetos()}
          sel={sel()}
          faixa={faixa()}
          editando={editando()}
          opcoes={!!celula()?.opcoes}
          data={ehData()}
          calendario={(r) => abreCalendario(() => () => r)}
          zoom={zoom()}
          poeZoom={poeZoom}
          objeto={objeto()}
          pede={(j) => void ve(j)}
          escolhe={(a, b) => poeSel({ a, b })}
          edita={edita}
          confirma={confirma}
          abre={comeca}
          largura={(c, w) =>
            void manda(
              w === null ? 'home.autofitColumnWidth' : 'home.columnWidth',
              {
                cols: c >= faixa().c0 && c <= faixa().c1 && faixa().l1 === 1048575 ? colunasDe() : `${letra(c)}:${letra(c)}`,
                ...(w !== null && { width: w }),
              },
              null,
            )
          }
          altura={(l, h) =>
            void manda(
              h === null ? 'home.autofitRowHeight' : 'home.rowHeight',
              { rows: `${l + 1}:${l + 1}`, ...(h !== null && { height: h }) },
              null,
            )
          }
          preenche={(ate) => {
            const f = faixa();
            void manda('edit.autoFill', { source: nomeFaixa(f), target: nomeFaixa(ate) }, null).then(() =>
              poeSel({ a: { l: ate.l0, c: ate.c0 }, b: { l: ate.l1, c: ate.c1 } }),
            );
          }}
          filtro={(l, c, em) => void pedeFiltro(l, c, em)}
          lista={(r) =>
            abreMenu({
              r,
              itens: (celula()?.opcoes ?? []).map((x) => ({
                nome: x,
                certo: celula()?.texto === x,
                faz: () => void muda('escreve', { l: sel().a.l, c: sel().a.c, texto: x }),
              })),
            })
          }
          menu={(x, em) => abreMenu({ r: { left: x.clientX, right: x.clientX, top: x.clientY, bottom: x.clientY }, itens: itensDe(em) })}
          escolheObjeto={escolheObjeto}
          moveObjeto={(o, [x, y, w, h]) =>
            void manda('object.move', { kind: o.que, id: o.id, dx: x - o.lugar[0], dy: y - o.lugar[1], width: w, height: h }, null)
          }
          teclas={teclas}
          copia={copia}
          cola={cola}
          digita={campo('celula')}
          ref={(g) => (grade = g)}
        />
        <footer class="rodape-ed">
          <div class="folhas-ed" role="tablist" aria-label="Folhas">
            <For each={folhas()}>
              {(f) => (
                <button
                  type="button"
                  role="tab"
                  aria-selected={estado()!.atual === f.i}
                  style={f.cor ? { 'border-bottom': `3px solid ${f.cor}` } : undefined}
                  onClick={() => {
                    if (editando() !== null) confirma(0, 0);
                    poeSel({ a: { l: 0, c: 0 }, b: { l: 0, c: 0 } });
                    void manda('sheet.activate', { sheet: f.i }, null);
                  }}
                  onContextMenu={(x) => {
                    x.preventDefault();
                    abreMenu({ r: { left: x.clientX, right: x.clientX, top: x.clientY, bottom: x.clientY }, itens: itensFolha(f.i) });
                  }}
                >
                  {f.nome}
                </button>
              )}
            </For>
            <Show when={!/\.(csv|tsv)$/i.test(p.caminho)}>
              <BotaoIcone n="mais" nome="Nova folha" onClick={() => void manda('home.insertSheet', {}, null)} />
            </Show>
          </div>
          <span class="folga" />
          <span class="num">
            <Show when={resumo()}>
              {(r) => (
                <>
                  {r().numeros > 1
                    ? `Soma ${numero(r().soma)}   Média ${numero(r().media ?? 0)}   ${r().cheias} células`
                    : `${r().cheias} células`}
                </>
              )}
            </Show>
          </span>
          <span class="zoom-pl">
            <BotaoIcone n="menos" nome="Diminuir (Ctrl+-)" disabled={zoom() <= 0.25} onClick={() => passoZoom(-1)} />
            <Zoom classe="num" escala={zoom()} fixo={zoom()} poe={(z) => poeZoom(z ?? 1)} cheio={1} />
            <BotaoIcone n="mais" nome="Aumentar (Ctrl++)" disabled={zoom() >= 4} onClick={() => passoZoom(1)} />
          </span>
        </footer>
        <input
          type="file"
          hidden
          accept="image/png,image/jpeg"
          ref={campoFoto}
          onChange={(x) => {
            const f = x.currentTarget.files?.[0];
            x.currentTarget.value = '';
            if (f) void foto(f);
          }}
        />
        <Show when={menu()} keyed>
          {(m) => <Itens em={() => m.r} itens={m.itens} fecha={() => abreMenu(null)} />}
        </Show>
        <Show when={lugarDoCalendario()} keyed>
          {(em) => (
            <Solta em={em} fecha={fechaCalendario} classe="calendario" semFoco={editando() !== null}>
              <Calendario valor={editando() ?? celula()?.texto ?? ''} escolhe={usaData} />
            </Solta>
          )}
        </Show>
        <Show when={filtro()} keyed>
          {(f) => (
            <Filtro
              em={f.em}
              valores={f.valores}
              fecha={() => abreFiltro(null)}
              ordena={(q) => {
                abreFiltro(null);
                void manda(q === 1 ? 'data.sortAscending' : 'data.sortDescending', { column: f.coluna });
              }}
              aplica={(v) => {
                abreFiltro(null);
                const cheios = v?.filter(Boolean);
                void manda(
                  'data.filterBy',
                  v ? { column: f.coluna, values: cheios, blanks: v.includes('') } : { column: f.coluna, clear: true },
                  null,
                );
              }}
            />
          )}
        </Show>
      </section>
    </Show>
  );
}

/** O campo onde a pessoa escreve, na barra ou na propria celula, com os nomes das funcoes enquanto digita. */
function Escreve(p: {
  onde: 'barra' | 'celula';
  nome: string;
  valor: string;
  funcoes: () => Promise<string[]>;
  edita: (t: string | null) => void;
  confirma: (dl: number, dc: number) => void;
  desiste: () => void;
}) {
  const [sugere, poe] = createSignal<string[]>([]),
    [qual, vai] = createSignal(0);
  let campo!: HTMLTextAreaElement;
  const ajusta = () => {
    if (p.onde !== 'celula') return;
    campo.style.width = campo.style.height = '0';
    campo.style.width = `${Math.min(520, campo.scrollWidth + 14)}px`;
    campo.style.height = `${campo.scrollHeight}px`;
  };
  createEffect(
    on(
      () => p.valor,
      () => p.onde === 'celula' && queueMicrotask(ajusta),
    ),
  );
  onMount(() => {
    if (p.onde !== 'celula') return;
    queueMicrotask(() => {
      if (document.activeElement?.closest('.conta-ed')) return;
      campo.focus();
      campo.setSelectionRange(campo.value.length, campo.value.length);
      ajusta();
    });
  });
  const palavra = () => {
    const t = campo.value.slice(0, campo.selectionStart ?? 0);
    return t[0] === '=' ? (t.match(/(?:^=|[=(+\-*/;:<>&^\s])([\p{L}][\p{L}\d.]*)$/u)?.[1] ?? '') : '';
  };
  const limpa = (t: string) =>
    t
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase();
  const digita = async () => {
    p.edita(campo.value);
    const w = limpa(palavra());
    vai(0);
    poe(
      w.length < 1
        ? []
        : (await p.funcoes())
            .filter((f) => limpa(f).startsWith(w))
            .sort((a, b) => a.length - b.length)
            .slice(0, 7),
    );
  };
  const usa = (f: string) => {
    const i = campo.selectionStart ?? 0,
      w = palavra().length;
    const t = `${campo.value.slice(0, i - w)}${f}(${campo.value.slice(i)}`;
    p.edita(t);
    poe([]);
    queueMicrotask(() => {
      campo.focus();
      campo.setSelectionRange(i - w + f.length + 1, i - w + f.length + 1);
    });
  };
  return (
    <span class="escreve-pl" data-onde={p.onde}>
      <textarea
        ref={campo}
        rows="1"
        class="mono"
        aria-label={p.onde === 'barra' ? 'Conteúdo da célula' : p.nome}
        spellcheck={false}
        value={p.valor}
        onFocus={() => p.onde === 'barra' && p.edita(p.valor)}
        onInput={() => void digita()}
        onBlur={() => poe([])}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (sugere().length && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
            e.preventDefault();
            vai((n) => (n + (e.key === 'ArrowDown' ? 1 : -1) + sugere().length) % sugere().length);
          } else if (sugere().length && e.key === 'Tab') {
            e.preventDefault();
            usa(sugere()[qual()]);
          } else if (e.key === 'Enter' && e.altKey) {
            e.preventDefault();
            campo.setRangeText('\n', campo.selectionStart, campo.selectionEnd, 'end');
            p.edita(campo.value);
          } else if (e.key === 'Enter') {
            e.preventDefault();
            p.confirma(e.shiftKey ? -1 : 1, 0);
          } else if (e.key === 'Tab') {
            e.preventDefault();
            p.confirma(0, e.shiftKey ? -1 : 1);
          } else if (e.key === 'Escape') {
            e.preventDefault();
            if (sugere().length) poe([]);
            else p.desiste();
          }
        }}
      />
      <Show when={sugere().length}>
        <span class="funcoes-pl" role="listbox" aria-label="Funções">
          <For each={sugere()}>
            {(f, i) => (
              <button
                type="button"
                role="option"
                aria-selected={i() === qual()}
                tabindex="-1"
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  usa(f);
                }}
              >
                {f}
              </button>
            )}
          </For>
        </span>
      </Show>
    </span>
  );
}
function Procura(p: { fecha: () => void; acha: (t: string) => Promise<boolean>; troca: (t: string, por: string) => Promise<number> }) {
  const [t, poe] = createSignal(''),
    [por, poePor] = createSignal(''),
    [diz, conta] = createSignal('');
  let campo!: HTMLInputElement;
  onMount(() => campo.focus());
  const acha = async () => {
    if (t()) conta((await p.acha(t())) ? '' : 'Nada encontrado');
    campo.focus();
  };
  return (
    <form
      class="procura-pl"
      onSubmit={(e) => {
        e.preventDefault();
        void acha();
      }}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Escape') p.fecha();
      }}
    >
      <input ref={campo} value={t()} onInput={(e) => poe(e.currentTarget.value)} aria-label="Procurar" placeholder="Procurar" />
      <Botao compacto type="submit">
        Próxima
      </Botao>
      <input value={por()} onInput={(e) => poePor(e.currentTarget.value)} aria-label="Trocar por" placeholder="Trocar por" />
      <Botao compacto disabled={!t()} onClick={async () => conta(`${await p.troca(t(), por())} trocadas`)}>
        Trocar todas
      </Botao>
      <span class="fraco sub">{diz()}</span>
      <span class="folga" />
      <BotaoIcone n="fecha" nome="Fechar" onClick={p.fecha} />
    </form>
  );
}
/** Texto colado de fora: colunas por tabulacao, com aspas quando ha quebra de linha dentro. */
function quadroDe(t: string): string[][] {
  const v: string[][] = [[]];
  let campo = '',
    dentro = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (dentro) {
      if (c === '"' && t[i + 1] === '"') campo += t[i++];
      else if (c === '"') dentro = false;
      else campo += c;
    } else if (c === '"' && !campo) dentro = true;
    else if (c === '\t' || c === '\n') {
      v.at(-1)!.push(campo);
      campo = '';
      if (c === '\n') v.push([]);
    } else campo += c;
  }
  v.at(-1)!.push(campo);
  return v;
}
