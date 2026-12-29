// Planilha de CSV, TSV e Excel, com contas. So desenha as celulas que cabem na tela.
import { createEffect, createMemo, createSignal, For, on, onCleanup, onMount, Show } from 'solid-js';
import { chaveSujo, marcaSujo } from '../abas';
import { comandos } from '../comandos';
import { fazCsv, leCsv, separador } from '../csv';
import { falha, loja, mexida, tenta } from '../loja';
import { BotaoIcone, Menu, pergunta } from '../partes';
import { pj } from '../ponte';
import { Barra } from './Barra';
import { deBase64, paraBase64 } from './cena';
import { teclaDesfaz, usaDocumento } from './arquivo';
import { escapaHtml, exporta, fontesCss, semFim } from './exporta';
import { fazPdf } from '../ponte';
import { anda, calcula, empurra, ErroConta, letra, mostra, nomeCelula, numeroDe, type Valor } from './formula';
import { abreLivro, dataDe, fechaLivro, novoLivro, type Folha, type Livro } from './xlsx';

const ALT = 28;
const LARG = 112;
const MAIS_L = 40;
const MAIS_C = 6;
type Ponto = { l: number; c: number };
type Doc = { folhas: Folha[] };

/** Uma conta por celula, feita quando alguem precisa dela e guardada ate a planilha mudar. */
const contador = (folha: Folha) => {
  const feitas = new Map<string, Valor>();
  const fazendo = new Set<string>();
  const vale = (l: number, c: number): Valor => {
    const t = folha.linhas[l]?.[c];
    if (!t) return null;
    if (t[0] !== '=' || t.length < 2) return numeroDe(t) ?? t;
    const k = `${l}:${c}`;
    const ja = feitas.get(k);
    if (ja !== undefined) return ja;
    if (fazendo.has(k)) throw new ErroConta('#CICLO');
    fazendo.add(k);
    try {
      const v = calcula(
        t.slice(1),
        (a, b) => {
          const x = vale(a, b);
          if (typeof x === 'string' && /^#[A-ZÇ/!0]+$/.test(x)) throw new ErroConta(x);
          return x;
        },
        [l, c],
      );
      feitas.set(k, v);
      return v;
    } catch (e) {
      const erro = e instanceof ErroConta ? e.message : '#ERRO';
      // Conta que o Concat nao sabe fazer mostra o que o Excel deixou calculado, em vez de estragar o numero.
      const antes = folha.era?.[nomeCelula(l, c)];
      if (antes?.conta === t && ['#NOME', '#ESCRITA', '#ERRO'].includes(erro)) {
        feitas.set(k, antes.valor);
        return antes.valor;
      }
      feitas.set(k, erro);
      return erro;
    } finally {
      fazendo.delete(k);
    }
  };
  return vale;
};
/** Conta que responde um dia, numa celula sem formato: mostra o dia, e nao o numero dele. */
const EM_DATA = /^=(HOJE|TODAY|AGORA|NOW|DATA|DATE|DATAM|EDATE|FIMM[EÊ]S|EOMONTH)\(/i;
const REAL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

function Grade(p: {
  folha: Folha;
  muda: (f: (x: Folha) => Folha, junta?: string) => void;
  fixa: boolean;
  nome: string;
  aviso: (t: string) => void;
  seletor: (f: () => { a: Ponto; b: Ponto }) => void;
}) {
  const [sel, poeSel] = createSignal<{ a: Ponto; b: Ponto }>({ a: { l: 0, c: 0 }, b: { l: 0, c: 0 } });
  const [editando, edita] = createSignal<string | null>(null);
  const [janela, poeJanela] = createSignal({ x: 0, y: 0, w: 800, h: 500 });
  let caixa!: HTMLDivElement;
  p.seletor(() => faixa());
  const vale = createMemo(() => contador(p.folha));
  const nL = createMemo(() => p.folha.linhas.length + MAIS_L);
  const nC = createMemo(() => Math.max(10, (p.folha.linhas[0]?.length ?? 1) + MAIS_C));
  const lados = createMemo(() => {
    const v = [0];
    for (let c = 0; c < nC(); c++) v.push(v[c] + (p.folha.larguras[c] || LARG));
    return v;
  });
  const faixa = createMemo(() => {
    const { a, b } = sel();
    return { a: { l: Math.min(a.l, b.l), c: Math.min(a.c, b.c) }, b: { l: Math.max(a.l, b.l), c: Math.max(a.c, b.c) } };
  });
  const linhas = createMemo(() => {
    const de = Math.max(0, Math.floor(janela().y / ALT) - 4);
    return Array.from({ length: Math.min(nL() - de, Math.ceil(janela().h / ALT) + 9) }, (_, i) => de + i);
  });
  const colunas = createMemo(() => {
    const v: number[] = [];
    const x = lados();
    for (let c = 0; c < nC(); c++) if (x[c + 1] >= janela().x - 200 && x[c] <= janela().x + janela().w + 200) v.push(c);
    return v;
  });
  const texto = (l: number, c: number) => p.folha.linhas[l]?.[c] ?? '';
  const vista = (l: number, c: number) => {
    const t = texto(l, c);
    if (!t) return '';
    const como = p.folha.como[nomeCelula(l, c)];
    const conta = t[0] === '=' && t.length > 1;
    if (!conta && !como) return t;
    const v = conta ? vale()(l, c) : numeroDe(t);
    if (typeof v === 'number')
      return como === 'pct'
        ? `${(v * 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`
        : como === 'real'
          ? REAL.format(v)
          : conta && (como === 'data' || como === 'hora' || (!como && EM_DATA.test(t)))
            ? dataDe(v, como === 'hora' || /^=(AGORA|NOW)/i.test(t))
            : conta
              ? (+v.toFixed(6)).toLocaleString('pt-BR', { maximumFractionDigits: 6 })
              : t;
    return conta ? mostra(v) : t;
  };
  const numerica = (l: number, c: number) => {
    const t = texto(l, c);
    return !!t && (t[0] === '=' ? typeof vale()(l, c) === 'number' : numeroDe(t) !== null);
  };

  /** Escreve varias celulas de uma vez, crescendo a planilha se precisar. */
  const escreve = (v: [number, number, string][], junta?: string) =>
    p.muda((f) => {
      if (v.every(([l, c, t]) => (f.linhas[l]?.[c] ?? '') === t)) return f;
      const linhasN = [...f.linhas];
      const larg = Math.max(linhasN[0]?.length ?? 1, ...v.filter((x) => x[2]).map((x) => x[1] + 1));
      const alt = Math.max(linhasN.length, ...v.filter((x) => x[2]).map((x) => x[0] + 1));
      if (larg > (linhasN[0]?.length ?? 0))
        linhasN.forEach((l, i) => {
          linhasN[i] = [...l, ...Array<string>(Math.max(0, larg - l.length)).fill('')];
        });
      while (linhasN.length < alt) linhasN.push(Array<string>(larg).fill(''));
      const copiadas = new Set<number>();
      for (const [l, c, t] of v) {
        if (l >= alt || c >= larg) continue;
        if (!copiadas.has(l)) {
          linhasN[l] = [...linhasN[l]];
          copiadas.add(l);
        }
        linhasN[l][c] = t;
      }
      return { ...f, linhas: linhasN };
    }, junta);
  const mostraCelula = (q: Ponto) => {
    const [x, y] = [lados()[q.c], q.l * ALT];
    const w = lados()[q.c + 1] - x;
    const [vw, vh] = [caixa.clientWidth - 48, caixa.clientHeight - ALT];
    if (x < caixa.scrollLeft) caixa.scrollLeft = x;
    else if (x + w > caixa.scrollLeft + vw) caixa.scrollLeft = x + w - vw;
    if (y < caixa.scrollTop) caixa.scrollTop = y;
    else if (y + ALT > caixa.scrollTop + vh) caixa.scrollTop = y + ALT - vh;
  };
  const vai = (l: number, c: number, estende = false) => {
    const q = { l: Math.max(0, Math.min(nL() - 1, l)), c: Math.max(0, Math.min(nC() - 1, c)) };
    poeSel((s) => (estende ? { a: s.a, b: q } : { a: q, b: q }));
    mostraCelula(q);
  };
  const confirma = (dl = 0, dc = 0) => {
    const t = editando();
    const { a } = sel();
    edita(null);
    if (t !== null) escreve([[a.l, a.c, t]]);
    if (dl || dc) vai(a.l + dl, a.c + dc);
    caixa.focus({ preventScroll: true });
  };
  const cada = <T,>(f: (l: number, c: number) => T) => {
    const { a, b } = faixa();
    const r: T[] = [];
    for (let l = a.l; l <= b.l; l++) for (let c = a.c; c <= b.c; c++) r.push(f(l, c));
    return r;
  };
  const teclas = (e: KeyboardEvent) => {
    if (editando() !== null) return;
    const ctrl = e.ctrlKey || e.metaKey;
    const { a, b } = sel();
    const k = e.key;
    const d = ({ ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] } as Record<string, [number, number]>)[k];
    const de = e.shiftKey ? b : a;
    if (d) {
      let [l, c] = [de.l + d[0], de.c + d[1]];
      // Ctrl e seta pula ate a ponta dos dados.
      if (ctrl) {
        const cheia = !!texto(l, c);
        while (
          l + d[0] >= 0 &&
          c + d[1] >= 0 &&
          l + d[0] < p.folha.linhas.length &&
          c + d[1] < (p.folha.linhas[0]?.length ?? 0) &&
          !!texto(l + d[0], c + d[1]) === cheia
        ) {
          l += d[0];
          c += d[1];
        }
        if (!cheia && texto(l + d[0], c + d[1])) {
          l += d[0];
          c += d[1];
        }
      }
      vai(l, c, e.shiftKey);
    } else if (k === 'Tab') vai(a.l, a.c + (e.shiftKey ? -1 : 1));
    else if (k === 'Enter' || k === 'F2') edita(texto(a.l, a.c));
    else if (k === 'Delete' || k === 'Backspace') escreve(cada((l, c) => [l, c, '']));
    else if (k === 'PageDown' || k === 'PageUp')
      vai(de.l + (k === 'PageDown' ? 1 : -1) * (Math.floor(janela().h / ALT) - 2), de.c, e.shiftKey);
    else if (k === 'Home') vai(ctrl ? 0 : de.l, 0, e.shiftKey);
    else if (k === 'End') vai(ctrl ? p.folha.linhas.length - 1 : de.l, (p.folha.linhas[0]?.length ?? 1) - 1, e.shiftKey);
    else if (ctrl && k.toLowerCase() === 'a')
      poeSel({ a: { l: 0, c: 0 }, b: { l: p.folha.linhas.length - 1, c: Math.max(0, (p.folha.linhas[0]?.length ?? 1) - 1) } });
    else if (ctrl && k.toLowerCase() === 'd') {
      const f = faixa();
      const um = f.a.l === f.b.l;
      escreve(
        cada((l, c) => {
          const o = um ? l - 1 : f.a.l;
          const t = texto(o, c);
          return [l, c, t[0] === '=' ? anda(t, l - o, 0) : t];
        }),
      );
    } else if (!ctrl && !e.altKey && k.length === 1) edita(k);
    else return;
    e.preventDefault();
  };
  let origem: { a: Ponto; texto: string } | null = null;
  const copia = (e: ClipboardEvent, tira = false) => {
    if (editando() !== null) return;
    const { a, b } = faixa();
    const bruto = Array.from({ length: b.l - a.l + 1 }, (_, l) => Array.from({ length: b.c - a.c + 1 }, (_, c) => texto(a.l + l, a.c + c)));
    const limpo = bruto
      .map((r, l) =>
        r
          .map((_, c) => vista(a.l + l, a.c + c))
          .map((t) => (/[\t\n"]/.test(t) ? `"${t.replaceAll('"', '""')}"` : t))
          .join('\t'),
      )
      .join('\n');
    e.clipboardData!.setData('text/plain', limpo);
    guardado = bruto;
    origem = { a, texto: limpo };
    if (tira) escreve(cada((l, c) => [l, c, '']));
    e.preventDefault();
  };
  let guardado: string[][] = [];
  const cola = (e: ClipboardEvent) => {
    if (editando() !== null) return;
    const t = e.clipboardData?.getData('text/plain') ?? '';
    if (!t) return;
    e.preventDefault();
    const daqui = origem?.texto === t;
    const v = daqui ? guardado : leCsv(t.replace(/\n$/, ''), '\t');
    const { a, b } = faixa();
    // Uma celula copiada preenche tudo o que esta escolhido.
    const [altura, largura] =
      v.length === 1 && v[0].length === 1 ? [b.l - a.l + 1, b.c - a.c + 1] : [v.length, Math.max(...v.map((r) => r.length))];
    const r: [number, number, string][] = [];
    for (let l = 0; l < altura; l++)
      for (let c = 0; c < largura; c++) {
        const x = v[l % v.length][c % v[0].length] ?? '';
        r.push([
          a.l + l,
          a.c + c,
          daqui && x[0] === '=' ? anda(x, a.l + l - origem!.a.l - (l % v.length), a.c + c - origem!.a.c - (c % v[0].length)) : x,
        ]);
      }
    escreve(r);
    poeSel({ a, b: { l: a.l + altura - 1, c: a.c + largura - 1 } });
  };
  const celulaEm = (e: PointerEvent) => {
    const r = caixa.getBoundingClientRect();
    const x = e.clientX - r.left - 48 + caixa.scrollLeft;
    const y = e.clientY - r.top - ALT + caixa.scrollTop;
    return {
      l: Math.max(0, Math.min(nL() - 1, Math.floor(y / ALT))),
      c: Math.max(0, Math.min(nC() - 1, lados().findIndex((v) => v > x) - 1)),
      fora: { x: e.clientX - r.left < 48, y: e.clientY - r.top < ALT },
    };
  };
  const aperta = (e: PointerEvent) => {
    const alvo = e.target as HTMLElement;
    if (e.button || alvo.closest('input, .puxa-coluna') || (e.offsetX > caixa.clientWidth && alvo === caixa)) return;
    const q = celulaEm(e);
    // Montando uma conta, clicar numa celula poe o nome dela.
    const t = editando();
    if (t?.[0] === '=' && /[=(+\-*/;,:<>&^]$/.test(t.trim())) {
      e.preventDefault();
      edita(`${t}${nomeCelula(q.l, q.c)}`);
      return;
    }
    if (t !== null) confirma();
    caixa.focus({ preventScroll: true });
    if (q.fora.y && q.fora.x)
      return poeSel({ a: { l: 0, c: 0 }, b: { l: p.folha.linhas.length - 1, c: Math.max(0, (p.folha.linhas[0]?.length ?? 1) - 1) } });
    if (q.fora.y) return poeSel((s) => ({ a: { l: 0, c: e.shiftKey ? s.a.c : q.c }, b: { l: p.folha.linhas.length - 1, c: q.c } }));
    if (q.fora.x)
      return poeSel((s) => ({
        a: { l: e.shiftKey ? s.a.l : q.l, c: 0 },
        b: { l: q.l, c: Math.max(0, (p.folha.linhas[0]?.length ?? 1) - 1) },
      }));
    poeSel((s) => (e.shiftKey ? { a: s.a, b: q } : { a: q, b: q }));
    caixa.setPointerCapture(e.pointerId);
    const move = (m: PointerEvent) => {
      const n = celulaEm(m);
      const s = sel();
      if (n.l !== s.b.l || n.c !== s.b.c) poeSel({ a: s.a, b: { l: n.l, c: n.c } });
    };
    caixa.addEventListener('pointermove', move);
    caixa.addEventListener('pointerup', () => caixa.removeEventListener('pointermove', move), { once: true });
  };
  const alarga = (e: PointerEvent, c: number) => {
    e.stopPropagation();
    const b = e.currentTarget as HTMLElement;
    const de = lados()[c + 1] - lados()[c];
    b.setPointerCapture(e.pointerId);
    const move = (m: PointerEvent) =>
      p.muda((f) => {
        const larguras = [...f.larguras];
        larguras[c] = Math.max(36, de + m.clientX - e.clientX);
        return { ...f, larguras };
      }, 'largura');
    b.addEventListener('pointermove', move);
    b.addEventListener('pointerup', () => b.removeEventListener('pointermove', move), { once: true });
  };
  const ajusta = (c: number) =>
    p.muda((f) => {
      const larguras = [...f.larguras];
      larguras[c] = Math.min(480, Math.max(48, ...f.linhas.slice(0, 500).map((_, l) => vista(l, c).length * 7.6 + 22)));
      return { ...f, larguras };
    });
  onMount(() => {
    const mede = () => poeJanela((j) => ({ ...j, w: caixa.clientWidth, h: caixa.clientHeight }));
    const o = new ResizeObserver(mede);
    o.observe(caixa);
    onCleanup(() => o.disconnect());
    caixa.focus({ preventScroll: true });
  });
  createEffect(() => {
    const { a, b } = faixa();
    if (a.l === b.l && a.c === b.c) return p.aviso('');
    const n: number[] = [];
    let cheias = 0;
    for (let l = a.l; l <= Math.min(b.l, p.folha.linhas.length - 1); l++)
      for (let c = a.c; c <= Math.min(b.c, (p.folha.linhas[0]?.length ?? 0) - 1); c++) {
        if (!texto(l, c)) continue;
        cheias++;
        const v = vale()(l, c);
        if (typeof v === 'number') n.push(v);
      }
    const f = (x: number) => x.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
    const s = n.reduce((x, y) => x + y, 0);
    p.aviso(n.length > 1 ? `Soma ${f(s)}   Média ${f(s / n.length)}   ${cheias} células` : `${cheias} células`);
  });
  const estrutura = (eixo: 'l' | 'c', onde: number, d: 1 | -1) =>
    p.muda((f) => {
      const contas = (t: string) => (t[0] === '=' ? empurra(t, eixo, onde, d) : t);
      let v = f.linhas.map((l) => l.map(contas));
      if (eixo === 'l') {
        if (d === 1) v.splice(onde, 0, Array<string>(v[0]?.length ?? 1).fill(''));
        else if (v.length > 1) v.splice(onde, 1);
      } else
        v = v.map((l) => {
          const n = [...l];
          if (d === 1) n.splice(onde, 0, '');
          else if (n.length > 1) n.splice(onde, 1);
          return n;
        });
      const larguras = [...f.larguras];
      if (eixo === 'c') {
        if (d === 1) larguras.splice(onde, 0, LARG);
        else larguras.splice(onde, 1);
      }
      return { ...f, linhas: v, larguras };
    });
  /** Ordena pela coluna, sem mexer na primeira linha, que costuma ser o titulo. */
  const ordena = (d: 1 | -1) => {
    const c = sel().a.c;
    const v = vale();
    const temConta = p.folha.linhas.slice(1).some((l) => l.some((t) => t[0] === '='));
    if (temConta) return falha(new Error('Esta planilha tem contas. Ordenar trocaria os lugares que elas usam.'));
    p.muda((f) => ({
      ...f,
      linhas: [
        f.linhas[0],
        ...f.linhas
          .slice(1)
          .map((l, i) => ({ l, v: v(i + 1, c) }))
          .sort((a, b) => {
            if (a.v === null) return 1;
            if (b.v === null) return -1;
            const n =
              typeof a.v === 'number' && typeof b.v === 'number'
                ? a.v - b.v
                : String(a.v).localeCompare(String(b.v), 'pt-BR', { numeric: true });
            return n * d;
          })
          .map((x) => x.l),
      ],
    }));
  };
  const soma = () => {
    const { a, b } = faixa();
    if (a.l === b.l && a.c === b.c) {
      let l = a.l - 1;
      while (l >= 0 && numerica(l, a.c)) l--;
      if (l + 1 < a.l) escreve([[a.l, a.c, `=SOMA(${nomeCelula(l + 1, a.c)}:${nomeCelula(a.l - 1, a.c)})`]]);
      return;
    }
    escreve(
      Array.from({ length: b.c - a.c + 1 }, (_, i) => [b.l + 1, a.c + i, `=SOMA(${nomeCelula(a.l, a.c + i)}:${nomeCelula(b.l, a.c + i)})`]),
    );
  };
  const caixaSel = () => {
    const { a, b } = faixa();
    return {
      left: `${lados()[a.c] + 48}px`,
      top: `${a.l * ALT + ALT}px`,
      width: `${lados()[b.c + 1] - lados()[a.c]}px`,
      height: `${(b.l - a.l + 1) * ALT}px`,
    };
  };
  const a = () => sel().a;
  return (
    <>
      <div class="conta-ed">
        <span class="mono conta-onde">{nomeCelula(a().l, a().c)}</span>
        <input
          class="mono"
          aria-label="Conteúdo da célula"
          spellcheck={false}
          value={editando() ?? texto(a().l, a().c)}
          onFocus={(e) => {
            if (editando() === null) edita(texto(a().l, a().c));
            e.currentTarget.dataset.dono = '1';
          }}
          onInput={(e) => edita(e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              confirma(1);
            } else if (e.key === 'Escape') {
              edita(null);
              caixa.focus();
            } else if (e.key === 'Tab') {
              e.preventDefault();
              confirma(0, 1);
            }
          }}
        />
        <BotaoIcone n="soma" nome="Somar" onClick={soma} />
        <Menu
          nome="Linhas e colunas"
          n="tabela"
          itens={[
            { nome: 'Ordenar crescente', faz: () => ordena(1) },
            { nome: 'Ordenar decrescente', faz: () => ordena(-1) },
            { nome: 'Linha acima', desligado: p.fixa, faz: () => estrutura('l', faixa().a.l, 1) },
            { nome: 'Linha abaixo', desligado: p.fixa, faz: () => estrutura('l', faixa().b.l + 1, 1) },
            { nome: 'Coluna à esquerda', desligado: p.fixa, faz: () => estrutura('c', faixa().a.c, 1) },
            { nome: 'Coluna à direita', desligado: p.fixa, faz: () => estrutura('c', faixa().b.c + 1, 1) },
            {
              nome: 'Apagar linhas',
              quente: true,
              desligado: p.fixa,
              faz: () => {
                const f = faixa();
                for (let l = f.b.l; l >= f.a.l; l--) if (l < p.folha.linhas.length) estrutura('l', l, -1);
              },
            },
            {
              nome: 'Apagar colunas',
              quente: true,
              desligado: p.fixa,
              faz: () => {
                const f = faixa();
                for (let c = f.b.c; c >= f.a.c; c--) if (c < (p.folha.linhas[0]?.length ?? 0)) estrutura('c', c, -1);
              },
            },
          ]}
        />
      </div>
      <div
        class="grade-ed"
        ref={caixa}
        tabindex="0"
        role="grid"
        aria-label={p.nome}
        aria-rowcount={nL()}
        aria-colcount={nC()}
        onScroll={(e) => {
          const c = e.currentTarget;
          poeJanela({ x: c.scrollLeft, y: c.scrollTop, w: c.clientWidth, h: c.clientHeight });
        }}
        onKeyDown={teclas}
        onPointerDown={aperta}
        onDblClick={(e) => {
          if (!(e.target as HTMLElement).closest('.cab-c, .cab-l, .puxa-coluna')) edita(texto(a().l, a().c));
        }}
        onCopy={copia}
        onCut={(e) => copia(e, true)}
        onPaste={cola}
      >
        <div class="grade-dentro" style={{ width: `${lados()[nC()] + 48}px`, height: `${(nL() + 1) * ALT}px` }}>
          <div class="grade-cab">
            <span class="cab-c canto" />
            <For each={colunas()}>
              {(c) => (
                <span
                  class="cab-c"
                  classList={{ ligada: c >= faixa().a.c && c <= faixa().b.c }}
                  style={{ left: `${lados()[c] + 48}px`, width: `${lados()[c + 1] - lados()[c]}px` }}
                >
                  {letra(c)}
                  <span class="puxa-coluna" onPointerDown={(e) => alarga(e, c)} onDblClick={() => ajusta(c)} />
                </span>
              )}
            </For>
          </div>
          <div class="grade-lado">
            <For each={linhas()}>
              {(l) => (
                <span class="cab-l num" classList={{ ligada: l >= faixa().a.l && l <= faixa().b.l }} style={{ top: `${(l + 1) * ALT}px` }}>
                  {l + 1}
                </span>
              )}
            </For>
          </div>
          <For each={linhas()}>
            {(l) => (
              <div role="row" aria-rowindex={l + 1}>
                <For each={colunas()}>
                  {(c) => (
                    <Show when={texto(l, c)}>
                      <span
                        role="gridcell"
                        aria-colindex={c + 1}
                        class="cel"
                        classList={{ n: numerica(l, c), titulo: !l, erro: vista(l, c)[0] === '#' && texto(l, c)[0] === '=' }}
                        style={{ left: `${lados()[c] + 48}px`, top: `${(l + 1) * ALT}px`, width: `${lados()[c + 1] - lados()[c]}px` }}
                      >
                        {vista(l, c)}
                      </span>
                    </Show>
                  )}
                </For>
              </div>
            )}
          </For>
          <span class="sel-ed" style={caixaSel()} />
          <Show when={editando() !== null}>
            <input
              class="cel-ed"
              aria-label={nomeCelula(a().l, a().c)}
              spellcheck={false}
              value={editando()!}
              ref={(e) =>
                queueMicrotask(() => {
                  if ((document.activeElement as HTMLElement)?.dataset.dono) return;
                  e.focus();
                  e.setSelectionRange(e.value.length, e.value.length);
                })
              }
              style={{
                left: `${lados()[a().c] + 48}px`,
                top: `${(a().l + 1) * ALT}px`,
                'min-width': `${lados()[a().c + 1] - lados()[a().c]}px`,
                width: `${(editando()!.length + 3) * 8}px`,
              }}
              onInput={(e) => edita(e.currentTarget.value)}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === 'Enter') {
                  e.preventDefault();
                  confirma(e.shiftKey ? -1 : 1);
                } else if (e.key === 'Tab') {
                  e.preventDefault();
                  confirma(0, e.shiftKey ? -1 : 1);
                } else if (e.key === 'Escape') {
                  edita(null);
                  caixa.focus();
                }
              }}
            />
          </Show>
        </div>
      </div>
    </>
  );
}

const paginaHtml = async (f: Folha) => {
  const v = contador(f);
  const linha = (l: string[], i: number, t: 'th' | 'td') =>
    `<tr>${l
      .map((x, c) => {
        const y = x[0] === '=' ? mostra(v(i, c)) : x;
        return `<${t}${numeroDe(y) !== null ? ' class="n"' : ''}>${escapaHtml(y)}</${t}>`;
      })
      .join('')}</tr>`;
  return `<!doctype html><meta charset="utf-8"><style>${await fontesCss()}@page{size:A4 ${(f.linhas[0]?.length ?? 1) > 7 ? 'landscape' : 'portrait'};margin:14mm}body{font:10pt 'Archivo Variable',sans-serif}table{border-collapse:collapse;width:100%}th,td{border-bottom:1px solid silver;padding:4px 8px;text-align:left}th{border-bottom:2px solid black}.n{text-align:right;font-variant-numeric:tabular-nums}tr{break-inside:avoid}</style><table><thead>${linha(f.linhas[0] ?? [], 0, 'th')}</thead><tbody>${f.linhas
    .slice(1)
    .map((l, i) => linha(l, i + 1, 'td'))
    .join('')}</tbody></table>`;
};
const saidas = (nome: string, folhas: () => Folha[], qual: () => number, excel: () => Promise<Uint8Array>, de: string) => [
  { nome: 'Excel', faz: () => void exporta(`${nome}.xlsx`, excel, de) },
  {
    nome: 'CSV',
    faz: () =>
      void exporta(
        `${nome}.csv`,
        async () => {
          const f = folhas()[qual()];
          const v = contador(f);
          return new TextEncoder().encode(
            `\ufeff${fazCsv(
              f.linhas.map((l, i) => l.map((t, c) => (t[0] === '=' ? mostra(v(i, c)) : t))),
              ';',
            )}`,
          );
        },
        de,
      ),
  },
  { nome: 'PDF', faz: () => void exporta(`${nome}.pdf`, async () => fazPdf(await paginaHtml(folhas()[qual()])), de) },
];

function Csv(p: { caminho: string }) {
  let sep = p.caminho.endsWith('.tsv') ? '\t' : ',';
  const nome = semFim(p.caminho);
  const d = usaDocumento<Doc>(
    p.caminho,
    (t) => {
      if (t.trim()) sep = separador(t);
      const v = t.trim() ? leCsv(t) : [['']];
      const larg = Math.max(1, ...v.map((l) => l.length));
      return { folhas: [{ nome, linhas: v.map((l) => [...l, ...Array<string>(larg - l.length).fill('')]), como: {}, larguras: [] }] };
    },
    (x) => fazCsv(x.folhas[0].linhas, sep),
  );
  const [aviso, avisa] = createSignal('');
  const tecla = (e: KeyboardEvent) => teclaDesfaz(e, d);
  onMount(() => {
    addEventListener('keydown', tecla);
    onCleanup(() => removeEventListener('keydown', tecla));
  });
  const folha = () => d.doc()?.folhas[0];
  return (
    <Show
      when={folha()}
      fallback={
        <div class="espera" role="status">
          {d.espera()}
        </div>
      }
    >
      {(f) => (
        <section class="editor-v">
          <Barra
            d={d}
            exporta={saidas(
              nome,
              () => d.doc()!.folhas,
              () => 0,
              async () => {
                const v = contador(f());
                return novoLivro([{ nome, linhas: f().linhas }], (_, l, c) => v(l, c));
              },
              p.caminho,
            )}
          >
            <span class="fraco cheio">{f().linhas.length} linhas</span>
          </Barra>
          <Grade
            nome={p.caminho}
            folha={f()}
            fixa={false}
            aviso={avisa}
            seletor={() => {}}
            muda={(g, j) =>
              d.muda((x) => {
                const n = g(x.folhas[0]);
                return n === x.folhas[0] ? x : { folhas: [n] };
              }, j)
            }
          />
          <footer class="rodape-ed">
            <span class="num">{f().linhas.length} linhas</span>
            <span class="folga" />
            <span class="num">{aviso()}</span>
          </footer>
        </section>
      )}
    </Show>
  );
}
/** Excel grava so quando a pessoa manda, porque o arquivo costuma ser de mais gente. */
function Excel(p: { caminho: string }) {
  const projeto = loja.projeto;
  const [falhou, poeFalhou] = createSignal(false);
  const [livro, poeLivro] = createSignal<Livro | null>(null);
  const [folhas, poeFolhas] = createSignal<Folha[]>([]);
  const [passado, poePassado] = createSignal<Folha[][]>([]);
  const [futuro, poeFuturo] = createSignal<Folha[][]>([]);
  const [qual, vai] = createSignal(0);
  const [aviso, avisa] = createSignal('');
  const chave = chaveSujo(p.caminho, projeto);
  let grupo = '';
  let meu = false;
  const le = async () => {
    try {
      const l = abreLivro(deBase64(await pj(projeto, 'bytes', { caminho: p.caminho })));
      poeLivro(l);
      poeFolhas(l.folhas);
      poePassado([]);
      poeFuturo([]);
      marcaSujo(chave, false);
    } catch (e) {
      poeFalhou(!livro());
      falha(e);
    }
  };
  void le();
  const sujo = () => folhas() !== livro()?.folhas && passado().length > 0;
  const muda = (g: (x: Folha) => Folha, junta = '') => {
    const v = folhas();
    const n = g(v[qual()]);
    if (n === v[qual()]) return;
    if (!junta || junta !== grupo) poePassado((x) => [...x.slice(-49), v]);
    grupo = junta;
    poeFuturo([]);
    poeFolhas(v.map((f, i) => (i === qual() ? n : f)));
    marcaSujo(chave, true);
  };
  const volta = (de: () => Folha[][], tira: typeof poePassado, guarda: typeof poePassado) => () => {
    const x = de().at(-1);
    if (!x) return;
    const agora = folhas();
    tira((v) => v.slice(0, -1));
    guarda((v) => [...v, agora]);
    grupo = '';
    poeFolhas(x);
    marcaSujo(chave, true);
  };
  const d = {
    desfaz: volta(passado, poePassado, poeFuturo),
    refaz: volta(futuro, poeFuturo, poePassado),
    podeDesfazer: () => passado().length > 0,
    podeRefazer: () => futuro().length > 0,
  };
  const bytes = () => {
    const contas = folhas().map(contador);
    return fechaLivro(livro()!, folhas(), (n, l, c) => contas[n](l, c));
  };
  const salvar = async () => {
    if (!livro()) return;
    const b = bytes();
    meu = true;
    if (await tenta(pj(projeto, 'gravarBytes', { caminho: p.caminho, dados: paraBase64(b) }))) {
      const l = abreLivro(b);
      poeLivro(l);
      poeFolhas(l.folhas.map((f, i) => ({ ...f, larguras: folhas()[i].larguras })));
      marcaSujo(chave, false);
    }
    setTimeout(() => {
      meu = false;
    }, 1500);
  };
  const manda = () => void salvar();
  comandos.salvar = manda;
  onCleanup(() => {
    if (comandos.salvar === manda) delete comandos.salvar;
  });
  createEffect(
    on(
      mexida,
      async (m) => {
        if (m.projeto !== projeto || !m.caminhos.includes(p.caminho) || meu) return;
        if (
          !sujo() ||
          (await pergunta({
            titulo: 'O arquivo mudou no disco',
            texto: `Alguém gravou ${p.caminho} enquanto você editava.`,
            sim: 'Ler o novo',
          })) !== null
        )
          await le();
      },
      { defer: true },
    ),
  );
  const tecla = (e: KeyboardEvent) => teclaDesfaz(e, d);
  onMount(() => {
    addEventListener('keydown', tecla);
    onCleanup(() => removeEventListener('keydown', tecla));
  });
  return (
    <Show
      when={livro() && folhas()[qual()]}
      fallback={
        <div class="espera" role="status">
          {falhou() ? `Não consegui abrir ${p.caminho.split('/').at(-1)}` : 'Abrindo'}
        </div>
      }
    >
      {(f) => (
        <section class="editor-v">
          <Barra d={d} exporta={saidas(semFim(p.caminho), folhas, qual, async () => bytes(), p.caminho)}>
            <span class="mono fraco cheio">{p.caminho}</span>
            <Show when={sujo()}>
              <button type="button" class="comum compacto" onClick={manda}>
                Salvar
              </button>
            </Show>
          </Barra>
          <Show when={qual() + 1} keyed>
            <Grade nome={f().nome} folha={f()} fixa aviso={avisa} seletor={() => {}} muda={muda} />
          </Show>
          <footer class="rodape-ed">
            <Show when={folhas().length > 1} fallback={<span class="num">{f().linhas.length} linhas</span>}>
              <div class="folhas-ed" role="tablist" aria-label="Folhas">
                <For each={folhas().map((x) => x.nome)}>
                  {(n, i) => (
                    <button type="button" role="tab" aria-selected={qual() === i()} onClick={() => vai(i())}>
                      {n}
                    </button>
                  )}
                </For>
              </div>
            </Show>
            <span class="folga" />
            <span class="num">{aviso()}</span>
          </footer>
        </section>
      )}
    </Show>
  );
}
export default function Planilha(p: { caminho: string }) {
  return (
    <Show when={/\.xlsx$/i.test(p.caminho)} fallback={<Csv caminho={p.caminho} />}>
      <Excel caminho={p.caminho} />
    </Show>
  );
}
