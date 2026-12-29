// Planilha do Excel. Abrir e gravar mexe so nas celulas que mudaram: cor, largura, grafico e o resto do arquivo ficam como estavam.
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { coluna, contaExcel, nomeCelula, numeroDe } from './formula';

/** Texto como a pessoa digitou. Conta comeca com "=". `como` diz como mostrar o numero. */
export type Folha = {
  nome: string;
  linhas: string[][];
  como: Record<string, 'data' | 'hora' | 'pct' | 'real'>;
  larguras: number[];
  /** O que o Excel tinha calculado em cada conta, para as que o Concat nao sabe fazer. */
  era?: Record<string, { conta: string; valor: number | string }>;
};
export type Livro = { arquivos: Record<string, Uint8Array>; folhas: (Folha & { parte: string })[] };
const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const xml = (b?: Uint8Array) => new DOMParser().parseFromString(b ? strFromU8(b) : '<x/>', 'application/xml');
const escapa = (t: string) =>
  t
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
const filhos = (e: Element | Document, nome: string) => [...e.getElementsByTagNameNS('*', nome)];
const textoDe = (e: Element) =>
  filhos(e, 't')
    .filter((t) => t.parentElement?.localName !== 'rPh')
    .map((t) => t.textContent ?? '')
    .join('');
const DIA = 86_400_000;
const ZERO = Date.UTC(1899, 11, 30);
export const dataDe = (n: number, hora = false) => {
  const d = new Date(Math.round(ZERO + n * DIA));
  const p = (x: number) => String(x).padStart(2, '0');
  const h = `${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
  const dia = `${p(d.getUTCDate())}/${p(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;
  return hora ? (n < 1 ? h : `${dia} ${h}`) : dia;
};
/** "24/12/2026" volta a ser o numero de dias que o Excel guarda. */
export const deData = (t: string) => {
  const m = t.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?: (\d{1,2}):(\d{2}))?$/);
  return m ? (Date.UTC(+m[3], +m[2] - 1, +m[1], +(m[4] ?? 0), +(m[5] ?? 0)) - ZERO) / DIA : null;
};
const comoDe = (id: number, fmt: string): Folha['como'][string] | '' => {
  if (id === 9 || id === 10) return 'pct';
  if (id === 18 || id === 19 || id === 20 || id === 21 || id === 22 || (id >= 45 && id <= 47)) return 'hora';
  if (id >= 14 && id <= 17) return 'data';
  const f = fmt.replace(/"[^"]*"|\\.|\[[^\]]*\]/g, '');
  if (/%/.test(f)) return 'pct';
  if (/[dy]/i.test(f)) return /h/i.test(f) ? 'hora' : 'data';
  if (/h/i.test(f)) return 'hora';
  return /R\$|\$/.test(fmt) ? 'real' : '';
};

