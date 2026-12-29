// A linha do tempo: trilhas, clipes com miniatura e onda, corte, aparo e ima.
import { createEffect, createMemo, createSignal, For, on, onCleanup, onMount, Show } from 'solid-js';
import { Botao, BotaoIcone, Divisa, Icone, Itens, Menu, type ItemMenu, type NomeIcone } from '../../partes';
import { deBase64 } from '../midia';
import { relogio, type Clipe, type Fala, type Midia, type Trilha, type Troca } from './filme';
import type { Mesa } from './mesa';
import { nomeEfeito } from './nomes';

const CABECA = 132;
export const ICONE: Record<Clipe['tipo'], NomeIcone> = {
  video: 'video',
  foto: 'imagem',
  texto: 'texto',
  forma: 'forma',
  som: 'som',
  cor: 'balde',
  ajuste: 'ajustes',
  grupo: 'caixa',
};
/** O que esta sendo arrastado do acervo para ca. O navegador nao conta o que e ate soltar. */
export const [voando, poeVoando] = createSignal<{ midia?: Midia; troca?: string } | null>(null);

// ---- miniaturas e ondas: pedidas uma vez, guardadas enquanto o app vive
const fotos = new Map<string, string>();
const ondas = new Map<string, Promise<Uint8Array>>();
const [chegou, avisa] = createSignal(0);
function Fita(p: { m: Mesa; midia: Midia; clipe: Clipe; ppq: number; alto: number; de: number; ate: number }) {
  const larg = () => Math.max(24, Math.round((p.alto * (p.midia.w ?? 16)) / (p.midia.h ?? 9)));
  // Um lugar para cada miniatura que cabe no pedaco visivel do clipe.
  const lugares = createMemo(() => {
    const l = larg(),
      fim = p.clipe.dura * p.ppq,
      v: { x: number; s: number }[] = [];
    for (let x = Math.max(0, Math.floor(p.de / l) * l); x < Math.min(fim, p.ate); x += l) {
      const s = p.midia.tipo === 'foto' ? 0 : p.clipe.ini + (((p.clipe.volta ? fim - x : x) + l / 2) / p.ppq / p.m.fps()) * p.clipe.vel;
      v.push({ x, s: Math.min(Math.max(0, Math.round(s * 4) / 4), Math.max(0, p.midia.segundos - 0.1)) });
    }
    return v;
  });
  const chave = (s: number) => `${p.m.projeto}/${p.midia.caminho || p.midia.id}@${s}`;
  let espera = 0;
  createEffect(() => {
    const faltam = [...new Set(lugares().map((l) => l.s))].filter((s) => !fotos.has(chave(s)));
    clearTimeout(espera);
    if (!faltam.length) return;
    espera = window.setTimeout(async () => {
      for (const s of faltam) fotos.set(chave(s), '');
      const r = await p.m.fala<string[]>('tira', { midia: p.midia.id, segundos: faltam, alto: 56 }).catch(() => []);
      faltam.forEach((s, i) => r[i] && fotos.set(chave(s), `data:image/jpeg;base64,${r[i]}`));
      avisa((n) => n + 1);
    }, 120);
  });
  onCleanup(() => clearTimeout(espera));
  return (
    <span class="vd-fita" aria-hidden="true">
      <For each={lugares()}>
        {(l) => (
          <Show when={(chegou(), fotos.get(chave(l.s)))}>
            {(u) => <img src={u()} alt="" draggable={false} style={{ left: `${l.x}px`, width: `${larg()}px` }} />}
          </Show>
        )}
      </For>
    </span>
  );
}
function Onda(p: { m: Mesa; midia: Midia; clipe: Clipe; ppq: number; de: number; ate: number }) {
  let tela!: HTMLCanvasElement;
  const [pontos, poe] = createSignal<Uint8Array | null>(null);
  onMount(() => {
    const k = `${p.m.projeto}/${p.midia.caminho}`;
    let r = ondas.get(k);
    if (!r) {
      r = p.m.fala<string>('onda', { midia: p.midia.id, porSegundo: 50 }).then(deBase64);
      ondas.set(k, r);
      r.catch(() => ondas.delete(k));
    }
    void r.then(poe, () => {});
  });
  const faixa = createMemo(() => {
    const de = Math.max(0, p.de),
      ate = Math.min(p.clipe.dura * p.ppq, p.ate);
    return { de, l: Math.max(1, Math.ceil(ate - de)) };
  });
  createEffect(() => {
    const v = pontos(),
      { de, l } = faixa(),
      c = p.clipe,
      ganho = 10 ** (((c.volume ?? 0) + c.ganho) / 20);
    if (!v) return;
    const h = tela.clientHeight || 40,
      k = Math.min(2, devicePixelRatio);
    tela.width = l * k;
    tela.height = h * k;
    const d = tela.getContext('2d')!;
    d.scale(k, k);
    d.fillStyle = getComputedStyle(tela).color;
    const porPonto = (50 * c.vel) / p.ppq / p.m.fps();
    for (let x = 0; x < l; x += 2) {
      const a = c.ini * 50 + (c.volta ? c.dura * p.ppq - de - x : de + x) * porPonto;
      let m = 0;
      for (let i = Math.floor(a); i <= a + porPonto * 2 && i < v.length; i++) m = Math.max(m, v[i] ?? 0);
      const y = Math.max(1, Math.min(h, (m / 255) * h * ganho ** 0.6));
      d.fillRect(x, (h - y) / 2, 1.3, y);
    }
  });
  return <canvas class="vd-onda" ref={tela} style={{ left: `${faixa().de}px`, width: `${faixa().l}px` }} aria-hidden="true" />;
}

