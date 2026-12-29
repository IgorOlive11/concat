// A imagem e a mao sobre ela. Quem desenha e o motor; aqui ficam as alcas, a area escolhida, o cursor do texto e o rastro do
// pincel, que aparece na hora e vira tinta quando a mao solta.
import { tinta } from '../midia';
import { createEffect, createMemo, createSignal, For, on, onCleanup, onMount, Show } from 'solid-js';
import { Itens, type ItemMenu } from '../../partes';
import { poeNaTela, type Oficina, type Passo } from '../oficina';
import { comFoco, focaTeclado, guardaFoco, recebeImagens, Teclado } from '../Teclado';
import { FERRAMENTAS, passo, todas, type Caixa, type Camada, type Estado, type Opcoes, type P } from './nomes';

const RESPIRO = 32;
const linha = (v: P[], fecha = false) => v.map((p, i) => `${i ? 'L' : 'M'}${p[0]} ${p[1]}`).join('') + (fecha ? 'Z' : '');
const cantos = ([x, y, w, h]: Caixa): P[] => [
  [x, y],
  [x + w / 2, y],
  [x + w, y],
  [x + w, y + h / 2],
  [x + w, y + h],
  [x + w / 2, y + h],
  [x, y + h],
  [x, y + h / 2],
];
const MUDA = ['nwse-resize', 'ns-resize', 'nesw-resize', 'ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize', 'ew-resize'];
const PINTAM = ['pincel', 'borracha', 'carimbo', 'remover'];
type Pedido = { x: number; y: number; w: number; h: number; por: number };
type Gesto = {
  que: 'anda' | 'estica' | 'gira' | 'risca' | 'caixa' | 'mao' | 'texto' | 'corte';
  de: P;
  ate: P;
  tela: P;
  alca: number;
  caixa: Caixa;
  andou: boolean;
  /** Se pegou uma camada que ja estava escolhida. */
  dentro: boolean;
};