export const abreLivro = (dados: Uint8Array): Livro => {
  const arquivos = unzipSync(dados);
  const comuns = arquivos['xl/sharedStrings.xml'] ? filhos(xml(arquivos['xl/sharedStrings.xml']), 'si').map(textoDe) : [];
  const estilos = xml(arquivos['xl/styles.xml']);
  const fmts = new Map(filhos(estilos, 'numFmt').map((f) => [+f.getAttribute('numFmtId')!, f.getAttribute('formatCode') ?? '']));
  const jeitos = [...(filhos(estilos, 'cellXfs')[0]?.children ?? [])].map((x) => {
    const i = +(x.getAttribute('numFmtId') ?? 0);
    return comoDe(i, fmts.get(i) ?? '');
  });
  const rels = new Map(
    filhos(xml(arquivos['xl/_rels/workbook.xml.rels']), 'Relationship').map((r) => [r.getAttribute('Id'), r.getAttribute('Target') ?? '']),
  );
  const folhas = filhos(xml(arquivos['xl/workbook.xml']), 'sheet').flatMap((s) => {
    const alvo =
      rels.get(s.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') ?? s.getAttribute('r:id')) ??
      '';
    const parte = alvo.startsWith('/') ? alvo.slice(1) : `xl/${alvo}`;
    if (!arquivos[parte] || !/worksheet/.test(parte)) return [];
    const d = xml(arquivos[parte]);
    const linhas: string[][] = [];
    const como: Folha['como'] = {};
    const era: NonNullable<Folha['era']> = {};
    for (const c of filhos(d, 'c')) {
      const m = c.getAttribute('r')?.match(/^([A-Z]+)(\d+)$/);
      if (!m) continue;
      const [l, k] = [+m[2] - 1, coluna(m[1])];
      const t = c.getAttribute('t');
      const v = filhos(c, 'v')[0]?.textContent ?? '';
      const f = filhos(c, 'f')[0];
      const x = t === 's' ? (comuns[+v] ?? '') : t === 'inlineStr' ? textoDe(c) : t === 'b' ? (v === '1' ? 'VERDADEIRO' : 'FALSO') : v;
      const j = jeitos[+(c.getAttribute('s') ?? 0)];
      const lin = (linhas[l] ??= []);
      // Conta dividida entre celulas guarda o texto so na primeira: nas outras fica o valor.
      const texto = f?.textContent ? `=${f.textContent}` : x;
      lin[k] = j && !f?.textContent && (!t || t === 'n') && v !== '' && (j === 'data' || j === 'hora') ? dataDe(+v, j === 'hora') : texto;
      if (j) como[nomeCelula(l, k)] = j;
      if (f?.textContent && v !== '') era[nomeCelula(l, k)] = { conta: texto, valor: !t || t === 'n' ? +v : x };
    }
    const larg = Math.max(1, ...Array.from(linhas, (x) => x?.length ?? 0));
    const larguras: number[] = [];
    for (const c of filhos(d, 'col'))
      for (let i = +c.getAttribute('min')!; i <= Math.min(+c.getAttribute('max')!, 200); i++)
        larguras[i - 1] = Math.round(+(c.getAttribute('width') ?? 9) * 7.4 + 5);
    return [
      {
        nome: s.getAttribute('name') ?? 'Folha',
        parte,
        como,
        era,
        larguras,
        linhas: Array.from({ length: Math.max(1, linhas.length) }, (_, l) => Array.from({ length: larg }, (_, k) => linhas[l]?.[k] ?? '')),
      },
    ];
  });
  if (!folhas.length) throw new Error('Este arquivo não tem uma folha que dê para ler');
  return { arquivos, folhas };
};

/** Grava as folhas de volta. `vale` da o valor calculado de cada conta, para quem abre sem recalcular. */
export const fechaLivro = (
  antes: Livro,
  folhas: Folha[],
  vale: (folha: number, l: number, c: number) => number | string | boolean | null,
) => {
  const arquivos = { ...antes.arquivos };
  let mexeu = false;
  folhas.forEach((nova, n) => {
    const velha = antes.folhas[n];
    const d = xml(arquivos[velha.parte]);
    const dados = filhos(d, 'sheetData')[0];
    const linhas = new Map([...dados.children].map((r) => [+r.getAttribute('r')! - 1, r]));
    let mudou = false;
    const total = Math.max(nova.linhas.length, velha.linhas.length);
    for (let l = 0; l < total; l++) {
      const larg = Math.max(nova.linhas[l]?.length ?? 0, velha.linhas[l]?.length ?? 0);
      for (let k = 0; k < larg; k++) {
        const t = nova.linhas[l]?.[k] ?? '';
        const conta = t[0] === '=' && t.length > 1;
        if (t === (velha.linhas[l]?.[k] ?? '')) {
          if (!conta) continue;
          const c = [...(linhas.get(l)?.children ?? [])].find((x) => x.getAttribute('r') === nomeCelula(l, k));
          if (c) guardaValor(d, c, vale(n, l, k));
          mudou ||= !!c;
          continue;
        }
        mudou = true;
        let r = linhas.get(l);
        if (!r) {
          r = d.createElementNS(NS, 'row');
          r.setAttribute('r', String(l + 1));
          const depois = [...dados.children].find((x) => +x.getAttribute('r')! > l + 1);
          dados.insertBefore(r, depois ?? null);
          linhas.set(l, r);
        }
        const ref = nomeCelula(l, k);
        let c = [...r.children].find((x) => x.getAttribute('r') === ref);
        if (!c) {
          c = d.createElementNS(NS, 'c');
          c.setAttribute('r', ref);
          const depois = [...r.children].find((x) => coluna(x.getAttribute('r')!.replace(/\d+/, '')) > k);
          r.insertBefore(c, depois ?? null);
          r.removeAttribute('spans');
        }
        c.removeAttribute('t');
        c.replaceChildren();
        if (!t) continue;
        if (conta) {
          const f = d.createElementNS(NS, 'f');
          f.textContent = contaExcel(t.slice(1));
          c.append(f);
          guardaValor(d, c, vale(n, l, k));
          continue;
        }
        const j = velha.como[ref];
        const x = (j === 'data' || j === 'hora' ? deData(t) : null) ?? numeroDe(t);
        if (x !== null) guardaValor(d, c, x);
        else {
          c.setAttribute('t', 'inlineStr');
          const [is, tx] = [d.createElementNS(NS, 'is'), d.createElementNS(NS, 't')];
          tx.setAttribute('xml:space', 'preserve');
          tx.textContent = t;
          is.append(tx);
          c.append(is);
        }
      }
    }
    if (!mudou) return;
    mexeu = true;
    const dim = filhos(d, 'dimension')[0];
    dim?.remove();
    arquivos[velha.parte] = strToU8(new XMLSerializer().serializeToString(d));
  });
  if (mexeu) {
    // A ordem de calculo guardada nao vale mais. O Excel refaz sozinho ao abrir.
    delete arquivos['xl/calcChain.xml'];
    for (const p of ['[Content_Types].xml', 'xl/_rels/workbook.xml.rels'])
      if (arquivos[p]) arquivos[p] = strToU8(strFromU8(arquivos[p]).replace(/<(Override|Relationship)[^>]*calcChain[^>]*\/>/g, ''));
    const w = xml(arquivos['xl/workbook.xml']);
    let calc = filhos(w, 'calcPr')[0];
    if (!calc) {
      calc = w.createElementNS(NS, 'calcPr');
      const depois = [...w.documentElement.children].find((x) =>
        ['oleSize', 'customWorkbookViews', 'pivotCaches', 'extLst'].includes(x.localName),
      );
      w.documentElement.insertBefore(calc, depois ?? null);
    }
    calc.setAttribute('fullCalcOnLoad', '1');
    arquivos['xl/workbook.xml'] = strToU8(new XMLSerializer().serializeToString(w));
  }
  return zipSync(arquivos, { level: 6 });
};
const guardaValor = (d: Document, c: Element, v: number | string | boolean | null) => {
  filhos(c, 'v').forEach((x) => x.remove());
  c.removeAttribute('t');
  if (v === null) return;
  if (typeof v === 'string') c.setAttribute('t', v[0] === '#' ? 'e' : 'str');
  if (typeof v === 'boolean') c.setAttribute('t', 'b');
  const x = d.createElementNS(NS, 'v');
  x.textContent = typeof v === 'boolean' ? String(+v) : String(v);
  c.append(x);
};

const CAB = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
/** Livro novo, com a primeira linha destacada e presa no topo. */
export const novoLivro = (
  folhas: { nome: string; linhas: string[][] }[],
  vale: (folha: number, l: number, c: number) => number | string | boolean | null,
) => {
  const nomes = new Set<string>();
  const nome = (t: string) => {
    const b =
      t
        .replace(/[[\]:*?/\\]/g, ' ')
        .trim()
        .slice(0, 28) || 'Folha';
    let n = b;
    for (let i = 2; nomes.has(n.toLowerCase()); i++) n = `${b} ${i}`;
    nomes.add(n.toLowerCase());
    return n;
  };
  const cel = (t: string, n: number, l: number, k: number) => {
    const r = `r="${nomeCelula(l, k)}"${l ? '' : ' s="1"'}`;
    if (!t) return '';
    if (t[0] === '=' && t.length > 1) {
      const v = vale(n, l, k);
      let f = '';
      try {
        f = `<f>${escapa(contaExcel(t.slice(1)))}</f>`;
      } catch {
        /* conta que nao da para ler vai como texto */
      }
      if (f)
        return typeof v === 'number'
          ? `<c ${r}>${f}<v>${v}</v></c>`
          : `<c ${r} t="${String(v)[0] === '#' ? 'e' : 'str'}">${f}<v>${escapa(String(v ?? ''))}</v></c>`;
    }
    const x = /^0\d/.test(t.trim()) ? null : numeroDe(t);
    const d = x === null ? deData(t) : null;
    if (d !== null) return `<c r="${nomeCelula(l, k)}" s="2"><v>${d}</v></c>`;
    return x !== null ? `<c ${r}><v>${x}</v></c>` : `<c ${r} t="inlineStr"><is><t xml:space="preserve">${escapa(t)}</t></is></c>`;
  };
  const v = folhas.map((f) => ({ ...f, nome: nome(f.nome) }));
  const arq: Record<string, string> = {
    '[Content_Types].xml': `${CAB}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${v.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`,
    '_rels/.rels': `${CAB}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `${CAB}<workbook xmlns="${NS}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${v.map((f, i) => `<sheet name="${escapa(f.nome)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets><calcPr fullCalcOnLoad="1"/></workbook>`,
    'xl/_rels/workbook.xml.rels': `${CAB}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${v.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${v.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': `${CAB}<styleSheet xmlns="${NS}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left/><right/><top/><bottom style="thin"/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1"/><xf numFmtId="14" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs></styleSheet>`,
  };
  v.forEach((f, n) => {
    const larg = Math.max(1, ...f.linhas.map((l) => l.length));
    const cols = Array.from({ length: larg }, (_, k) =>
      Math.min(60, Math.max(9, ...f.linhas.slice(0, 300).map((l) => ((l[k] ?? '')[0] === '=' ? 10 : (l[k] ?? '').length + 2)))),
    );
    arq[`xl/worksheets/sheet${n + 1}.xml`] =
      `${CAB}<worksheet xmlns="${NS}"><sheetViews><sheetView workbookViewId="0"${n ? '' : ' tabSelected="1"'}><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${cols.map((w, k) => `<col min="${k + 1}" max="${k + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${f.linhas.map((l, i) => `<row r="${i + 1}">${l.map((t, k) => cel(t, n, i, k)).join('')}</row>`).join('')}</sheetData></worksheet>`;
  });
  return zipSync(Object.fromEntries(Object.entries(arq).map(([k, t]) => [k, strToU8(t)])), { level: 6 });
};
