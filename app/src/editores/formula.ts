// Conta de planilha: SOMA(A1:B3)*2, SE, MEDIA. Aceita os nomes em portugues e em ingles, ponto e virgula ou virgula.
export type Valor = number | string | boolean | null;
export class ErroConta extends Error {}
export const letra = (c: number): string => (c < 26 ? '' : letra(Math.floor(c / 26) - 1)) + String.fromCharCode(65 + (c % 26));
export const coluna = (l: string) => [...l.toUpperCase()].reduce((n, x) => n * 26 + x.charCodeAt(0) - 64, 0) - 1;
export const nomeCelula = (l: number, c: number) => `${letra(c)}${l + 1}`;

const PT: Record<string, string> = {
  SOMA: 'SUM',
  MEDIA: 'AVERAGE',
  MINIMO: 'MIN',
  MAXIMO: 'MAX',
  'CONT.NUM': 'COUNT',
  'CONT.VALORES': 'COUNTA',
  'CONT.SE': 'COUNTIF',
  SOMASE: 'SUMIF',
  SE: 'IF',
  E: 'AND',
  OU: 'OR',
  NAO: 'NOT',
  ARRED: 'ROUND',
  ARREDONDAR: 'ROUND',
  'ARREDONDAR.PARA.CIMA': 'ROUNDUP',
  'ARREDONDAR.PARA.BAIXO': 'ROUNDDOWN',
  INT: 'INT',
  RESTO: 'MOD',
  POTENCIA: 'POWER',
  RAIZ: 'SQRT',
  SEERRO: 'IFERROR',
  CONCATENAR: 'CONCATENATE',
  CONCAT: 'CONCATENATE',
  'NUM.CARACT': 'LEN',
  MAIUSCULA: 'UPPER',
  MINUSCULA: 'LOWER',
  ESQUERDA: 'LEFT',
  DIREITA: 'RIGHT',
  ARRUMAR: 'TRIM',
  PROCV: 'VLOOKUP',
  MED: 'MEDIAN',
};
const semAcento = (t: string) =>
  t
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();
const emIngles = (n: string) => PT[semAcento(n)] ?? semAcento(n);

type Peca = { t: 'num' | 'txt' | 'cel' | 'faixa' | 'nome' | 'op' | 'sep' | 'abre' | 'fecha'; v: string };
const REGRAS: [Peca['t'], RegExp][] = [
  ['txt', /^"(?:[^"]|"")*"/],
  ['faixa', /^\$?[A-Z]{1,3}\$?\d+:\$?[A-Z]{1,3}\$?\d+/i],
  ['nome', /^[A-ZÀ-Ý][A-ZÀ-Ý0-9._]*(?=\s*\()/i],
  ['cel', /^\$?[A-Z]{1,3}\$?\d+(?![\w.])/i],
  ['num', /^\d+(?:\.\d+)?(?:e[+-]?\d+)?/i],
  ['nome', /^(?:VERDADEIRO|FALSO|TRUE|FALSE)\b/i],
  ['op', /^(?:<>|<=|>=|[-+*/^&=<>%])/],
  ['sep', /^[;,]/],
  ['abre', /^\(/],
  ['fecha', /^\)/],
];
const separa = (t: string) => {
  const v: Peca[] = [];
  // 1,5 so e numero quando as partes se separam por ponto e virgula.
  let r = /;/.test(t) ? t.replace(/(\d),(\d)/g, '$1.$2') : t;
  let fundo = 0;
  while ((r = r.trimStart())) {
    if (!fundo) r = r.replace(/^(\d+),(\d+)/, '$1.$2');
    const x = REGRAS.map(([tipo, re]) => [tipo, r.match(re)?.[0]] as const).find((y) => y[1]);
    if (!x) throw new ErroConta('#ESCRITA');
    v.push({ t: x[0], v: x[1]! });
    fundo += x[0] === 'abre' ? 1 : x[0] === 'fecha' ? -1 : 0;
    r = r.slice(x[1]!.length);
  }
  return v;
};
const num = (v: Valor): number => {
  if (typeof v === 'number') return v;
  if (v === null || v === '') return 0;
  if (typeof v === 'boolean') return +v;
  const n = numeroDe(v);
  if (n === null) throw new ErroConta('#VALOR');
  return n;
};
/** Le "1.234,50", "R$ 10", "12%" e "3.5". Devolve null quando e texto. */
export const numeroDe = (t: string): number | null => {
  let x = t.trim().replace(/^(-?)\s*R\$\s*/, '$1');
  if (!x) return null;
  const pct = x.endsWith('%');
  if (pct) x = x.slice(0, -1).trim();
  if (/^-?\d{1,3}(\.\d{3}){2,}$|^-?\d{1,3}(\.\d{3})+,\d+$/.test(x) || /^-?\d+,\d+$/.test(x)) x = x.replaceAll('.', '').replace(',', '.');
  if (!/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(x)) return null;
  return pct ? +x / 100 : +x;
};
const certo = (v: Valor) => (typeof v === 'string' ? v !== '' && v.toUpperCase() !== 'FALSO' : !!v);
const compara = (a: Valor, b: Valor) => {
  const [x, y] = [typeof a === 'string' ? (numeroDe(a) ?? a) : (a ?? 0), typeof b === 'string' ? (numeroDe(b) ?? b) : (b ?? 0)];
  if (typeof x === 'number' && typeof y === 'number') return x - y;
  return String(a ?? '').localeCompare(String(b ?? ''), 'pt-BR', { sensitivity: 'base' });
};
const criterio = (c: Valor) => {
  const m = String(c ?? '').match(/^(<>|<=|>=|<|>|=)?([\s\S]*)$/)!;
  return (v: Valor) => {
    if (v === null || v === '') return false;
    const d = compara(v, m[2]);
    return { '<>': d !== 0, '<=': d <= 0, '>=': d >= 0, '<': d < 0, '>': d > 0 }[m[1]] ?? d === 0;
  };
};
type Arg = Valor | Valor[][];
const plano = (v: Arg[]) => v.flatMap((a) => (Array.isArray(a) ? a.flat() : [a]));
const numeros = (v: Arg[]) =>
  plano(v).flatMap((x) => {
    if (typeof x === 'number') return [x];
    const n = typeof x === 'string' ? numeroDe(x) : null;
    return n === null ? [] : [n];
  });
