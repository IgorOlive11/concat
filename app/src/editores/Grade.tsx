// A grade da planilha. O motor diz o que ha em cada pedaco da folha; aqui so se desenha o que cabe na tela.
import { createEffect, createMemo, createSignal, For, on, onCleanup, onMount, Show, type JSX } from 'solid-js';
import { Icone } from '../partes';

/** `[linha, coluna, texto, estilo, numero, extra]` */
export type Celula = [number, number, string, number, 0 | 1, Extra?];
type Extra = {
  barra?: [number, string, boolean];
  icone?: [string, number, number];
  nota?: string;
  elo?: string;
  filtro?: true;
  caixa?: boolean;
  mini?: string;
};
type Lado = [number, string, string | null] | null;
type Estilo = {
  f?: string;
  c?: string;
  n?: true;
  i?: true;
  s?: true;
  t?: true;
  z?: number;
  ff?: string;
  sobe?: string;
  h?: string;
  v?: string;
  w?: true;
  r?: number;
  gira?: number;
  b?: [Lado, Lado, Lado, Lado];
} | null;
export type Objeto = {
  que: 'chart' | 'image' | 'shape';
  id: number;
  lugar: [number, number, number, number];
  svg?: string;
  src?: string;
  nome?: string;
  forma?: string;
  fundo?: string;
  linha?: string;
  texto?: string;
  gira?: number;
};
type Linha = [number, number, number];
export type Vista = {
  versao: number;
  linhas: Linha[];
  colunas: Linha[];
  alto: number;
  largo: number;
  nL: number;
  nC: number;
  usada: [number, number];
  preso: { l: number; c: number; alto: number; largo: number };
  grade: boolean;
  estilos: Estilo[];
  celulas: Celula[];
  juntas: [number, number, number, number, [number, number, number, number]][];
  objetos: Objeto[] | null;
};
export type Faixa = { l0: number; c0: number; l1: number; c1: number };
export type Ponto = { l: number; c: number };
export type Janela = { x: number; y: number; w: number; h: number; tem: number };

export const ALT = 26;
export const CAB = 46;
const FOLGA_X = 500,
  FOLGA_Y = 500;
export const letra = (c: number): string => (c > 25 ? letra(Math.floor(c / 26) - 1) : '') + String.fromCharCode(65 + (c % 26));
export const nomeCelula = (l: number, c: number) => `${letra(c)}${l + 1}`;
export const nomeFaixa = (f: Faixa) =>
  f.l0 === f.l1 && f.c0 === f.c1 ? nomeCelula(f.l0, f.c0) : `${nomeCelula(f.l0, f.c0)}:${nomeCelula(f.l1, f.c1)}`;