export function Folha(p: {
  o: Oficina<Estado>;
  op: Opcoes;
  muda: (o: Partial<Opcoes>) => void;
  zoom: number | null;
  poeZoom: (z: number | null) => void;
  poeEscala: (k: number) => void;
  corte: Caixa | null;
  poeCorte: (c: Caixa | null) => void;
  corta: () => void;
  mascara: boolean;
  menu: () => ItemMenu[];
}) {
  let palco!: HTMLDivElement, folha!: HTMLDivElement, tela!: HTMLCanvasElement;
  const e = () => p.o.e()!;
  const [area, poeArea] = createSignal({ w: 800, h: 500 }),
    [rola, poeRola] = createSignal(0),
    [mao, poeMao] = createSignal<P | null>(null),
    [gesto, poeGesto] = createSignal<Gesto | null>(null),
    [risco, poeRisco] = createSignal<P[]>([]),
    [quad, poeQuad] = createSignal<P[] | null>(null),
    [guias, poeGuias] = createSignal<{ x: number[]; y: number[] }>({ x: [], y: [] }),
    [espaco, poeEspaco] = createSignal(false),
    [menu, poeMenu] = createSignal<{ x: number; y: number } | null>(null);
  const cabe = createMemo(() => Math.max(0.02, Math.min(4, (area().w - RESPIRO * 2) / e().w, (area().h - RESPIRO * 2) / e().h)));
  const k = createMemo(() => p.zoom ?? cabe());
  createEffect(() => p.poeEscala(k()));
  const ferramenta = () => (espaco() ? 'mao' : p.op.ferramenta);

  // ---- o desenho: so o pedaco a vista, na resolucao da tela
  const [onde, poeOnde] = createSignal<Pedido>({ x: 0, y: 0, w: 1, h: 1, por: 1 });
  const pinta = p.o.pintor<Pedido>((d, q) => {
    poeNaTela(tela, d);
    poeOnde(q);
  });
  const pedido = createMemo(
    (): Pedido => {
      rola();
      area();
      const { w, h } = e(),
        por = Math.max(1, Math.floor(1 / (k() * devicePixelRatio)));
      if ((w * h) / (por * por) < 3.2e6 || !folha) return { x: 0, y: 0, w, h, por };
      // Uma folga em volta, para rolar um pouco sem esperar.
      const r = folha.getBoundingClientRect(),
        q = palco.getBoundingClientRect(),
        f = 200 / k(),
        x = Math.max(0, Math.floor((q.left - r.left) / k() - f)),
        y = Math.max(0, Math.floor((q.top - r.top) / k() - f));
      return { x, y, w: Math.min(w - x, Math.ceil(q.width / k() + f * 2)), h: Math.min(h - y, Math.ceil(q.height / k() + f * 2)), por };
    },
    undefined,
    { equals: (a, b) => JSON.stringify(a) === JSON.stringify(b) },
  );
  onMount(() => {
    const o = new ResizeObserver(([r]) => poeArea({ w: r.contentRect.width, h: r.contentRect.height }));
    o.observe(palco);
    onCleanup(() => o.disconnect());
    createEffect(on([pedido, () => e().versao], ([q]) => void pinta(q)));
    palco.addEventListener(
      'wheel',
      (ev) => {
        if (!ev.ctrlKey) return;
        ev.preventDefault();
        aproxima(Math.exp(-ev.deltaY / 400), ev.clientX, ev.clientY);
      },
      { passive: false },
    );
    const solta = (ev: KeyboardEvent) => ev.key === ' ' && poeEspaco(false);
    addEventListener('keyup', solta);
    onCleanup(() => removeEventListener('keyup', solta));
    focaTeclado();
  });
  /** O ponto embaixo do ponteiro fica onde esta. */
  const aproxima = (vezes: number, x: number, y: number) => {
    const q = ponto(x, y);
    p.poeZoom(Math.max(0.02, Math.min(32, k() * vezes)));
    queueMicrotask(() => {
      const r = folha.getBoundingClientRect();
      palco.scrollLeft += r.left + q[0] * k() - x;
      palco.scrollTop += r.top + q[1] * k() - y;
    });
  };
  const ponto = (x: number, y: number): P => {
    const r = folha.getBoundingClientRect();
    return [(x - r.left) / k(), (y - r.top) / k()];
  };

  // ---- quem esta escolhido
  const lista = createMemo(() => todas(e().camadas));
  const presas = () => lista().filter((c) => e().escolhidas.includes(c.id));
  const solta = (c: Camada) => c.name !== 'Background' && !c.adjustment && c.kind !== 'Fill' && !!c.bounds && c.bounds[2] > 0;
  const caixa = createMemo((): Caixa | null => {
    const v = presas();
    if (!v.length || !v.every((c) => solta(c) || c.kind === 'Group')) return null;
    const b = v
      .flatMap((c) => (c.kind === 'Group' ? todas(c.children ?? []) : [c]))
      .filter(solta)
      .map((c) => c.bounds!);
    if (!b.length) return null;
    const x = Math.min(...b.map((r) => r[0])),
      y = Math.min(...b.map((r) => r[1]));
    return [x, y, Math.max(...b.map((r) => r[0] + r[2])) - x, Math.max(...b.map((r) => r[1] + r[3])) - y];
  });
  const mostraAlcas = () => ferramenta() === 'mover' && !e().escreve && !gesto() && !quad() && caixa();
  // A caixa do arrasto fica na tela ate o motor contar onde a camada parou.
  let espera = false;
  createEffect(
    on(p.o.e, () => {
      if (!espera || gesto()) return;
      espera = false;
      poeQuad(null);
    }),
  );
  const giro = (c: Caixa): P => [c[0] + c[2] / 2, c[1] - 24 / k()];
  const perto = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 9 / k();
  const dentro = (q: P, [x, y, w, h]: Caixa) => q[0] >= x && q[0] <= x + w && q[1] >= y && q[1] <= y + h;
  const previa = (...v: Passo[]) => p.o.gesto({ g: 'previa', passos: v });
  const encaixa = (c: Caixa, dx: number, dy: number, livre: boolean) => {
    if (livre) return (poeGuias({ x: [], y: [] }), [Math.round(dx), Math.round(dy)] as P);
    const outras = lista().filter((x) => solta(x) && x.visible && !e().escolhidas.includes(x.id) && x.kind !== 'Group');
    const alvo = (i: 0 | 1) => [
      0,
      (i ? e().h : e().w) / 2,
      i ? e().h : e().w,
      ...outras.flatMap(({ bounds: b }) => [b![i], b![i] + b![i + 2] / 2, b![i] + b![i + 2]]),
    ];
    const um = (i: 0 | 1, d: number): [number, number[]] => {
      const meus = [c[i], c[i] + c[i + 2] / 2, c[i] + c[i + 2]].map((v) => v + d);
      let melhor: [number, number] | null = null;
      for (const m of meus)
        for (const a of alvo(i)) if (Math.abs(a - m) < 6 / k() && (!melhor || Math.abs(a - m) < Math.abs(melhor[0]))) melhor = [a - m, a];
      return melhor ? [Math.round(d + melhor[0]), [melhor[1]]] : [Math.round(d), []];
    };
    const [x, gx] = um(0, dx),
      [y, gy] = um(1, dy);
    poeGuias({ x: gx, y: gy });
    return [x, y] as P;
  };

  // ---- a mao
  const modo = (ev: { shiftKey: boolean; altKey: boolean }) => (ev.shiftKey ? 'add' : ev.altKey ? 'subtract' : p.op.modo);
  const inteira = (v: P[]) => v.map(([x, y]) => [Math.round(x * 10) / 10, Math.round(y * 10) / 10]);
  /** Pintar pede uma camada de pontos: sobre foto, texto ou ajuste, a tinta vai para uma camada nova em cima. */
  const comPontos = (...v: Passo[]): Passo[] =>
    p.mascara || lista().find((c) => c.id === e().ativa)?.kind === 'Pixel' ? v : [passo('layer.new.layer'), ...v];
  const desce = async (ev: PointerEvent) => {
    poeMenu(null);
    if (ev.button === 2) return;
    ev.preventDefault();
    palco.setPointerCapture(ev.pointerId);
    const q = ponto(ev.clientX, ev.clientY),
      f = ev.button === 1 ? 'mao' : ferramenta();
    const comeca = (que: Gesto['que'], mais: Partial<Gesto> = {}) =>
      poeGesto({
        que,
        de: q,
        ate: q,
        tela: [ev.clientX, ev.clientY],
        alca: -1,
        caixa: caixa() ?? [0, 0, 0, 0],
        andou: false,
        dentro: false,
        ...mais,
      });
    focaTeclado();
    if (f === 'mao') return comeca('mao');
    // Quem esta escrevendo clica dentro do texto para mudar o cursor, e fora para sair.
    const t = e().escreve;
    if (t) {
      const c = lista().find((x) => x.id === t.camada),
        b = c?.bounds,
        folga = 12 / k();
      if (!b || dentro(q, [b[0] - folga, b[1] - folga, b[2] + folga * 2, b[3] + folga * 2])) {
        p.o.gesto({
          g: 'ponteiro',
          faz: ev.detail === 2 ? 'duplo' : ev.detail > 2 ? 'triplo' : 'desce',
          x: q[0],
          y: q[1],
          shift: ev.shiftKey,
        });
        return comeca('texto');
      }
      p.o.gesto({ g: 'sai' });
      if (f === 'texto') return;
    }
    if (f === 'mover') {
      const c = caixa();
      if (c) {
        if (perto(q, giro(c))) return comeca('gira');
        const alca = cantos(c).findIndex((x) => perto(x, q));
        if (alca >= 0) return comeca('estica', { alca });
      }
      const naCaixa = !!c && dentro(q, c);
      comeca('anda', { dentro: naCaixa });
      if (naCaixa && !ev.shiftKey && ev.detail < 2) return;
      await pega(q, ev);
      return;
    }
    if (f === 'conta') return void apanha(q);
    if (f === 'varinha') {
      return void p.o.manda('select.magicWand', {
        x: Math.floor(q[0]),
        y: Math.floor(q[1]),
        tolerance: p.op.tolerancia,
        contiguous: p.op.junto,
        sampleAllLayers: true,
        mode: modo(ev),
      });
    }
    if (f === 'carimbo' && ev.altKey) return void p.muda({ origem: q });
    if (f === 'carimbo' && !p.op.origem) return;
    if (f === 'cortar') {
      const c = p.corte,
        alca = c ? cantos(c).findIndex((x) => perto(x, q)) : -1;
      return comeca('corte', { alca, dentro: !!c && dentro(q, c), caixa: c ?? [0, 0, 0, 0] });
    }
    if (f === 'laco' || PINTAM.includes(f)) {
      poeRisco([q]);
      return comeca('risca');
    }
    comeca('caixa');
  };
  /** Escolhe a camada embaixo do ponteiro; dois cliques num texto comecam a escrever. */
  const pega = async (q: P, ev: PointerEvent) => {
    const r = await p.o
      .pergunta<{ layer?: number }>('layer.pickAt', { x: Math.floor(q[0]), y: Math.floor(q[1]), select: false })
      .catch(() => null);
    const c = lista().find((x) => x.id === r?.layer);
    if (!c) return;
    if (ev.detail === 2 && c.kind === 'Type') return void p.o.gesto({ g: 'escrever', camada: c.id, x: q[0], y: q[1] });
    if (!e().escolhidas.includes(c.id) || ev.shiftKey)
      await p.o.manda('layer.select', { layer: c.id, mode: ev.shiftKey ? 'toggle' : 'replace' });
    const g = gesto();
    if (g?.que === 'anda') poeGesto({ ...g, caixa: caixa() ?? g.caixa, dentro: !!caixa() });
  };
  const apanha = async (q: P) => {
    const r = await p.o
      .pergunta<{ hex?: string; rgb?: number[] }>('document.sampleColor', { x: Math.floor(q[0]), y: Math.floor(q[1]), size: 3 })
      .catch(() => null);
    const cor =
      r?.hex ??
      (r?.rgb &&
        `#${r.rgb
          .slice(0, 3)
          .map((n) => Math.round(n).toString(16).padStart(2, '0'))
          .join('')}`);
    if (cor) await p.o.manda('tools.setColors', { foreground: cor });
  };
  const anda = (ev: PointerEvent) => {
    const q = ponto(ev.clientX, ev.clientY);
    poeMao(q);
    const g = gesto();
    if (!g) return;
    const [dx, dy] = [q[0] - g.de[0], q[1] - g.de[1]],
      andou = g.andou || Math.hypot(ev.clientX - g.tela[0], ev.clientY - g.tela[1]) > 3;
    if (g.que === 'mao') {
      palco.scrollLeft -= ev.movementX;
      palco.scrollTop -= ev.movementY;
      return;
    }
    if (!andou) return;
    poeGesto({ ...g, ate: q, andou });
    if (g.que === 'texto') p.o.gesto({ g: 'ponteiro', faz: 'arrasta', x: q[0], y: q[1] });
    if (g.que === 'risca') {
      const v = ev.getCoalescedEvents?.() ?? [ev];
      poeRisco((r) => [...r, ...v.map((x) => ponto(x.clientX, x.clientY))]);
    }
    if (g.que === 'anda' && g.dentro) {
      const [x, y] = ev.shiftKey ? (Math.abs(dx) > Math.abs(dy) ? [dx, 0] : [0, dy]) : [dx, dy];
      const [mx, my] = encaixa(g.caixa, x, y, ev.ctrlKey);
      poeQuad(cantos([g.caixa[0] + mx, g.caixa[1] + my, g.caixa[2], g.caixa[3]]).filter((_, i) => !(i % 2)));
      previa(passo('layer.translate', { dx: mx, dy: my }));
    }
    if (g.que === 'estica') {
      const n = estica(g.caixa, g.alca, dx, dy, g.alca % 2 === 0 && !ev.shiftKey, ev.altKey);
      const v = cantos(n).filter((_, i) => !(i % 2));
      poeQuad(v);
      const [x, y, w, h] = g.caixa;
      previa(passo('edit.transform', { rect: [x, y, x + w, y + h], quad: v }));
    }
    if (g.que === 'gira') {
      const [x, y, w, h] = g.caixa,
        c: P = [x + w / 2, y + h / 2];
      let a = (Math.atan2(q[1] - c[1], q[0] - c[0]) * 180) / Math.PI + 90;
      a = Math.round(ev.shiftKey ? Math.round(a / 15) * 15 : a);
      const r = (a * Math.PI) / 180,
        [s, o] = [Math.sin(r), Math.cos(r)];
      poeQuad(
        cantos(g.caixa)
          .filter((_, i) => !(i % 2))
          .map(([px, py]) => [c[0] + (px - c[0]) * o - (py - c[1]) * s, c[1] + (px - c[0]) * s + (py - c[1]) * o]),
      );
      previa(passo('edit.transform', { rotate: a }));
    }
    if (g.que === 'corte') {
      const dentroDe = ([x, y, w, h]: Caixa): Caixa => {
        const a = Math.max(0, x),
          b = Math.max(0, y);
        return [a, b, Math.max(1, Math.min(e().w, x + w) - a), Math.max(1, Math.min(e().h, y + h) - b)];
      };
      const r = p.op.proporcao;
      if (g.alca >= 0) {
        const n = estica(g.caixa, g.alca, dx, dy, !!r || ev.shiftKey, false);
        p.poeCorte(dentroDe(n));
      } else if (g.dentro) {
        const [x, y, w, h] = g.caixa;
        p.poeCorte([Math.max(0, Math.min(e().w - w, x + dx)), Math.max(0, Math.min(e().h - h, y + dy)), w, h]);
      } else p.poeCorte(dentroDe(entre(g.de, q, r || (ev.shiftKey ? 1 : 0))));
    }
  };
  const estica = ([x, y, w, h]: Caixa, i: number, dx: number, dy: number, prende: boolean, meio: boolean): Caixa => {
    const esq = [0, 6, 7].includes(i),
      dir = [2, 3, 4].includes(i),
      cima = [0, 1, 2].includes(i),
      baixo = [4, 5, 6].includes(i),
      m = meio ? 2 : 1;
    let nw = Math.max(1, w + (dir ? dx : esq ? -dx : 0) * m),
      nh = Math.max(1, h + (baixo ? dy : cima ? -dy : 0) * m);
    if (prende) {
      const s = i % 2 ? (i === 1 || i === 5 ? nh / h : nw / w) : Math.max(nw / w, nh / h);
      [nw, nh] = [w * s, h * s];
    }
    if (meio) return [x + (w - nw) / 2, y + (h - nh) / 2, nw, nh];
    return [esq ? x + w - nw : i % 2 && !dir ? x + (w - nw) / 2 : x, cima ? y + h - nh : i % 2 && !baixo ? y + (h - nh) / 2 : y, nw, nh];
  };
  /** O retangulo entre dois pontos, na proporcao pedida. */
  const entre = (a: P, b: P, proporcao = 0): Caixa => {
    let w = Math.abs(b[0] - a[0]),
      h = Math.abs(b[1] - a[1]);
    if (proporcao) [w, h] = w / proporcao > h ? [w, w / proporcao] : [h * proporcao, h];
    return [b[0] < a[0] ? a[0] - w : a[0], b[1] < a[1] ? a[1] - h : a[1], w, h];
  };
  const sobe = async (ev: PointerEvent) => {
    const g = gesto(),
      v = risco();
    poeGesto(null);
    poeGuias({ x: [], y: [] });
    if (!g) return;
    const f = ferramenta();
    if (g.que === 'anda' || g.que === 'estica' || g.que === 'gira') {
      if (g.andou) {
        espera = true;
        p.o.gesto({ g: 'firma' });
      } else if (g.que === 'anda' && g.dentro && !ev.shiftKey) await pega(g.de, ev);
      return;
    }
    if (g.que === 'risca') {
      poeRisco(v);
      await risca(f, v, ev);
      return void poeRisco([]);
    }
    if (g.que === 'caixa') await fechaCaixa(f, g, ev);
  };
  const risca = async (f: string, v: P[], ev: PointerEvent) => {
    const points = inteira(v.length > 1 ? v : [v[0], v[0]]);
    if (f === 'laco') {
      if (v.length > 3) await p.o.manda('select.lasso', { points, mode: modo(ev), feather: p.op.suave });
      else await p.o.manda('select.deselect');
      return;
    }
    const pincel = { points, size: p.op.tamanho, hardness: p.op.dureza / 100, opacity: p.op.opacidade / 100 };
    if (p.mascara && (f === 'pincel' || f === 'borracha'))
      return void (await p.o.manda('paint.stroke', { ...pincel, target: 'mask', color: f === 'pincel' ? tinta('white') : tinta('black') }));
    if (f === 'pincel') await p.o.passos(comPontos(passo('paint.stroke', { ...pincel, color: e().cores.frente })));
    if (f === 'borracha') {
      const c = lista().find((x) => x.id === e().ativa);
      // Apagar numa foto ou num texto esconde pela mascara: nada se perde.
      if (c?.kind === 'Pixel') await p.o.manda('paint.stroke', { ...pincel, erase: true });
      else
        await p.o.passos([
          ...(c?.hasMask ? [] : [passo('layer.layerMask.revealAll')]),
          passo('paint.stroke', { ...pincel, target: 'mask', color: tinta('black') }),
        ]);
    }
    if (f === 'remover')
      await p.o.manda('paint.remove', { points, size: p.op.tamanho, hardness: 1, sampleAllLayers: true, newLayer: true });
    if (f === 'carimbo') {
      const o = p.op.origem!;
      await p.o.passos(comPontos(passo('paint.cloneStamp', { ...pincel, offset: [o[0] - v[0][0], o[1] - v[0][1]], sampleLayer: 'all' })));
    }
  };
  const fechaCaixa = async (f: string, g: Gesto, ev: PointerEvent) => {
    const b = entre(g.de, g.ate, ev.shiftKey && f !== 'area' ? 1 : 0),
      [x, y, w, h] = b.map(Math.round);
    if (f === 'area') {
      if (!g.andou) return void (await p.o.manda('select.deselect'));
      await p.o.manda('select.rect', {
        x,
        y,
        width: Math.max(1, w),
        height: Math.max(1, h),
        mode: modo(ev),
        ellipse: p.op.area === 'ellipse',
        feather: p.op.suave,
      });
    }
    if (f === 'balde') {
      if (p.op.degrade) {
        if (g.andou)
          await p.o.passos(
            comPontos(
              passo('paint.gradient', {
                from: g.de,
                to: g.ate,
                style: p.op.degrade,
                colors: [e().cores.frente, e().cores.fundo],
                opacity: p.op.opacidade,
              }),
            ),
          );
        return;
      }
      await p.o.passos(
        comPontos(
          passo('paint.bucket', {
            x: Math.floor(g.de[0]),
            y: Math.floor(g.de[1]),
            tolerance: p.op.tolerancia,
            contiguous: p.op.junto,
            sampleAllLayers: true,
            opacity: p.op.opacidade,
            color: e().cores.frente,
          }),
        ),
      );
    }
    if (f === 'forma') {
      const [bx, by, bw, bh] = g.andou ? [x, y, w, h] : [x - 100, y - 100, 200, 200];
      if (p.op.forma === 'line')
        await p.o.manda('shape.create', {
          kind: 'line',
          from: g.de,
          to: g.andou ? (ev.shiftKey ? reta(g.de, g.ate) : g.ate) : [g.de[0] + 200, g.de[1]],
          weight: Math.max(1, p.op.tamanho / 6),
          fill: e().cores.frente,
        });
      else
        await p.o.manda('shape.create', {
          kind: p.op.forma,
          rect: [bx, by, Math.max(1, bw), Math.max(1, bh)],
          fill: e().cores.frente,
          ...(p.op.forma === 'roundedRect' ? { radii: Math.min(24, bw / 4, bh / 4) } : {}),
        });
      p.muda({ ferramenta: 'mover' });
    }
    if (f === 'texto') {
      const r = await p.o.pergunta<{ layer: number }>('type.hitTest', { x: g.de[0], y: g.de[1] }).catch(() => null);
      if (!g.andou && r) return void p.o.gesto({ g: 'escrever', camada: r.layer, x: g.de[0], y: g.de[1] });
      const size = Math.max(12, Math.round((e().h * 0.07 * 72) / e().dpi));
      const n = await p.o.manda<{ layer: number }>('type.create', {
        x: g.de[0],
        y: g.de[1],
        text: 'Texto',
        size,
        color: e().cores.frente,
        ...(g.andou && w > 20 ? { box: [x, y, w, Math.max(h, 20)] } : {}),
      });
      if (n) p.o.gesto({ g: 'escrever', camada: n.layer });
    }
  };
  const reta = (a: P, b: P): P => (Math.abs(b[0] - a[0]) > Math.abs(b[1] - a[1]) ? [b[0], a[1]] : [a[0], b[1]]);

  // ---- o teclado
  const antes = (ev: KeyboardEvent, letra: boolean) => {
    if (e().escreve) return false;
    const ctrl = ev.ctrlKey || ev.metaKey,
      t = ev.key.toLowerCase();
    if (letra) {
      if (t === ' ') poeEspaco(true);
      if (t === '[' || t === ']') p.muda({ tamanho: Math.max(1, Math.round(p.op.tamanho * (t === ']' ? 1.2 : 1 / 1.2))) });
      if (t === 'x') void p.o.manda('tools.swapColors');
      if (t === 'd') void p.o.manda('tools.defaultColors');
      const f = FERRAMENTAS.find((x) => x[3] === t);
      if (f) p.muda({ ferramenta: f[0] });
      return true;
    }
    const seta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[ev.key];
    if (seta && caixa()) {
      const n = ev.shiftKey ? 10 : 1;
      void p.o.manda('layer.translate', { dx: seta[0] * n, dy: seta[1] * n });
    } else if (ev.key === 'Delete' || ev.key === 'Backspace') void (e().selecao ? p.o.manda('edit.clear') : p.o.manda('layer.delete'));
    else if (ev.key === 'Enter') {
      if (p.corte) p.corta();
    } else if (ev.key === 'Escape') {
      p.o.gesto({ g: 'larga' });
      poeGesto(null);
      poeQuad(null);
      poeRisco([]);
      if (p.corte) p.muda({ ferramenta: 'mover' });
      else if (e().selecao) void p.o.manda('select.deselect');
    } else if (ctrl && t === 'z') void (ev.shiftKey ? p.o.refaz() : p.o.desfaz());
    else if (ctrl && t === 'y') p.o.refaz();
    else if (ctrl && t === 'a') void p.o.manda('select.all');
    else if (ctrl && t === 'd') void p.o.manda('select.deselect');
    else if (ctrl && t === 'j') void p.o.manda(e().selecao ? 'layer.new.layerViaCopy' : 'layer.duplicate');
    else if (ctrl && t === 'g') void p.o.manda(ev.shiftKey ? 'layer.ungroupLayers' : 'layer.groupLayers');
    else if (ctrl && t === 'i') void p.o.manda(ev.shiftKey ? 'select.inverse' : 'image.adjustments.invert');
    else if (ctrl && (t === '=' || t === '+')) p.poeZoom(Math.min(32, k() * 1.25));
    else if (ctrl && t === '-') p.poeZoom(Math.max(0.02, k() / 1.25));
    else if (ctrl && t === '0') p.poeZoom(null);
    else return false;
    return true;
  };
  const cursor = () => {
    const f = ferramenta(),
      q = mao(),
      c = mostraAlcas();
    if (f === 'mao') return gesto() ? 'grabbing' : 'grab';
    if (e().escreve || f === 'texto') return 'text';
    if (c && q) {
      if (perto(q, giro(c))) return 'grab';
      const i = cantos(c).findIndex((x) => perto(x, q));
      if (i >= 0) return MUDA[i];
      if (dentro(q, c)) return 'move';
    }
    if (f === 'mover') return 'default';
    return PINTAM.includes(f) ? 'none' : 'crosshair';
  };
  const px = (n: number) => n / k();
  const caixaDoGesto = () => {
    const g = gesto();
    return g?.que === 'caixa' && g.andou ? entre(g.de, g.ate) : null;
  };
  return (
    <div
      class="sl-palco im-palco"
      ref={palco}
      style={{ cursor: cursor() }}
      onMouseDown={guardaFoco}
      onPointerDown={(ev) => void desce(ev)}
      onPointerMove={anda}
      onPointerUp={(ev) => void sobe(ev)}
      onPointerLeave={() => poeMao(null)}
      onPointerCancel={() => {
        p.o.gesto({ g: 'larga' });
        poeGesto(null);
        poeQuad(null);
        poeRisco([]);
      }}
      onScroll={() => poeRola((n) => n + 1)}
      onContextMenu={(ev) => {
        ev.preventDefault();
        poeMenu({ x: ev.clientX, y: ev.clientY });
      }}
      onDragOver={(ev) => ev.preventDefault()}
      onDrop={(ev) => {
        ev.preventDefault();
        void recebeImagens(p.o, [...(ev.dataTransfer?.files ?? [])]);
      }}
    >
      <Teclado
        o={p.o}
        nome={`Imagem, ${e().w} por ${e().h}`}
        escreve={() => !!e().escreve}
        temTrecho={() => (e().escreve ? e().escreve!.de !== e().escreve!.ate : e().escolhidas.length > 0)}
        antes={antes}
      />
      <div class="sl-centro" style={{ 'min-width': `${e().w * k() + RESPIRO * 2}px`, 'min-height': `${e().h * k() + RESPIRO * 2}px` }}>
        <div class="im-folha" ref={folha} style={{ width: `${e().w * k()}px`, height: `${e().h * k()}px` }}>
          <canvas
            ref={tela}
            aria-hidden="true"
            classList={{ perto: k() >= 2 }}
            style={{
              left: `${onde().x * k()}px`,
              top: `${onde().y * k()}px`,
              width: `${onde().w * k()}px`,
              height: `${onde().h * k()}px`,
            }}
          />
          <svg class="sl-marcas" viewBox={`0 0 ${e().w} ${e().h}`} aria-hidden="true">
            <Show when={!gesto() && e().selecao}>
              {(s) => (
                <>
                  <path class="im-area" d={s().risco} />
                  <path class="im-area claro" d={s().risco} />
                </>
              )}
            </Show>
            <For each={guias().x}>{(x) => <path class="sl-guia" d={`M${x} 0V${e().h}`} />}</For>
            <For each={guias().y}>{(y) => <path class="sl-guia" d={`M0 ${y}H${e().w}`} />}</For>
            <Show when={mostraAlcas()}>
              {(c) => (
                <>
                  <path class="sl-caixa" d={linha([cantos(c())[1], giro(c())])} />
                  <path class="sl-caixa" d={linha(cantos(c()), true)} />
                  <circle class="sl-alca" cx={giro(c())[0]} cy={giro(c())[1]} r={px(5)} />
                  <For each={cantos(c())}>
                    {(q) => <rect class="sl-alca" x={q[0] - px(4)} y={q[1] - px(4)} width={px(8)} height={px(8)} rx={px(1.5)} />}
                  </For>
                </>
              )}
            </Show>
            <Show when={quad()}>{(v) => <path class="sl-caixa" d={linha(v(), true)} />}</Show>
            <Show when={caixaDoGesto()} keyed>
              {([x, y, w, h]) =>
                ferramenta() === 'balde' ? (
                  p.op.degrade ? (
                    <path class="sl-caixa" d={linha([gesto()!.de, gesto()!.ate])} />
                  ) : null
                ) : ferramenta() === 'forma' && p.op.forma === 'line' ? (
                  <path class="sl-caixa" d={linha([gesto()!.de, gesto()!.ate])} />
                ) : (ferramenta() === 'area' ? p.op.area : p.op.forma) === 'ellipse' && ferramenta() !== 'texto' ? (
                  <ellipse class="sl-laco" cx={x + w / 2} cy={y + h / 2} rx={w / 2} ry={h / 2} />
                ) : (
                  <rect class="sl-laco" x={x} y={y} width={w} height={h} />
                )
              }
            </Show>
            <Show when={risco().length > 1}>
              <Show
                when={ferramenta() === 'laco'}
                fallback={
                  <path
                    class="im-rastro"
                    d={linha(risco())}
                    style={{
                      'stroke-width': `${p.op.tamanho}px`,
                      stroke: ferramenta() === 'pincel' && !p.mascara ? e().cores.frente : 'var(--a2)',
                      opacity: ferramenta() === 'pincel' && !p.mascara ? p.op.opacidade / 100 : 0.4,
                    }}
                  />
                }
              >
                <path class="sl-laco" d={linha(risco(), true)} />
              </Show>
            </Show>
            <Show when={PINTAM.includes(ferramenta()) && mao()}>
              {(q) => (
                <>
                  <circle class="im-bico" cx={q()[0]} cy={q()[1]} r={p.op.tamanho / 2} />
                  <circle class="im-bico claro" cx={q()[0]} cy={q()[1]} r={p.op.tamanho / 2} />
                </>
              )}
            </Show>
            <Show when={ferramenta() === 'carimbo' && p.op.origem}>
              {(q) => <path class="sl-guia" d={`M${q()[0] - px(8)} ${q()[1]}h${px(16)}M${q()[0]} ${q()[1] - px(8)}v${px(16)}`} />}
            </Show>
            <Show when={p.corte} keyed>
              {([x, y, w, h]) => (
                <>
                  <path class="im-fora" fill-rule="evenodd" d={`M0 0H${e().w}V${e().h}H0ZM${x} ${y}V${y + h}H${x + w}V${y}Z`} />
                  <path
                    class="im-tercos"
                    d={`M${x + w / 3} ${y}v${h}M${x + (2 * w) / 3} ${y}v${h}M${x} ${y + h / 3}h${w}M${x} ${y + (2 * h) / 3}h${w}`}
                  />
                  <rect class="sl-caixa" x={x} y={y} width={w} height={h} />
                  <For each={cantos([x, y, w, h])}>
                    {(q) => <rect class="sl-alca" x={q[0] - px(4)} y={q[1] - px(4)} width={px(8)} height={px(8)} />}
                  </For>
                </>
              )}
            </Show>
            <For each={e().escreve?.areas}>{(a) => <path class="sl-trecho" d={linha(a, true)} />}</For>
            <Show when={comFoco() && e().escreve && e().escreve!.de === e().escreve!.ate && e().escreve!.cursor} keyed>
              {(c) => <path class="sl-cursor" d={linha(c)} />}
            </Show>
          </svg>
        </div>
      </div>
      <Show when={menu()} keyed>
        {(m) => (
          <Itens
            em={() => ({ left: m.x, right: m.x, top: m.y, bottom: m.y })}
            itens={p.menu()}
            fecha={() => (poeMenu(null), focaTeclado())}
          />
        )}
      </Show>
    </div>
  );
}