const um = (a: Arg): Valor => (Array.isArray(a) ? (a[0]?.[0] ?? null) : (a ?? null));
const casas = (n: number, c: number, f: (x: number) => number) => {
  const p = 10 ** c;
  return f(+(n * p).toPrecision(15)) / p;
};
const FAZ: Record<string, (v: Arg[]) => Valor> = {
  SUM: (v) =>
    +numeros(v)
      .reduce((a, b) => a + b, 0)
      .toPrecision(15),
  AVERAGE: (v) => {
    const n = numeros(v);
    if (!n.length) throw new ErroConta('#DIV/0!');
    return n.reduce((a, b) => a + b, 0) / n.length;
  },
  MEDIAN: (v) => {
    const n = numeros(v).sort((a, b) => a - b);
    if (!n.length) throw new ErroConta('#NUM');
    const m = n.length >> 1;
    return n.length % 2 ? n[m] : (n[m - 1] + n[m]) / 2;
  },
  MIN: (v) => {
    const n = numeros(v);
    return n.length ? n.reduce((a, b) => Math.min(a, b)) : 0;
  },
  MAX: (v) => {
    const n = numeros(v);
    return n.length ? n.reduce((a, b) => Math.max(a, b)) : 0;
  },
  COUNT: (v) => numeros(v).length,
  COUNTA: (v) => plano(v).filter((x) => x !== null && x !== '').length,
  COUNTIF: ([f, c]) => plano([f]).filter(criterio(um(c))).length,
  SUMIF: ([f, c, s]) => {
    const ok = criterio(um(c));
    const a = plano([f]);
    const b = s === undefined ? a : plano([s]);
    return a.reduce<number>((t, x, i) => (ok(x) ? t + num(b[i] ?? 0) : t), 0);
  },
  AND: (v) => plano(v).every(certo),
  OR: (v) => plano(v).some(certo),
  NOT: ([a]) => !certo(um(a)),
  ROUND: ([a, b]) => {
    const n = num(um(a));
    return Math.sign(n) * casas(Math.abs(n), num(um(b)), Math.round);
  },
  ROUNDUP: ([a, b]) => {
    const n = num(um(a));
    return Math.sign(n) * casas(Math.abs(n), num(um(b)), Math.ceil);
  },
  ROUNDDOWN: ([a, b]) => {
    const n = num(um(a));
    return Math.sign(n) * casas(Math.abs(n), num(um(b)), Math.floor);
  },
  ABS: ([a]) => Math.abs(num(um(a))),
  INT: ([a]) => Math.floor(num(um(a))),
  SQRT: ([a]) => {
    const n = num(um(a));
    if (n < 0) throw new ErroConta('#NUM');
    return Math.sqrt(n);
  },
  MOD: ([a, b]) => {
    const d = num(um(b));
    if (!d) throw new ErroConta('#DIV/0!');
    return num(um(a)) - d * Math.floor(num(um(a)) / d);
  },
  POWER: ([a, b]) => num(um(a)) ** num(um(b)),
  CONCATENATE: (v) =>
    plano(v)
      .map((x) => mostra(x))
      .join(''),
  LEN: ([a]) => String(um(a) ?? '').length,
  UPPER: ([a]) => String(um(a) ?? '').toUpperCase(),
  LOWER: ([a]) => String(um(a) ?? '').toLowerCase(),
  TRIM: ([a]) =>
    String(um(a) ?? '')
      .trim()
      .replace(/ +/g, ' '),
  LEFT: ([a, b]) => String(um(a) ?? '').slice(0, b === undefined ? 1 : num(um(b))),
  RIGHT: ([a, b]) => {
    const n = b === undefined ? 1 : num(um(b));
    return n ? String(um(a) ?? '').slice(-n) : '';
  },
  VLOOKUP: ([o, f, c, perto]) => {
    if (!Array.isArray(f)) throw new ErroConta('#VALOR');
    const k = um(o);
    const exato = perto !== undefined && !certo(um(perto));
    const l = exato ? f.find((x) => compara(x[0], k) === 0) : [...f].reverse().find((x) => x[0] !== null && compara(x[0], k) <= 0);
    if (!l) throw new ErroConta('#N/D');
    return l[num(um(c)) - 1] ?? null;
  },
};
/** Faz a conta. `le` devolve o valor de uma celula; `=` no comeco ja foi tirado. */
export const calcula = (texto: string, le: (l: number, c: number) => Valor): Valor => {
  const v = separa(texto);
  let i = 0;
  const onde = (t: string) => {
    const m = t.replaceAll('$', '').match(/^([A-Z]+)(\d+)$/i)!;
    return [+m[2] - 1, coluna(m[1])] as const;
  };
  const come = (...ops: string[]) => (v[i]?.t === 'op' && ops.includes(v[i].v) ? v[i++].v : null);
  const faixa = (t: string) => {
    const [a, b] = t.split(':').map(onde);
    const r: Valor[][] = [];
    if ((b[0] - a[0] + 1) * (b[1] - a[1] + 1) > 200_000) throw new ErroConta('#NUM');
    for (let l = Math.min(a[0], b[0]); l <= Math.max(a[0], b[0]); l++) {
      const x: Valor[] = [];
      for (let c = Math.min(a[1], b[1]); c <= Math.max(a[1], b[1]); c++) x.push(le(l, c));
      r.push(x);
    }
    return r;
  };
  const atomo = (): Arg => {
    const p = v[i++];
    if (!p) throw new ErroConta('#ESCRITA');
    if (p.t === 'num') return +p.v;
    if (p.t === 'txt') return p.v.slice(1, -1).replaceAll('""', '"');
    if (p.t === 'cel') {
      const [l, c] = onde(p.v);
      return le(l, c);
    }
    if (p.t === 'faixa') return faixa(p.v);
    if (p.t === 'abre') {
      const r = junta();
      if (v[i++]?.t !== 'fecha') throw new ErroConta('#ESCRITA');
      return r;
    }
    if (p.t === 'nome') {
      if (v[i]?.t !== 'abre') return /^(VERDADEIRO|TRUE)$/i.test(p.v);
      i++;
      const n = emIngles(p.v);
      const args: Arg[] = [];
      const pula = () => {
        let fundo = 0;
        while (i < v.length) {
          if (v[i].t === 'abre') fundo++;
          else if (v[i].t === 'fecha') {
            if (!fundo) break;
            fundo--;
          } else if (v[i].t === 'sep' && !fundo) break;
          i++;
        }
      };
      // SE e SEERRO so calculam o lado que vale.
      let k = 0;
      while (v[i] && v[i].t !== 'fecha') {
        if (n === 'IF' && k === 1 && !certo(um(args[0]))) {
          pula();
          args.push(null);
        } else if (n === 'IF' && k === 2 && certo(um(args[0]))) {
          pula();
          args.push(null);
        } else if (n === 'IFERROR' && k === 0) {
          const de = i;
          try {
            args.push(junta());
          } catch {
            i = de;
            pula();
            args.push([]);
          }
        } else args.push(junta());
        k++;
        if (v[i]?.t === 'sep') i++;
        else break;
      }
      if (v[i++]?.t !== 'fecha') throw new ErroConta('#ESCRITA');
      if (n === 'IF') return certo(um(args[0])) ? um(args[1]) : args.length > 2 ? um(args[2]) : false;
      if (n === 'IFERROR') return Array.isArray(args[0]) && !args[0].length ? um(args[1]) : um(args[0]);
      if (!FAZ[n]) throw new ErroConta('#NOME');
      return FAZ[n](args);
    }
    throw new ErroConta('#ESCRITA');
  };
  const pct = (): Arg => {
    let a = atomo();
    while (come('%')) a = num(um(a)) / 100;
    return a;
  };
  const sinal = (): Arg => {
    const s = come('-', '+');
    if (!s) return pct();
    const x = sinal();
    return s === '-' ? -num(um(x)) : num(um(x));
  };
  const pot = (): Arg => {
    let a = sinal();
    while (come('^')) a = num(um(a)) ** num(um(sinal()));
    return a;
  };
  const vezes = (): Arg => {
    let a = pot();
    for (let o; (o = come('*', '/'));) {
      const b = num(um(pot()));
      if (o === '/' && !b) throw new ErroConta('#DIV/0!');
      a = o === '*' ? num(um(a)) * b : num(um(a)) / b;
    }
    return a;
  };
  const soma = (): Arg => {
    let a = vezes();
    for (let o; (o = come('+', '-'));) {
      const b = num(um(vezes()));
      a = +(o === '+' ? num(um(a)) + b : num(um(a)) - b).toPrecision(15);
    }
    return a;
  };
  const cola = (): Arg => {
    let a = soma();
    while (come('&')) a = mostra(um(a)) + mostra(um(soma()));
    return a;
  };
  const junta = (): Arg => {
    let a = cola();
    for (let o; (o = come('=', '<>', '<=', '>=', '<', '>'));) {
      const d = compara(um(a), um(cola()));
      a = { '=': d === 0, '<>': d !== 0, '<=': d <= 0, '>=': d >= 0, '<': d < 0, '>': d > 0 }[o]!;
    }
    return a;
  };
  const r = um(junta());
  if (i < v.length) throw new ErroConta('#ESCRITA');
  if (typeof r === 'number' && !Number.isFinite(r)) throw new ErroConta('#NUM');
  return r;
};
export const mostra = (v: Valor) =>
  v === null
    ? ''
    : typeof v === 'boolean'
      ? v
        ? 'VERDADEIRO'
        : 'FALSO'
      : typeof v === 'number'
        ? v.toLocaleString('pt-BR', { maximumFractionDigits: 10, useGrouping: false })
        : v;