type Arrasto = { modo: 'move' | 'in' | 'out'; ids: number[]; dq: number; trilha: string | number | null; copia: boolean };
export function Linha(p: { m: Mesa }) {
  const m = p.m;
  let caixa!: HTMLDivElement;
  const [ppq, poePpq] = createSignal(4),
    [rola, poeRola] = createSignal({ x: 0, l: 800 }),
    [arrasto, poeArrasto] = createSignal<Arrasto | null>(null),
    [linhaIma, poeIma] = createSignal<number | null>(null),
    [alvo, poeAlvo] = createSignal<{ trilha: string | number; q: number; dura: number } | null>(null),
    [menu, abreMenu] = createSignal<{ x: number; y: number; itens: ItemMenu[] } | null>(null),
    [laco, poeLaco] = createSignal<[number, number, number, number] | null>(null);
  const e = () => m.e()!;
  const total = createMemo(() => Math.max(e().dura + 10 * m.fps(), (rola().l - CABECA) / ppq()));
  // Em cima fica quem aparece na frente, como no quadro.
  const daTela = createMemo(() =>
    [...e().video].map((t, i) => ({ t, nome: i ? `Vídeo ${i + 1}` : 'Principal', ref: `V${i + 1}` })).reverse(),
  );
  const daSom = createMemo(() => e().audio.map((t, i) => ({ t, nome: `Som ${i + 1}`, ref: `A${i + 1}` })));
  const baixa = (t: Trilha) =>
    t.clipes.length > 0 && t.clipes.every((c) => c.tipo === 'texto' || c.tipo === 'forma' || c.tipo === 'ajuste');

  const mede = () => poeRola({ x: caixa.scrollLeft, l: caixa.clientWidth });
  onMount(() => {
    const o = new ResizeObserver(mede);
    o.observe(caixa);
    onCleanup(() => o.disconnect());
  });
  /** Ajusta o zoom para o filme inteiro caber. */
  const cabeTudo = () => poePpq(Math.max(0.02, Math.min(40, (caixa.clientWidth - CABECA - 60) / Math.max(m.fps(), e().dura))));
  let jaCoube = false;
  createEffect(() => {
    if (!jaCoube && e().dura && rola().l) {
      jaCoube = true;
      cabeTudo();
    }
  });
  const amplia = (k: number, emX = CABECA + (m.agora() * ppq() - caixa.scrollLeft)) => {
    const q = (caixa.scrollLeft + emX - CABECA) / ppq();
    poePpq((v) => Math.max(0.02, Math.min(40, v * k)));
    caixa.scrollLeft = q * ppq() - emX + CABECA;
    mede();
  };
  // A janela acompanha a agulha: tocando, vira a pagina; parada, vai ate onde ela pulou.
  createEffect(
    on(m.agora, (q) => {
      const x = q * ppq() - caixa.scrollLeft,
        fim = caixa.clientWidth - CABECA;
      // O clipe novo ainda pode estar crescendo a linha: espera ela medir.
      if (x < 0 || x > fim - (m.tocando() ? 30 : 0))
        requestAnimationFrame(() => (caixa.scrollLeft = Math.max(0, q * ppq() - (m.tocando() ? 40 : fim / 2))));
    }),
  );
  const qDe = (x: number) => (x - caixa.getBoundingClientRect().left + caixa.scrollLeft - CABECA) / ppq();
  const pontos = (fora: number[]) => [
    0,
    m.agora(),
    ...e().marcas.map((x) => x.de),
    ...m.trilhas().flatMap((t) => t.clipes.filter((c) => !fora.includes(c.id)).flatMap((c) => [c.de, c.de + c.dura])),
  ];
  const [ima, poeLigaIma] = createSignal(true);
  /** Gruda no ponto mais perto. Devolve quanto falta para chegar nele. */
  const gruda = (candidatos: number[], v: number[]) => {
    if (!ima()) return 0;
    let melhor = 0,
      menor = 9 / ppq(),
      onde: number | null = null;
    for (const c of candidatos)
      for (const x of v)
        if (Math.abs(x - c) < menor) {
          menor = Math.abs(x - c);
          melhor = x - c;
          onde = x;
        }
    poeIma(onde);
    return melhor;
  };
  const trilhaEm = (y: number): { ref: string; id: number; som: boolean } | 'nova-video' | 'nova-som' | null => {
    for (const l of caixa.querySelectorAll<HTMLElement>('[data-ref]')) {
      const r = l.getBoundingClientRect();
      if (y >= r.top && y < r.bottom) return { ref: l.dataset.ref!, id: +l.dataset.id!, som: l.dataset.ref![0] === 'A' };
    }
    const v = caixa.querySelector('[data-ref^="V"]')?.getBoundingClientRect();
    return v && y < v.top ? 'nova-video' : 'nova-som';
  };
  const anda = (ev: PointerEvent, mexe: (x: PointerEvent) => void, fim: (x: PointerEvent) => void) => {
    const b = ev.currentTarget as HTMLElement;
    b.setPointerCapture(ev.pointerId);
    b.addEventListener('pointermove', mexe);
    b.addEventListener(
      'pointerup',
      (x) => {
        b.removeEventListener('pointermove', mexe);
        fim(x);
      },
      { once: true },
    );
  };
  const pega = (ev: PointerEvent, c: Clipe, t: Trilha, modo: Arrasto['modo']) => {
    if (ev.button) return;
    ev.stopPropagation();
    if (!m.sel().clipes.includes(c.id)) m.escolhe([c.id], ev.ctrlKey || ev.metaKey || ev.shiftKey);
    else if (ev.ctrlKey || ev.metaKey) return m.escolhe([c.id], true);
    if (t.trava) return;
    m.para();
    const x0 = ev.clientX,
      y0 = ev.clientY;
    const ids = modo === 'move' ? m.comPar(m.sel().clipes) : [c.id];
    const meus = ids.map((i) => m.clipes().get(i)!.c);
    const fixos = pontos(m.comPar(ids));
    const menor = Math.min(...meus.map((x) => x.de));
    let mexeu = false;
    anda(
      ev,
      (x) => {
        if (!mexeu && Math.hypot(x.clientX - x0, x.clientY - y0) < 4) return;
        mexeu = true;
        let dq = (x.clientX - x0) / ppq();
        if (modo === 'move') {
          dq = Math.round(
            dq +
              gruda(
                meus.flatMap((k) => [k.de + dq, k.de + k.dura + dq]),
                fixos,
              ),
          );
          dq = Math.max(-menor, dq);
          const s = trilhaEm(x.clientY),
            som = c.tipo === 'som';
          const vai = s === null ? null : typeof s === 'string' ? ((s === 'nova-som') === som ? 'new' : null) : s.som === som ? s.id : null;
          // Na fila o clipe entra numa emenda: a linha mostra qual.
          const alvo = vai ?? t.id;
          if (m.magnetico() && alvo === m.principal()?.id && !som && !x.altKey)
            poeIma(
              m.emenda(
                meus.filter((k) => k.tipo !== 'som').map((k) => k.id),
                c.de + dq + c.dura / 2,
              ).em,
            );
          poeArrasto({ modo, ids, dq, trilha: vai === t.id ? null : vai, copia: x.altKey });
        } else {
          const ponta = modo === 'in' ? c.de : c.de + c.dura;
          dq = Math.round(dq + gruda([ponta + dq], fixos));
          dq = modo === 'in' ? Math.min(c.dura - 1, Math.max(-c.de, dq)) : Math.max(1 - c.dura, dq);
          const md = m.midia(c.midia);
          if (md && (md.tipo === 'video' || md.tipo === 'som')) {
            const sobra = modo === 'in' ? (c.ini / c.vel) * m.fps() : ((md.segundos - c.ini) / c.vel) * m.fps() - c.dura;
            dq = modo === 'in' ? Math.max(-Math.floor(sobra), dq) : Math.min(Math.floor(sobra + 0.5), dq);
          }
          poeArrasto({ modo, ids: m.comPar([c.id]), dq, trilha: null, copia: false });
        }
      },
      () => {
        const a = arrasto();
        poeIma(null);
        if (!mexeu) {
          if (m.sel().clipes.length > 1 && !ev.shiftKey) m.escolhe([c.id]);
          // A pessoa precisa ver o que vai mexer: a agulha vem para dentro do clipe.
          if (m.agora() < c.de || m.agora() >= c.de + c.dura) m.vai(Math.max(c.de, Math.min(c.de + c.dura - 1, qDe(x0))));
          return poeArrasto(null);
        }
        if (!a || (!a.dq && a.trilha === null)) return poeArrasto(null);
        void solta(a, c).then(() => poeArrasto(null));
      },
    );
  };
  const solta = async (a: Arrasto, c: Clipe) => {
    if (a.modo !== 'move') {
      const corta = { comando: 'timeline.trim', params: { clip: c.id, edge: a.modo, mode: 'regular', deltaFrames: a.dq } };
      if (!m.naFila(c.id)) return m.passos([corta]);
      // Na principal, crescer empurra quem vem depois e encolher puxa: nunca sobra buraco nem se cobre ninguem.
      const cresce = a.modo === 'out' ? a.dq : -a.dq;
      return m.passos([
        ...(cresce > 0 ? [{ comando: 'fila.abre', params: { em: a.modo === 'out' ? c.de + c.dura : c.de, quadros: cresce } }] : []),
        corta,
        ...m.encosta([c.id]),
      ]);
    }
    const vivos = a.ids.map((i) => m.clipes().get(i)!);
    const destino = (x: { c: Clipe; t: Trilha }) => (a.trilha !== null && x.c.id === c.id ? a.trilha : x.t.id);
    // Quem cai em cima de outro clipe nao apaga nada: na principal abre espaco, nas outras sobe para uma trilha livre.
    const bate = (id: string | number, x: Clipe) =>
      m
        .trilhas()
        .find((t) => t.id === id)
        ?.clipes.some((o) => !a.ids.includes(o.id) && o.de < x.de + a.dq + x.dura && o.de + o.dura > x.de + a.dq) ?? false;
    const principal = m.principal()?.id,
      imagens = vivos.filter((x) => x.c.tipo !== 'som'),
      vaoParaFila = m.magnetico() ? imagens.filter((x) => destino(x) === principal) : [];
    if (vaoParaFila.length && vaoParaFila.length === imagens.length && !a.copia) {
      const ids = vaoParaFila.map((x) => x.c.id),
        meio = c.tipo === 'som' ? vaoParaFila[0].c : c,
        fim = Math.max(0, ...m.principal()!.clipes.map((k) => k.de + k.dura));
      let q = fim;
      const entram = vaoParaFila
        .filter((x) => x.t.id !== principal)
        .map((x) => {
          const p = { clip: x.c.id, track: principal!, time: { q } };
          q += x.c.dura;
          return p;
        });
      return m.passos([
        ...(entram.length ? [{ comando: 'timeline.move', params: { moves: entram, linked: true } }] : []),
        ...m.encosta([], m.emenda(ids, meio.de + a.dq + meio.dura / 2).ordem),
      ]);
    }
    let insere = false;
    const moves = vivos.map((x) => {
      let t = destino(x);
      if (bate(t, x.c)) {
        if (t === principal && m.magnetico()) insere = true;
        else {
          const v = x.c.tipo === 'som' ? e().audio : e().video;
          t = v.find((k, i) => (x.c.tipo === 'som' || i > 0) && !k.trava && !bate(k.id, x.c))?.id ?? 'new';
        }
      }
      return { clip: x.c.id, track: t, time: { q: x.c.de + a.dq } };
    });
    return m.passos([
      { comando: 'timeline.move', params: { moves, insert: insere, linked: false, copy: a.copia } },
      ...(a.copia ? [] : m.encosta(a.ids)),
    ]);
  };
  const deslocado = (c: Clipe) => {
    const a = arrasto();
    if (!a || !a.ids.includes(c.id)) return { de: c.de, dura: c.dura };
    if (a.modo === 'move') return { de: c.de + a.dq, dura: c.dura };
    return a.modo === 'in' ? { de: c.de + a.dq, dura: c.dura - a.dq } : { de: c.de, dura: c.dura + a.dq };
  };

  const agulha = (ev: PointerEvent) => {
    if (ev.button) return;
    const la = (x: PointerEvent) => {
      const q = qDe(x.clientX);
      m.vai(q + (x.shiftKey ? gruda([q], pontos([])) : 0));
    };
    la(ev);
    anda(ev, la, () => poeIma(null));
  };
  const fundo = (ev: PointerEvent) => {
    if (ev.button || (ev.target as HTMLElement).closest('.vd-clipe, .vd-troca, .vd-cab, .vd-regua')) return;
    const r = caixa.getBoundingClientRect(),
      x0 = ev.clientX,
      y0 = ev.clientY,
      base = ev.shiftKey ? m.sel().clipes : [];
    m.poeSel({ clipes: base, troca: null, fala: null });
    let andou = false;
    const t = ev.currentTarget as HTMLElement;
    void t;
    anda(
      ev,
      (x) => {
        if (!andou && Math.hypot(x.clientX - x0, x.clientY - y0) < 5) return;
        andou = true;
        const [a, b, c, d] = [Math.min(x0, x.clientX), Math.min(y0, x.clientY), Math.max(x0, x.clientX), Math.max(y0, x.clientY)];
        poeLaco([a - r.left + caixa.scrollLeft, b - r.top + caixa.scrollTop, c - a, d - b]);
        const ids = [...caixa.querySelectorAll<HTMLElement>('.vd-clipe[data-clipe]')].filter((k) => {
          const q = k.getBoundingClientRect();
          return q.left < c && q.right > a && q.top < d && q.bottom > b;
        });
        m.poeSel({ clipes: [...new Set([...base, ...ids.map((k) => +k.dataset.clipe!)])], troca: null, fala: null });
      },
      () => {
        poeLaco(null);
        if (!andou) m.vai(qDe(x0));
      },
    );
  };
  const pegaFala = (ev: PointerEvent, f: Fala, modo: Arrasto['modo']) => {
    if (ev.button) return;
    ev.stopPropagation();
    m.poeSel({ clipes: [], troca: null, fala: f.id });
    const x0 = ev.clientX;
    let dq = 0;
    anda(
      ev,
      (x) => {
        dq = (x.clientX - x0) / ppq();
        const c = modo === 'move' ? [f.de + dq, f.de + f.dura + dq] : [modo === 'in' ? f.de + dq : f.de + f.dura + dq];
        dq = Math.round(
          dq +
            gruda(c, [
              ...pontos([]),
              ...e().legendas.flatMap((l) => l.falas.filter((k) => k.id !== f.id).flatMap((k) => [k.de, k.de + k.dura])),
            ]),
        );
        dq = modo === 'in' ? Math.min(f.dura - 2, Math.max(-f.de, dq)) : modo === 'out' ? Math.max(2 - f.dura, dq) : Math.max(-f.de, dq);
        poeArrasto({ modo, ids: [-f.id], dq, trilha: null, copia: false });
      },
      () => {
        poeIma(null);
        const r = !dq
          ? Promise.resolve(null)
          : modo === 'move'
            ? m.manda('captions.move', { captions: [f.id], deltaFrames: dq })
            : m.manda('captions.trim', { caption: f.id, edge: modo, deltaFrames: dq });
        void r.then(() => poeArrasto(null));
      },
    );
  };

  // ---- o que vem do acervo
  const sobre = (ev: DragEvent) => {
    const v = voando(),
      deArquivo = ev.dataTransfer?.types.includes('text/plain') || ev.dataTransfer?.types.includes('Files');
    if (!v && !deArquivo) return;
    ev.preventDefault();
    const md = v?.midia;
    const s = trilhaEm(ev.clientY),
      som = md?.tipo === 'som';
    let q = Math.max(0, qDe(ev.clientX));
    const dura = md ? Math.round((md.tipo === 'foto' || md.tipo === 'cor' ? 4 : md.segundos) * m.fps()) : Math.round(m.fps() * 3);
    q = Math.max(0, Math.round(q + gruda([q, q + dura], pontos([]))));
    const trilha = s === null || typeof s === 'string' || s.som !== som ? (som ? 'A' : 'new') : s.id;
    poeAlvo({ trilha, q, dura });
  };
  const larga = (ev: DragEvent, traz: (v: string[]) => Promise<Midia[]>) => {
    ev.preventDefault();
    const a = alvo(),
      v = voando();
    poeAlvo(null);
    poeIma(null);
    poeVoando(null);
    if (!a) return;
    const entra = (md: Midia) => {
      const t = m.trilhas().find((k) => k.id === a.trilha);
      const bate = t?.clipes.some((c) => c.de < a.q + a.dura && c.de + c.dura > a.q);
      return m.poe(md, {
        trilha: bate && a.trilha !== e().video[0]?.id ? (md.tipo === 'som' ? 'A' : 'new') : a.trilha,
        q: a.q,
        insere: bate,
      });
    };
    if (v?.midia) return void entra(v.midia);
    if (v?.troca) return;
    const c = ev.dataTransfer?.getData('text/plain');
    if (c) void traz([c]).then((x) => x[0] && entra(x[0]));
  };

  const itensDo = (c: Clipe, t: Trilha): ItemMenu[] => {
    const som = c.tipo === 'som',
      dentro = m.agora() > c.de && m.agora() < c.de + c.dura;
    return [
      { nome: 'Dividir na agulha', icone: 'corta', atalho: 'S', desligado: !dentro, faz: () => void m.divide() },
      { nome: 'Duplicar', icone: 'arquivo', atalho: 'Ctrl+D', faz: () => void m.duplica() },
      { nome: 'Copiar', atalho: 'Ctrl+C', faz: () => void m.copia() },
      { nome: 'Colar os efeitos do que copiei', faz: () => void m.manda('edit.pasteAttributes', { clips: m.sel().clipes }) },
      c.liga !== null
        ? { nome: 'Separar o som da imagem', icone: 'elo', faz: () => void m.manda('clip.link', { clips: m.comPar([c.id]) }) }
        : m.sel().clipes.length === 2 && {
            nome: 'Juntar som e imagem',
            icone: 'elo',
            faz: () => void m.manda('clip.link', { clips: m.sel().clipes }),
          },
      !som &&
        dentro && {
          nome: 'Congelar este quadro por 2 s',
          faz: () => void m.manda('clip.insertFrameHoldSegment', { clip: c.id, time: { q: Math.round(m.agora()) }, seconds: 2 }),
        },
      c.tipo === 'video' && {
        nome: 'Cortar onde a cena muda',
        faz: () => void m.manda('clip.sceneEditDetection', { clips: [c.id], wait: true }),
      },
      { nome: c.some ? 'Mostrar' : 'Esconder', icone: 'olho', faz: () => void m.manda('clip.enable', { clips: m.comPar(m.sel().clipes) }) },
      { nome: 'Apagar', icone: 'lixo', atalho: 'Del', quente: true, desligado: t.trava, faz: () => void m.apaga() },
    ];
  };

  const passo = createMemo(() => [0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600].find((s) => s * m.fps() * ppq() >= 70) ?? 1200);
  const marcas = createMemo(() => {
    const k = passo() * m.fps() * ppq(),
      de = Math.floor(rola().x / k),
      n = Math.ceil(rola().l / k) + 1;
    return Array.from({ length: n }, (_, i) => (de + i) * passo());
  });
  const tempoCurto = (s: number) =>
    s >= 60 ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}` : `${+s.toFixed(1)}s`.replace('.', ',');

  const UmClipe = (q: { c: Clipe; t: Trilha }) => {
    const d = createMemo(() => deslocado(q.c));
    const md = () => m.midia(q.c.midia);
    const visivel = () => ({ de: rola().x - d().de * ppq() - 200, ate: rola().x + rola().l - d().de * ppq() + 200 });
    const naTela = () => d().de * ppq() < rola().x + rola().l + 200 && (d().de + d().dura) * ppq() > rola().x - 200;
    const larga2 = () => Math.max(3, d().dura * ppq());
    return (
      <Show when={naTela() || arrasto()?.ids.includes(q.c.id)}>
        <button
          type="button"
          class="vd-clipe"
          data-clipe={q.c.id}
          data-tipo={q.c.tipo}
          classList={{ some: q.c.some, voa: !!arrasto()?.ids.includes(q.c.id) && arrasto()!.modo === 'move', falta: md()?.falta }}
          aria-pressed={m.sel().clipes.includes(q.c.id)}
          aria-label={`${q.c.nome}, em ${relogio(q.c.de, m.fps())}, dura ${relogio(q.c.dura, m.fps())}`}
          style={{ left: `${d().de * ppq()}px`, width: `${larga2()}px` }}
          onPointerDown={(x) => pega(x, q.c, q.t, 'move')}
          onContextMenu={(x) => {
            x.preventDefault();
            if (!m.sel().clipes.includes(q.c.id)) m.escolhe([q.c.id]);
            abreMenu({ x: x.clientX, y: x.clientY, itens: itensDo(q.c, q.t) });
          }}
          onFocus={(x) => x.currentTarget.matches(':focus-visible') && m.escolhe([q.c.id])}
        >
          <Show when={(q.c.tipo === 'video' || q.c.tipo === 'foto') && md()}>
            {(k) => <Fita m={m} midia={k()} clipe={q.c} ppq={ppq()} alto={56} {...visivel()} />}
          </Show>
          <Show when={q.c.tipo === 'som' && md()}>{(k) => <Onda m={m} midia={k()} clipe={q.c} ppq={ppq()} {...visivel()} />}</Show>
          <span class="vd-nome">
            <Icone n={ICONE[q.c.tipo]} t={13} />
            <Show when={larga2() > 46}>
              <span class="cheio">{md()?.falta ? `Não achei ${q.c.nome}` : q.c.nome.split('\n')[0]}</span>
            </Show>
            <Show when={q.c.vel !== 1 && larga2() > 90}>
              <span class="vd-selo num">{`${+q.c.vel.toFixed(2)}x`.replace('.', ',')}</span>
            </Show>
            <Show when={q.c.fx.some((f) => !/^graphic_/.test(f)) && larga2() > 70}>
              <span
                class="vd-selo"
                title={q.c.fx
                  .filter((f) => !/^graphic_/.test(f))
                  .map((f) => nomeEfeito(f))
                  .join(', ')}
              >
                <Icone n="brilho" t={12} />
              </span>
            </Show>
          </span>
          <Show when={m.sel().clipes.includes(q.c.id)}>
            <For each={q.c.chaves}>{(k) => <i class="vd-chave" style={{ left: `${k * ppq()}px` }} />}</For>
            <span class="vd-ponta" onPointerDown={(x) => pega(x, q.c, q.t, 'in')} />
            <span class="vd-ponta fim" onPointerDown={(x) => pega(x, q.c, q.t, 'out')} />
          </Show>
        </button>
      </Show>
    );
  };
  const UmaTroca = (q: { x: Troca }) => (
    <button
      type="button"
      class="vd-troca"
      aria-pressed={m.sel().troca === q.x.id}
      aria-label={`Troca: ${nomeEfeito(q.x.efeito)}`}
      title={nomeEfeito(q.x.efeito)}
      style={{ left: `${q.x.de * ppq()}px`, width: `${Math.max(16, q.x.dura * ppq())}px` }}
      onPointerDown={(x) => {
        x.stopPropagation();
        m.poeSel({ clipes: [], troca: q.x.id, fala: null });
        m.vai(q.x.de + q.x.dura / 2);
      }}
    >
      <Icone n="troca" t={13} />
    </button>
  );
  /** Os cortes entre dois clipes, onde cabe uma troca. */
  const cortes = (t: Trilha) => t.clipes.filter((c) => t.clipes.some((x) => x.de + x.dura === c.de) && !t.trocas.some((x) => x.b === c.id));
  const UmaTrilha = (q: { t: Trilha; nome: string; ref: string }) => {
    const som = () => q.ref[0] === 'A';
    const poe = (o: Record<string, unknown>) => void m.manda('timeline.setTrack', { track: q.t.id, ...o });
    return (
      <div
        class="vd-trilha"
        classList={{ baixa: baixa(q.t), som: som(), trava: q.t.trava, some: q.t.some || q.t.mudo }}
        data-ref={q.ref}
        data-id={q.t.id}
      >
        <div class="vd-cab">
          <span class="cheio">{q.nome}</span>
          <Show
            when={som()}
            fallback={
              <BotaoIcone
                n={q.t.some ? 'olhoFechado' : 'olho'}
                nome={q.t.some ? `Mostrar ${q.nome}` : `Esconder ${q.nome}`}
                aria-pressed={q.t.some}
                onClick={() => poe({ enabled: q.t.some })}
              />
            }
          >
            <BotaoIcone
              n={q.t.mudo ? 'mudo' : 'altoFalante'}
              nome={q.t.mudo ? `Ouvir ${q.nome}` : `Calar ${q.nome}`}
              aria-pressed={q.t.mudo}
              onClick={() => poe({ muted: !q.t.mudo })}
            />
          </Show>
          <BotaoIcone
            n={q.t.trava ? 'cadeado' : 'cadeadoAberto'}
            nome={q.t.trava ? `Soltar ${q.nome}` : `Travar ${q.nome}`}
            aria-pressed={q.t.trava}
            onClick={() => poe({ locked: !q.t.trava })}
          />
        </div>
        <div class="vd-chao">
          <For each={q.t.clipes}>{(c) => <UmClipe c={c} t={q.t} />}</For>
          <Show when={!som() && ppq() * m.fps() > 12}>
            <For each={cortes(q.t)}>
              {(c) => (
                <button
                  type="button"
                  class="vd-corte"
                  aria-label={`Pôr uma troca antes de ${c.nome}`}
                  title="Pôr uma troca aqui"
                  style={{ left: `${c.de * ppq()}px` }}
                  onDragOver={(x) => voando()?.troca && x.preventDefault()}
                  onDrop={(x) => {
                    x.stopPropagation();
                    const t = voando()?.troca;
                    if (t) void m.poeTroca(t, { clipe: c.id, ponta: 'in' });
                    poeVoando(null);
                  }}
                  onClick={() => void m.poeTroca('cross_dissolve', { clipe: c.id, ponta: 'in' })}
                >
                  <Icone n="mais" t={12} />
                </button>
              )}
            </For>
          </Show>
          <For each={q.t.trocas}>{(x) => <UmaTroca x={x} />}</For>
          <Show when={arrasto()?.modo === 'move' && arrasto()!.trilha === q.t.id}>
            <span class="vd-destino" />
          </Show>
          <Show when={alvo()?.trilha === q.t.id}>
            <span class="vd-vaga" style={{ left: `${alvo()!.q * ppq()}px`, width: `${alvo()!.dura * ppq()}px` }} />
          </Show>
        </div>
      </div>
    );
  };

  const tecla = (ev: KeyboardEvent) => {
    const a = ev.target as HTMLElement;
    if (a.matches('input:not([type=range]):not([type=checkbox]), textarea, select, [contenteditable=true]')) return;
    if (a.closest('.conversa, .lado, dialog, .terminais, .menu-flut, .paleta')) return;
    const k = ev.key.toLowerCase(),
      ctrl = ev.ctrlKey || ev.metaKey,
      s = m.sel();
    const faz: (() => unknown) | undefined = ctrl
      ? {
          z: () => (ev.shiftKey ? m.refaz() : m.desfaz()),
          y: m.refaz,
          a: () => m.escolhe([...m.clipes().keys()]),
          c: s.clipes.length ? m.copia : undefined,
          x: s.clipes.length ? m.recorta : undefined,
          v: () => m.cola(),
          d: s.clipes.length ? m.duplica : undefined,
          b: m.divide,
        }[k]
      : {
          ' ': m.toca,
          k: m.toca,
          s: m.divide,
          delete: m.apaga,
          backspace: m.apaga,
          home: () => m.vai(0),
          end: () => m.vai(e().dura),
          arrowleft: () => m.vai(m.agora() - (ev.shiftKey ? m.fps() : 1)),
          arrowright: () => m.vai(m.agora() + (ev.shiftKey ? m.fps() : 1)),
          arrowup: () => m.vai(Math.max(0, ...pontos([]).filter((q) => q < Math.round(m.agora())))),
          arrowdown: () => m.vai(Math.min(e().dura, ...pontos([]).filter((q) => q > Math.round(m.agora())))),
          m: () => m.manda('markers.add', { target: 'program', time: { q: Math.round(m.agora()) } }),
          '+': () => amplia(1.4),
          '=': () => amplia(1.4),
          '-': () => amplia(1 / 1.4),
          escape: () => m.poeSel({ clipes: [], troca: null, fala: null }),
        }[k];
    if (!faz || (ev.repeat && !k.startsWith('arrow'))) return;
    ev.preventDefault();
    void faz();
  };
  onMount(() => {
    addEventListener('keydown', tecla);
    onCleanup(() => removeEventListener('keydown', tecla));
  });
  const algo = () => m.sel().clipes.length > 0 || m.sel().troca !== null || m.sel().fala !== null;

  return (
    <section class="vd-tempo" aria-label="Linha do tempo">
      <Divisa nome="Altura da linha do tempo" guarda="l-tempo" padrao={264} min={150} max={620} deitada inverte />
      <div class="vd-acoes" role="toolbar" aria-label="Linha do tempo">
        <Botao compacto class="vd-acao" disabled={!e().dura} title="Dividir na agulha (S)" onClick={() => void m.divide()}>
          <Icone n="tesoura" t={17} />
          Dividir
        </Botao>
        <Botao compacto class="vd-acao" disabled={!algo()} title="Apagar (Del)" onClick={() => void m.apaga()}>
          <Icone n="lixo" t={17} />
          Apagar
        </Botao>
        <BotaoIcone n="arquivo" nome="Duplicar (Ctrl+D)" disabled={!m.sel().clipes.length} onClick={() => void m.duplica()} />
        <BotaoIcone
          n="alfinete"
          nome="Marcar aqui (M)"
          disabled={!e().dura}
          onClick={() => void m.manda('markers.add', { target: 'program', time: { q: Math.round(m.agora()) } })}
        />
        <span class="folga" />
        <BotaoIcone
          n="ima"
          nome={ima() ? 'Ímã ligado: gruda nas pontas' : 'Ímã desligado'}
          aria-pressed={ima()}
          onClick={() => poeLigaIma(!ima())}
        />
        <BotaoIcone
          n="encosta"
          nome={m.magnetico() ? 'Principal sem buracos: apagar fecha o vão' : 'Principal deixa buracos'}
          aria-pressed={m.magnetico()}
          onClick={() => m.poeMagnetico(!m.magnetico())}
        />
        <Menu
          nome="Trilhas"
          n="mais"
          itens={[
            { nome: 'Nova trilha de vídeo', icone: 'video', faz: () => void m.manda('sequence.addTracks', { video: 1, audio: 0 }) },
            { nome: 'Nova trilha de som', icone: 'som', faz: () => void m.manda('sequence.addTracks', { video: 0, audio: 1 }) },
            { nome: 'Tirar trilhas vazias', faz: () => void m.manda('sequence.deleteTracks', { video: 'empty', audio: 'empty' }) },
          ]}
        />
        <span class="vd-zoom">
          <BotaoIcone n="linha" nome="Afastar (-)" onClick={() => amplia(1 / 1.4)} />
          <input
            type="range"
            aria-label="Zoom da linha do tempo"
            min={Math.log(0.02)}
            max={Math.log(40)}
            step={0.01}
            value={Math.log(ppq())}
            onInput={(x) => amplia(Math.exp(+x.currentTarget.value) / ppq())}
          />
          <BotaoIcone n="mais" nome="Aproximar (+)" onClick={() => amplia(1.4)} />
          <BotaoIcone n="grande" nome="Mostrar o vídeo inteiro" disabled={!e().dura} onClick={cabeTudo} />
        </span>
      </div>
      <div
        class="vd-faixa"
        ref={caixa}
        onScroll={mede}
        onPointerDown={fundo}
        onWheel={(x) => {
          if (x.ctrlKey || x.metaKey) {
            x.preventDefault();
            amplia(x.deltaY < 0 ? 1.15 : 1 / 1.15, x.clientX - caixa.getBoundingClientRect().left);
          } else if (x.shiftKey) caixa.scrollLeft += x.deltaY;
        }}
        onDragOver={sobre}
        onDragLeave={(x) => {
          if (!caixa.contains(x.relatedTarget as Node)) {
            poeAlvo(null);
            poeIma(null);
          }
        }}
        onDrop={(x) => larga(x, (v) => trazDoProjeto(m, v))}
      >
        <div class="vd-dentro" style={{ width: `${CABECA + total() * ppq()}px` }}>
          <div class="vd-regua" onPointerDown={agulha}>
            <For each={marcas()}>
              {(s) => (
                <span class="num" style={{ left: `${CABECA + s * m.fps() * ppq()}px` }}>
                  {tempoCurto(s)}
                </span>
              )}
            </For>
            <For each={e().marcas}>
              {(k) => (
                <button
                  type="button"
                  class="vd-marca"
                  aria-label={k.nome || `Marca em ${relogio(k.de, m.fps())}`}
                  title={k.nome || 'Marca. Clique com o botão direito para tirar'}
                  style={{ left: `${CABECA + k.de * ppq()}px` }}
                  onPointerDown={(x) => {
                    x.stopPropagation();
                    m.vai(k.de);
                  }}
                  onContextMenu={(x) => {
                    x.preventDefault();
                    void m.manda('markers.delete', { target: 'program', marker: k.id });
                  }}
                />
              )}
            </For>
          </div>
          <Show when={alvo()?.trilha === 'new' || arrasto()?.trilha === 'new'}>
            <div class="vd-nova">Nova trilha</div>
          </Show>
          <For each={e().legendas}>
            {(l) => (
              <div class="vd-trilha baixa" classList={{ some: l.some }}>
                <div class="vd-cab">
                  <span class="cheio">Legendas</span>
                  <BotaoIcone
                    n={l.some ? 'olhoFechado' : 'olho'}
                    nome={l.some ? 'Mostrar legendas' : 'Esconder legendas'}
                    aria-pressed={l.some}
                    onClick={() => void m.manda('captions.setTrack', { track: l.id, enabled: l.some })}
                  />
                </div>
                <div class="vd-chao">
                  <For each={l.falas}>
                    {(f) => {
                      const d = () => deslocado({ id: -f.id, de: f.de, dura: f.dura } as Clipe);
                      return (
                        <button
                          type="button"
                          class="vd-clipe"
                          data-tipo="legenda"
                          aria-pressed={m.sel().fala === f.id}
                          style={{ left: `${d().de * ppq()}px`, width: `${Math.max(3, d().dura * ppq())}px` }}
                          onPointerDown={(x) => pegaFala(x, f, 'move')}
                        >
                          <span class="vd-nome">
                            <span class="cheio">{f.texto}</span>
                          </span>
                          <Show when={m.sel().fala === f.id}>
                            <span class="vd-ponta" onPointerDown={(x) => pegaFala(x, f, 'in')} />
                            <span class="vd-ponta fim" onPointerDown={(x) => pegaFala(x, f, 'out')} />
                          </Show>
                        </button>
                      );
                    }}
                  </For>
                </div>
              </div>
            )}
          </For>
          <For each={daTela()}>{(x) => <UmaTrilha {...x} />}</For>
          <For each={daSom()}>{(x) => <UmaTrilha {...x} />}</For>
          <Show when={!e().dura && !e().legendas.length}>
            <p class="vd-vazio">Arraste um vídeo, uma foto ou uma música para cá.</p>
          </Show>
          <Show when={linhaIma() !== null}>
            <span class="vd-ima" style={{ left: `${CABECA + linhaIma()! * ppq()}px` }} />
          </Show>
          <Show when={m.agora() * ppq() >= rola().x - 1}>
            <span class="vd-agulha" style={{ transform: `translateX(${CABECA + m.agora() * ppq()}px)` }}>
              <i onPointerDown={(x) => (x.stopPropagation(), agulha(x))} />
            </span>
          </Show>
          <Show when={laco()}>
            {(l) => (
              <span class="laco-ed" style={{ left: `${l()[0]}px`, top: `${l()[1]}px`, width: `${l()[2]}px`, height: `${l()[3]}px` }} />
            )}
          </Show>
        </div>
      </div>
      <Show when={menu()} keyed>
        {(k) => <Itens em={() => ({ left: k.x, right: k.x, top: k.y, bottom: k.y })} itens={k.itens} fecha={() => abreMenu(null)} />}
      </Show>
    </section>
  );
}
/** Traz arquivos do projeto para o acervo e devolve o que entrou. */
export const trazDoProjeto = async (m: Mesa, v: string[]) => {
  const ja = m.e()!.midia.filter((x) => v.includes(x.caminho));
  const faltam = v.filter((c) => !ja.some((x) => x.caminho === c));
  if (faltam.length) await m.manda('file.import', { paths: faltam });
  return m.e()!.midia.filter((x) => v.includes(x.caminho));
};