/** Luz de uma cor, de 0 a 1, como o olho ve. */
const luz = (h: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(h.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contraste = (a: string, b: string) => {
  if (!b) return 21;
  const [x, y] = [luz(a), luz(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

type P = {
  nome: string;
  vista: Vista | null;
  objetos: Objeto[];
  sel: { a: Ponto; b: Ponto };
  faixa: Faixa;
  editando: string | null;
  /** Celula com lista de opcoes mostra a seta. */
  opcoes: boolean;
  /** Celula de data mostra a seta que abre o calendario. */
  data: boolean;
  calendario: (onde: DOMRect) => void;
  zoom: number;
  poeZoom: (z: number) => void;
  objeto: string;
  pede: (j: Omit<Janela, 'tem'>) => void;
  escolhe: (a: Ponto, b: Ponto) => void;
  edita: (t: string | null) => void;
  confirma: (dl: number, dc: number) => void;
  abre: () => void;
  largura: (c: number, w: number | null) => void;
  altura: (l: number, h: number | null) => void;
  preenche: (ate: Faixa) => void;
  filtro: (l: number, c: number, onde: DOMRect) => void;
  lista: (onde: DOMRect) => void;
  menu: (e: MouseEvent, em: 'celula' | 'linha' | 'coluna' | 'objeto') => void;
  escolheObjeto: (o: string) => void;
  moveObjeto: (o: Objeto, lugar: [number, number, number, number]) => void;
  teclas: (e: KeyboardEvent) => void;
  copia: (e: ClipboardEvent, tira: boolean) => void;
  cola: (e: ClipboardEvent) => void;
  digita: JSX.Element;
  ref: (c: { foca: () => void; mostra: (p: Ponto) => void; pagina: () => number }) => void;
};

const regua = document.createElement('canvas').getContext('2d')!;
/** A largura do texto como a celula vai desenhar, com a folga dos lados. */
const larguraDe = (t: string, e: Estilo) => {
  const letra2 = `${e?.i ? 'italic ' : ''}${e?.n ? 700 : 400} ${e?.z ? ((e.z * 4) / 3) * 0.92 : 13.5}px ${e?.ff ? `'${e.ff.replace(/['\\]/g, '')}', ` : ''}'Archivo Variable', sans-serif`;
  if (regua.font !== letra2) regua.font = letra2;
  return regua.measureText(t).width + 11;
};

export function Grade(p: P) {
  let caixa!: HTMLDivElement;
  /** A cor da folha neste tema, em hexadecimal. Vazia ate a tela medir. */
  const [fundo, medeFundo] = createSignal('');
  const v = () => p.vista;
  const presoL = () => v()?.preso.alto ?? 0,
    presoC = () => v()?.preso.largo ?? 0;
  let pedida = { x: 0, y: 0, w: 0, h: 0 };
  // So `.grade-dentro` cresce. A rolagem e o ponteiro vem em pontos da tela; o resto da conta e no tamanho da folha.
  const k = () => p.zoom;
  let rolado = { x: 0, y: 0 },
    ancora = { x: 0, y: 0 };
  const confere = (forca = false) => {
    const [x, y, w, h] = [caixa.scrollLeft, caixa.scrollTop, caixa.clientWidth, caixa.clientHeight].map((n) => n / k());
    rolado = { x, y };
    const falta =
      x < pedida.x + (pedida.x ? 120 : 0) ||
      y < pedida.y + (pedida.y ? 120 : 0) ||
      x + w > pedida.x + pedida.w - 120 ||
      y + h > pedida.y + pedida.h - 120;
    if (!forca && !falta) return;
    pedida = { x: Math.max(0, x - FOLGA_X), y: Math.max(0, y - FOLGA_Y), w: w + 2 * FOLGA_X, h: h + 2 * FOLGA_Y };
    p.pede(pedida);
  };
  // Onde comeca cada linha e coluna que a tela conhece. Fora dela, a conta e pelo tamanho comum.
  const linhas = createMemo(() => new Map((v()?.linhas ?? []).map((x) => [x[0], x])));
  const colunas = createMemo(() => new Map((v()?.colunas ?? []).map((x) => [x[0], x])));
  const caixaDe = (f: Faixa): [number, number, number, number] | null => {
    const vl = v()?.linhas.filter((x) => x[0] >= f.l0 && x[0] <= f.l1) ?? [],
      vc = v()?.colunas.filter((x) => x[0] >= f.c0 && x[0] <= f.c1) ?? [];
    if (!vl.length || !vc.length) return null;
    const [a, b, c, d] = [vc[0], vc.at(-1)!, vl[0], vl.at(-1)!];
    return [a[1], c[1], b[1] + b[2] - a[1], d[1] + d[2] - c[1]];
  };
  const junta = (l: number, c: number) => v()?.juntas.find((m) => l >= m[0] && l <= m[2] && c >= m[1] && c <= m[3]);

  const areaDe = (f: Faixa) => {
    const m = f.l0 === f.l1 && f.c0 === f.c1 && junta(f.l0, f.c0);
    return caixaDe(m ? { l0: m[0], c0: m[1], l1: m[2], c1: m[3] } : f);
  };

  const css = (e: Estilo, x: Extra | undefined, num: boolean): JSX.CSSProperties => {
    const s: JSX.CSSProperties = {};
    if (!e) return num ? { 'justify-content': 'flex-end' } : s;
    if (e.f) s.background = e.f;
    // Texto escuro de planilha feita em papel branco some no tema escuro: sem fundo proprio, ele usa a cor da tela.
    const base = e.f ?? fundo();
    if (e.c && contraste(e.c, base) >= 2.2) s.color = e.c;
    else if (e.f) s.color = luz(e.f) > 0.32 ? 'black' : 'white';
    if (e.n) s['font-weight'] = 700;
    if (e.i) s['font-style'] = 'italic';
    if (e.s || e.t) s['text-decoration'] = [e.s && 'underline', e.t && 'line-through'].filter(Boolean).join(' ');
    if (e.z) s['font-size'] = `${((e.z * 4) / 3) * 0.92}px`;
    if (e.ff) s['font-family'] = `'${e.ff.replace(/['\\]/g, '')}', 'Archivo Variable', sans-serif`;
    const h = e.h ?? (num ? 'right' : 'left');
    s['justify-content'] = h === 'right' ? 'flex-end' : h === 'center' ? 'center' : 'flex-start';
    s['text-align'] = h as 'left';
    s['align-items'] = e.v === 'top' ? 'flex-start' : e.v === 'middle' ? 'center' : 'flex-end';
    if (e.w) s['white-space'] = 'pre-wrap';
    if (e.r) s[h === 'right' ? 'padding-right' : 'padding-left'] = `${5 + e.r * 9}px`;
    if (e.b)
      (['border-top', 'border-right', 'border-bottom', 'border-left'] as const).forEach((k, i) => {
        const b = e.b![i];
        if (b) s[k] = `${b[0]}px ${b[1]} ${b[2] && contraste(b[2], fundo()) > 1.4 ? b[2] : 'var(--t2)'}`;
      });
    if (x?.barra) {
      const [f, c, degrade] = x.barra;
      s['background-image'] = `linear-gradient(to right, ${c}${degrade ? '66' : ''}, ${c})`;
      s['background-size'] = `${Math.max(2, f * 100)}% calc(100% - 4px)`;
      s['background-position'] = '0 2px';
      s['background-repeat'] = 'no-repeat';
    }
    return s;
  };
  // Celula que nao mudou continua a mesma peca na tela: rolar nao refaz o que ja estava la.
  type Pronta = { k: string; c: Celula; x: number; y: number; w: number; h: number; css: JSX.CSSProperties; texto: string; aperto: number };
  let antes = new Map<string, Pronta>();
  const prontas = createMemo(() => {
    const t = v();
    if (!t) return [];
    const agora = new Map<string, Pronta>(),
      cor = fundo();
    const cobertas = new Set<string>();
    for (const m of t.juntas)
      for (const l of t.linhas)
        if (l[0] >= m[0] && l[0] <= m[2])
          for (const c of t.colunas) if (c[0] >= m[1] && c[0] <= m[3] && (l[0] !== m[0] || c[0] !== m[1])) cobertas.add(`${l[0]}:${c[0]}`);
    const cheias = new Map<number, number[]>();
    for (const c of t.celulas) if (c[2] || cobertas.has(`${c[0]}:${c[1]}`)) cheias.set(c[0], [...(cheias.get(c[0]) ?? []), c[1]]);
    for (const c of t.celulas) {
      const onde = `${c[0]}:${c[1]}`;
      if (cobertas.has(onde)) continue;
      const l = linhas().get(c[0]),
        k = colunas().get(c[1]);
      if (!l || !k) continue;
      const m = junta(c[0], c[1]),
        e = t.estilos[c[3]];
      let [x, y, w, h] = m ? [m[4][0], m[4][1], m[4][2] - m[4][0], m[4][3] - m[4][1]] : [k[1], l[1], k[2], l[2]];
      const caber = c[2] ? larguraDe(c[2], e) : 0;
      let texto = c[2],
        aperto = 1;
      // Texto comprido passa por cima das vizinhas vazias. Numero que nao cabe vira cerquilha, e nunca um pedaco dele.
      if (!m && caber > w && texto) {
        if (c[4]) {
          // A letra do Excel e um pouco mais estreita que a nossa: o que cabia la se aperta para caber aqui.
          if (caber > w * 1.2) texto = '#'.repeat(Math.max(1, Math.floor((w - 8) / 8)));
          else aperto = (w - 11) / (caber - 11);
        } else if (!e?.w && (e?.h ?? 'left') === 'left' && !e?.b && !e?.f) {
          const fim = cheias.get(c[0])!.find((n) => n > c[1]) ?? Infinity;
          for (const n of t.colunas) if (n[0] > c[1] && n[0] < fim && w < caber && (n[0] < t.preso.c || c[1] >= t.preso.c)) w += n[2];
        }
      }
      const id = `${onde}|${x}|${y}|${w}|${h}|${texto}|${cor}|${c[4]}|${JSON.stringify(e)}|${c[5] ? JSON.stringify(c[5]) : ''}`;
      agora.set(onde, antes.get(onde)?.k === id ? antes.get(onde)! : { k: id, c, x, y, w, h, css: css(e, c[5], !!c[4]), texto, aperto });
    }
    antes = agora;
    return [...agora.values()];
  });
  const emCamada = (l: boolean, c: boolean) => {
    const t = v();
    return t ? prontas().filter((x) => x.c[0] < t.preso.l === l && x.c[1] < t.preso.c === c) : [];
  };

  const ponto = (e: PointerEvent | MouseEvent) => {
    const r = caixa.getBoundingClientRect(),
      [mx, my] = [(e.clientX - r.left) / k() - CAB, (e.clientY - r.top) / k() - ALT];
    const x = mx < presoC() ? mx : mx + caixa.scrollLeft / k(),
      y = my < presoL() ? my : my + caixa.scrollTop / k();
    const em = (t: Linha[], q: number) => (t.find((x) => q < x[1] + x[2]) ?? t.at(-1))?.[0] ?? 0;
    return { l: em(v()?.linhas ?? [], y), c: em(v()?.colunas ?? [], x), foraX: mx < 0, foraY: my < 0 };
  };
  const inteira = (q: Ponto): [Ponto, Ponto] => {
    const m = junta(q.l, q.c);
    return m
      ? [
          { l: m[0], c: m[1] },
          { l: m[2], c: m[3] },
        ]
      : [q, q];
  };
  const arrasta = (e: PointerEvent, anda: (m: PointerEvent) => void, solta?: (m: PointerEvent) => void) => {
    const alvo = caixa;
    alvo.setPointerCapture(e.pointerId);
    alvo.addEventListener('pointermove', anda);
    alvo.addEventListener(
      'pointerup',
      (m) => {
        alvo.removeEventListener('pointermove', anda);
        solta?.(m);
      },
      { once: true },
    );
  };
  const [puxando, puxa] = createSignal<Faixa | null>(null);
  const aperta = (e: PointerEvent) => {
    const alvo = e.target as HTMLElement;
    const t = v();
    if (!t || e.button || alvo.closest('input, textarea, button, .puxa-coluna, .puxa-linha, .objeto-pl')) return;
    if (e.offsetX > caixa.clientWidth && alvo === caixa) return;
    const q = ponto(e);
    // Montando uma conta, clicar numa celula poe o nome dela.
    if (p.editando?.[0] === '=' && /[=(+\-*/;:<>&^]$/.test(p.editando.trim()) && !q.foraX && !q.foraY) {
      e.preventDefault();
      const antes2 = p.editando,
        de = q;
      p.edita(antes2 + nomeCelula(q.l, q.c));
      return arrasta(e, (m) => {
        const n = ponto(m);
        const f = { l0: Math.min(de.l, n.l), c0: Math.min(de.c, n.c), l1: Math.max(de.l, n.l), c1: Math.max(de.c, n.c) };
        p.edita(antes2 + nomeFaixa(f));
      });
    }
    if (p.editando !== null) p.confirma(0, 0);
    p.escolheObjeto('');
    caixa.focus({ preventScroll: true });
    if (alvo.closest('.alca-sel')) {
      const f = p.faixa;
      return arrasta(
        e,
        (m) => {
          const n = ponto(m);
          const vert = Math.max(n.l - f.l1, f.l0 - n.l) >= Math.max(n.c - f.c1, f.c0 - n.c);
          puxa(
            vert ? { ...f, l0: Math.min(f.l0, n.l), l1: Math.max(f.l1, n.l) } : { ...f, c0: Math.min(f.c0, n.c), c1: Math.max(f.c1, n.c) },
          );
        },
        () => {
          const f2 = puxando();
          puxa(null);
          if (f2) p.preenche(f2);
        },
      );
    }
    const [fimL, fimC] = [Math.max(0, t.usada[0] - 1), Math.max(0, t.usada[1] - 1)];
    const s = p.sel.a;
    if (q.foraX && q.foraY) return p.escolhe({ l: 0, c: 0 }, { l: fimL, c: fimC });
    if (q.foraY) {
      const de = e.shiftKey ? s.c : q.c;
      p.escolhe({ l: 0, c: de }, { l: 1048575, c: q.c });
      return arrasta(e, (m) => p.escolhe({ l: 0, c: de }, { l: 1048575, c: ponto(m).c }));
    }
    if (q.foraX) {
      const de = e.shiftKey ? s.l : q.l;
      p.escolhe({ l: de, c: 0 }, { l: q.l, c: 16383 });
      return arrasta(e, (m) => p.escolhe({ l: de, c: 0 }, { l: ponto(m).l, c: 16383 }));
    }
    const [a, b] = inteira(q);
    p.escolhe(e.shiftKey ? s : a, b);
    const de = e.shiftKey ? s : a;
    let ultimo = `${q.l}:${q.c}`;
    arrasta(e, (m) => {
      const n = ponto(m);
      if (`${n.l}:${n.c}` === ultimo) return;
      ultimo = `${n.l}:${n.c}`;
      p.escolhe(de, { l: n.l, c: n.c });
    });
  };
  const [medida, mede] = createSignal<{ eixo: 'c' | 'l'; i: number; em: number } | null>(null);
  const redimensiona = (e: PointerEvent, eixo: 'c' | 'l', i: number, de: number, tam: number) => {
    e.stopPropagation();
    e.preventDefault();
    const pos = (m: PointerEvent) => (eixo === 'c' ? m.clientX - e.clientX : m.clientY - e.clientY) / k();
    const novo = (m: PointerEvent) => Math.max(eixo === 'c' ? 16 : 14, tam + pos(m));
    arrasta(
      e,
      (m) => mede({ eixo, i, em: de + novo(m) }),
      (m) => {
        mede(null);
        if (pos(m)) (eixo === 'c' ? p.largura : p.altura)(i, Math.round(novo(m)));
      },
    );
  };
  const [arrastado, poeArrastado] = createSignal<{ id: string; lugar: [number, number, number, number] } | null>(null);
  const pegaObjeto = (e: PointerEvent, o: Objeto, cresce: boolean) => {
    if (e.button) return;
    e.stopPropagation();
    const id = `${o.que}:${o.id}`,
      [x, y, w, h] = o.lugar;
    p.escolheObjeto(id);
    caixa.focus({ preventScroll: true });
    const novo = (m: PointerEvent): [number, number, number, number] => {
      const [dx, dy] = [(m.clientX - e.clientX) / k(), (m.clientY - e.clientY) / k()];
      return cresce ? [x, y, Math.max(40, w + dx), Math.max(30, h + dy)] : [Math.max(0, x + dx), Math.max(0, y + dy), w, h];
    };
    arrasta(
      e,
      (m) => poeArrastado({ id, lugar: novo(m) }),
      (m) => {
        poeArrastado(null);
        if (m.clientX !== e.clientX || m.clientY !== e.clientY) p.moveObjeto(o, novo(m));
      },
    );
  };
  const mostra = (q: Ponto) => {
    const t = v();
    if (!t) return;
    const l = linhas().get(q.l),
      c = colunas().get(q.c);
    // Fora do que a tela conhece: rola pelo tamanho comum e o motor manda o resto.
    const y = l ? l[1] : q.l * 20,
      x = c ? c[1] : q.c * 64,
      [w, h] = [c?.[2] ?? 64, l?.[2] ?? 20];
    const [vw, vh] = [caixa.clientWidth / k() - CAB, caixa.clientHeight / k() - ALT],
      [sx, sy] = [caixa.scrollLeft / k(), caixa.scrollTop / k()];
    if (q.c >= t.preso.c) {
      if (x < sx + presoC()) caixa.scrollLeft = (x - presoC()) * k();
      else if (x + w > sx + vw) caixa.scrollLeft = (x + Math.min(w, vw) - vw) * k();
    }
    if (q.l >= t.preso.l) {
      if (y < sy + presoL()) caixa.scrollTop = (y - presoL()) * k();
      else if (y + h > sy + vh) caixa.scrollTop = (y + h - vh) * k();
    }
  };
  // A roda so guarda o gesto. Um quadro junta tudo, mede e aproxima uma vez.
  let giro = { x: 0, y: 0, d: 0 },
    quadro = 0;
  const aproxima = () => {
    const r = caixa.getBoundingClientRect();
    ancora = { x: giro.x - r.left, y: giro.y - r.top };
    p.poeZoom(k() * Math.exp(-giro.d / 400));
    ancora = { x: 0, y: 0 };
    giro = { x: 0, y: 0, d: 0 };
    quadro = 0;
  };
  onMount(() => {
    const cor = () => {
      const c = document.createElement('canvas').getContext('2d')!;
      c.fillStyle = getComputedStyle(caixa).getPropertyValue('--so') || 'black';
      medeFundo(c.fillStyle);
    };
    cor();
    const o = new ResizeObserver(() => confere()),
      tema = new MutationObserver(cor);
    o.observe(caixa);
    tema.observe(document.documentElement, { attributes: true, attributeFilter: ['style', 'class', 'data-tema'] });
    onCleanup(() => {
      o.disconnect();
      tema.disconnect();
    });
    p.ref({
      foca: () => caixa.focus({ preventScroll: true }),
      mostra,
      pagina: () => Math.max(1, Math.floor((caixa.clientHeight / k() - ALT) / 21) - 1),
    });
    confere(true);
    caixa.focus({ preventScroll: true });
    caixa.addEventListener(
      'wheel',
      (e) => {
        if (!e.ctrlKey) return;
        e.preventDefault();
        giro = { x: e.clientX, y: e.clientY, d: giro.d + e.deltaY };
        quadro ||= requestAnimationFrame(aproxima);
      },
      { passive: false },
    );
    onCleanup(() => cancelAnimationFrame(quadro));
  });
  // A celula debaixo do ponteiro fica onde esta. Pelo rodape ou pelo teclado, quem fica e a primeira da tela.
  let velho = k();
  createEffect(
    on(
      k,
      (novo) => {
        const { x, y } = rolado;
        caixa.scrollLeft = (x + ancora.x / velho) * novo - ancora.x;
        caixa.scrollTop = (y + ancora.y / velho) * novo - ancora.y;
        velho = novo;
        confere(true);
      },
      { defer: true },
    ),
  );
  // Uma mudanca pede de novo o mesmo pedaco; a janela em si so muda quando a pessoa rola.
  // O nome vem do estado, que chega novo a cada mudanca: so outra folha volta ao comeco, e nao cada celula escrita.
  const folha = createMemo(() => p.nome);
  createEffect(on(folha, () => ((caixa.scrollLeft = 0), (caixa.scrollTop = 0), confere(true)), { defer: true }));

  const Cel = (q: { x: Pronta }) => (
    <span
      class="cel"
      classList={{ elo: !!q.x.c[5]?.elo, erro: !!q.x.c[4] === false && /^#[^ ]+[!?/D]$/.test(q.x.texto) }}
      role="gridcell"
      title={q.x.c[5]?.nota ?? (q.x.texto[0] === '#' && q.x.texto !== q.x.c[2] ? q.x.c[2] : undefined)}
      style={{ left: `${q.x.x}px`, top: `${q.x.y}px`, width: `${q.x.w}px`, height: `${q.x.h}px`, ...q.x.css }}
    >
      <Show when={q.x.c[5]?.mini}>{(s) => <img class="mini-pl" src={`data:image/svg+xml;utf8,${encodeURIComponent(s())}`} alt="" />}</Show>
      <Show when={q.x.c[5]?.icone}>
        {(i) => <i class="icone-pl" data-nivel={Math.round((i()[1] / Math.max(1, i()[2] - 1)) * 2)} aria-hidden="true" />}
      </Show>
      <Show when={q.x.c[5]?.caixa !== undefined}>
        <input type="checkbox" checked={q.x.c[5]!.caixa} tabindex="-1" aria-label="Marcado" onPointerDown={(e) => e.preventDefault()} />
      </Show>
      <span
        class="cel-t"
        data-aperto={q.x.aperto < 1 ? '' : undefined}
        style={q.x.aperto < 1 ? { transform: `scaleX(${q.x.aperto})` } : undefined}
      >
        {q.x.texto}
      </span>
      <Show when={q.x.c[5]?.nota}>
        <i class="nota-pl" />
      </Show>
      <Show when={q.x.c[5]?.filtro}>
        <button
          type="button"
          class="funil"
          tabindex="-1"
          aria-label={`Filtrar ${q.x.texto}`}
          onClick={(e) => p.filtro(q.x.c[0], q.x.c[1], e.currentTarget.getBoundingClientRect())}
        >
          <Icone n="baixo" t={12} />
        </button>
      </Show>
    </span>
  );
  const Sel = () => (
    <Show when={areaDe(p.faixa)}>
      {(r) => (
        <span class="sel-ed" style={{ left: `${r()[0]}px`, top: `${r()[1]}px`, width: `${r()[2]}px`, height: `${r()[3]}px` }}>
          <Show when={p.faixa.l1 < 1048575 && p.faixa.c1 < 16383}>
            <i class="alca-sel" />
          </Show>
          <Show when={(p.opcoes || p.data) && p.editando === null}>
            <button
              type="button"
              class="funil fora"
              tabindex="-1"
              aria-label={p.opcoes ? 'Escolher da lista' : 'Escolher a data'}
              onClick={(e) => (p.opcoes ? p.lista : p.calendario)(e.currentTarget.getBoundingClientRect())}
            >
              <Icone n="baixo" t={12} />
            </button>
          </Show>
        </span>
      )}
    </Show>
  );
  const Puxa = () => (
    <Show when={puxando() && caixaDe(puxando()!)}>
      {(r) => <span class="puxa-ed" style={{ left: `${r()[0]}px`, top: `${r()[1]}px`, width: `${r()[2]}px`, height: `${r()[3]}px` }} />}
    </Show>
  );
  const Riscos = (q: { l: boolean; c: boolean }) => (
    <Show when={v()?.grade}>
      <For each={(v()?.colunas ?? []).filter((x) => x[0] < v()!.preso.c === q.c)}>
        {(x) => <i class="risco c" style={{ left: `${x[1] + x[2] - 1}px` }} />}
      </For>
      <For each={(v()?.linhas ?? []).filter((x) => x[0] < v()!.preso.l === q.l)}>
        {(x) => <i class="risco l" style={{ top: `${x[1] + x[2] - 1}px` }} />}
      </For>
    </Show>
  );
  const Editor = () => {
    const r = () => areaDe({ l0: p.sel.a.l, c0: p.sel.a.c, l1: p.sel.a.l, c1: p.sel.a.c }) ?? [0, 0, 80, 20];
    return (
      <div
        class="cel-ed-caixa"
        style={{ left: `${r()[0]}px`, top: `${r()[1]}px`, 'min-width': `${r()[2]}px`, 'min-height': `${r()[3]}px` }}
      >
        {p.digita}
      </div>
    );
  };
  const editaAqui = (l: boolean, c: boolean) =>
    p.editando !== null && !!v() && p.sel.a.l < v()!.preso.l === l && p.sel.a.c < v()!.preso.c === c;
  const Camada = (q: { l: boolean; c: boolean }) => (
    <>
      <Riscos l={q.l} c={q.c} />
      <For each={emCamada(q.l, q.c)}>{(x) => <Cel x={x} />}</For>
      <Sel />
      <Puxa />
      <Show when={editaAqui(q.l, q.c)}>
        <Editor />
      </Show>
    </>
  );
  const CabC = (q: { x: Linha }) => (
    <span
      class="cab-c"
      classList={{ ligada: q.x[0] >= p.faixa.c0 && q.x[0] <= p.faixa.c1 }}
      style={{ left: `${q.x[1]}px`, width: `${q.x[2]}px` }}
    >
      {letra(q.x[0])}
      <span
        class="puxa-coluna"
        onPointerDown={(e) => redimensiona(e, 'c', q.x[0], q.x[1], q.x[2])}
        onDblClick={() => p.largura(q.x[0], null)}
      />
    </span>
  );
  const CabL = (q: { x: Linha }) => (
    <span
      class="cab-l num"
      classList={{ ligada: q.x[0] >= p.faixa.l0 && q.x[0] <= p.faixa.l1 }}
      style={{ top: `${q.x[1]}px`, height: `${q.x[2]}px` }}
    >
      {q.x[0] + 1}
      <span
        class="puxa-linha"
        onPointerDown={(e) => redimensiona(e, 'l', q.x[0], q.x[1], q.x[2])}
        onDblClick={() => p.altura(q.x[0], null)}
      />
    </span>
  );
  const cols = (preso: boolean) => (v()?.colunas ?? []).filter((x) => x[0] < v()!.preso.c === preso),
    lins = (preso: boolean) => (v()?.linhas ?? []).filter((x) => x[0] < v()!.preso.l === preso);
  return (
    <div
      class="grade-ed"
      ref={caixa}
      tabindex="0"
      role="grid"
      aria-label={p.nome}
      aria-rowcount={v()?.usada[0]}
      aria-colcount={v()?.usada[1]}
      onScroll={() => confere()}
      onKeyDown={(e) => p.teclas(e)}
      onPointerDown={aperta}
      onDblClick={(e) => {
        if (!(e.target as HTMLElement).closest('.cab-c, .cab-l, .objeto-pl, button')) p.abre();
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        const alvo = e.target as HTMLElement;
        if (alvo.closest('.objeto-pl')) return p.menu(e, 'objeto');
        const q = ponto(e),
          f = p.faixa;
        const dentro = (q.foraY || (q.l >= f.l0 && q.l <= f.l1)) && (q.foraX || (q.c >= f.c0 && q.c <= f.c1));
        if (!dentro)
          if (q.foraY) p.escolhe({ l: 0, c: q.c }, { l: 1048575, c: q.c });
          else if (q.foraX) p.escolhe({ l: q.l, c: 0 }, { l: q.l, c: 16383 });
          else p.escolhe(...inteira(q));
        p.menu(e, q.foraY ? 'coluna' : q.foraX ? 'linha' : 'celula');
      }}
      onCopy={(e) => p.copia(e, false)}
      onCut={(e) => p.copia(e, true)}
      onPaste={(e) => p.cola(e)}
    >
      <div
        class="grade-dentro"
        style={{ zoom: k(), '--zoom': k(), width: `${(v()?.largo ?? 0) + CAB}px`, height: `${(v()?.alto ?? 0) + ALT}px` }}
      >
        <div class="gruda canto-pl">
          <span class="cab-canto" />
          <div class="cab-presa" style={{ left: `${CAB}px`, width: `${presoC()}px`, height: `${ALT}px` }}>
            <For each={cols(true)}>{(x) => <CabC x={x} />}</For>
          </div>
          <div class="cab-presa" style={{ top: `${ALT}px`, width: `${CAB}px`, height: `${presoL()}px` }}>
            <For each={lins(true)}>{(x) => <CabL x={x} />}</For>
          </div>
          <Show when={presoL() && presoC()}>
            <div class="presa l c" style={{ left: `${CAB}px`, top: `${ALT}px`, width: `${presoC()}px`, height: `${presoL()}px` }}>
              <Camada l c />
            </div>
          </Show>
        </div>
        <div class="gruda topo-pl">
          <div class="cab-presa" style={{ left: `${CAB}px`, width: `${v()?.largo ?? 0}px`, height: `${ALT}px` }}>
            <For each={cols(false)}>{(x) => <CabC x={x} />}</For>
          </div>
          <Show when={presoL()}>
            <div class="presa l" style={{ left: `${CAB}px`, top: `${ALT}px`, width: `${v()!.largo}px`, height: `${presoL()}px` }}>
              <Camada l c={false} />
            </div>
          </Show>
        </div>
        <div class="gruda lado-pl">
          <div class="cab-presa" style={{ top: `${ALT}px`, width: `${CAB}px`, height: `${v()?.alto ?? 0}px` }}>
            <For each={lins(false)}>{(x) => <CabL x={x} />}</For>
          </div>
          <Show when={presoC()}>
            <div class="presa c" style={{ left: `${CAB}px`, top: `${ALT}px`, width: `${presoC()}px`, height: `${v()!.alto}px` }}>
              <Camada l={false} c />
            </div>
          </Show>
        </div>
        <div class="solta" style={{ left: `${CAB}px`, top: `${ALT}px`, width: `${v()?.largo ?? 0}px`, height: `${v()?.alto ?? 0}px` }}>
          <Camada l={false} c={false} />
          <For each={p.objetos}>
            {(o) => {
              const id = `${o.que}:${o.id}`,
                r = () => (arrastado()?.id === id ? arrastado()!.lugar : o.lugar);
              return (
                <div
                  class="objeto-pl"
                  classList={{ ligado: p.objeto === id }}
                  data-que={o.que}
                  style={{
                    left: `${r()[0]}px`,
                    top: `${r()[1]}px`,
                    width: `${r()[2]}px`,
                    height: `${r()[3]}px`,
                    rotate: o.gira ? `${o.gira}deg` : undefined,
                    background: o.que === 'shape' ? (o.fundo ?? 'none') : undefined,
                    border: o.que === 'shape' && o.linha ? `1px solid ${o.linha}` : undefined,
                    'border-radius': o.forma === 'Ellipse' ? '50%' : o.forma === 'RoundedRectangle' ? '12px' : undefined,
                  }}
                  onPointerDown={(e) => pegaObjeto(e, o, false)}
                  onContextMenu={() => p.escolheObjeto(id)}
                >
                  <Show when={o.svg}>
                    {(s) => <img src={`data:image/svg+xml;utf8,${encodeURIComponent(s())}`} alt="Gráfico" draggable={false} />}
                  </Show>
                  <Show when={o.src}>{(s) => <img src={s()} alt={o.nome || 'Imagem'} draggable={false} />}</Show>
                  <Show when={o.texto}>
                    <span>{o.texto}</span>
                  </Show>
                  <Show when={p.objeto === id}>
                    <i class="alca-obj" onPointerDown={(e) => pegaObjeto(e, o, true)} />
                  </Show>
                </div>
              );
            }}
          </For>
        </div>
        <Show when={medida()}>
          {(m) => (
            <i
              class="regua-pl"
              data-eixo={m().eixo}
              style={m().eixo === 'c' ? { left: `${m().em + CAB}px` } : { top: `${m().em + ALT}px` }}
            />
          )}
        </Show>
      </div>
    </div>
  );
}