/** A mesma conta com nomes em ingles e virgula, como o arquivo do Excel guarda. */
export const contaExcel = (texto: string) =>
  separa(texto)
    .map((p) =>
      p.t === 'nome' ? (/^VERDADEIRO$/i.test(p.v) ? 'TRUE' : /^FALSO$/i.test(p.v) ? 'FALSE' : emIngles(p.v)) : p.t === 'sep' ? ',' : p.v,
    )
    .join('');
/** Copiar uma conta para outra celula anda as referencias junto, menos as presas com $. */
export const anda = (texto: string, dl: number, dc: number) =>
  texto.replace(/"[^"]*"|(\$?)([A-Z]{1,3})(\$?)(\d+)(?![\w.(])/gi, (t, pc?: string, c?: string, pl?: string, l?: string) => {
    if (!c) return t;
    const nc = pc ? coluna(c) : coluna(c) + dc;
    const nl = pl ? +l! : +l! + dl;
    return nc < 0 || nl < 1 ? '#REF' : `${pc}${letra(nc)}${pl}${nl}`;
  });
/** Linha ou coluna que entra (+1) ou sai (-1) em `onde` empurra as referencias das contas. */
export const empurra = (texto: string, eixo: 'l' | 'c', onde: number, d: 1 | -1) =>
  texto.replace(/"[^"]*"|(\$?)([A-Z]{1,3})(\$?)(\d+)(?![\w.(])/gi, (t, pc?: string, c?: string, pl?: string, l?: string) => {
    if (!c) return t;
    const [nl, nc] = [+l! - 1, coluna(c)];
    const v = eixo === 'l' ? nl : nc;
    if (d === -1 && v === onde) return '#REF';
    const n = v >= onde + (d === -1 ? 1 : 0) ? v + d : v;
    return `${pc}${letra(eixo === 'c' ? n : nc)}${pl}${(eixo === 'l' ? n : nl) + 1}`;
  });
