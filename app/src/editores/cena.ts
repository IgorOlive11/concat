// O desenho que imagem, slide e video dividem: uma cena com itens, pintada sempre pelo mesmo codigo, na tela e no arquivo exportado.
import { FOLHA, paleta } from '../../../tema/nucleo.js';
import { tema } from '../loja';
import { pj, urlDo } from '../ponte';

export type Filtros = { brilho?: number; contraste?: number; saturacao?: number; desfoque?: number };
export type Item = {
  id: string;
  tipo: 'texto' | 'imagem' | 'forma' | 'video';
  nome?: string;
  x: number;
  y: number;
  w: number;
  h: number;
  giro?: number;
  opacidade?: number;
  sombra?: boolean;
  oculto?: boolean;
  preso?: boolean;
  raio?: number;
  texto?: string;
  fonte?: string;
  tamanho?: number;
  peso?: number;
  italico?: boolean;
  cor?: string;
  alinha?: 'left' | 'center' | 'right';
  vertical?: 'topo' | 'meio' | 'base';
  entrelinha?: number;
  forma?: 'retangulo' | 'elipse' | 'linha';
  fundo?: string;
  borda?: string;
  bordaL?: number;
  src?: string;
  encaixe?: 'cobre' | 'cabe';
  /** Aproximacao e ponto de interesse (de 0 a 1) quando a imagem cobre a moldura. */
  zoom?: number;
  focoX?: number;
  focoY?: number;
  filtros?: Filtros;
};
export type Cena = { w: number; h: number; fundo: string; itens: Item[] };
export type Fonte = CanvasImageSource & { width?: number; height?: number };

export const FONTES = [
  'Archivo Variable',
  'JetBrains Mono Variable',
  'Arial',
  'Georgia',
  'Impact',
  'Times New Roman',
  'Trebuchet MS',
  'Verdana',
];
export const nomeFonte = (f = FONTES[0]) => f.replace(' Variable', '');
export const novoId = () => Math.random().toString(36).slice(2, 9);
export const cores = () => {
  const p = paleta(tema()) as unknown as Record<string, string>;
  return { fundo: p.bg, texto: p.tx, fraco: p.mu, painel: p.cd, destaque: p.ac, realce: tema().cor, segundo: tema().c2 };
};
const familia = (f = FONTES[0]) => `'${f}', ${/Mono/.test(f) ? 'monospace' : /Georgia|Times/.test(f) ? 'serif' : 'sans-serif'}`;
export const estiloFonte = (i: Item) => `${i.italico ? 'italic ' : ''}${i.peso ?? 400} ${i.tamanho ?? 32}px ${familia(i.fonte)}`;

const midias = new Map<string, Promise<string>>();
/** Endereco de video ou som que este motor consegue tocar. Se ele nao toca direto da pasta, le o arquivo para a memoria. */
export const enderecoMidia = (projeto: string, src: string) => {
  const k = `${projeto}:${src}`;
  let p = midias.get(k);
  if (!p) {
    p = (async () => {
      const u = await endereco(projeto, src);
      const e = document.createElement('video');
      e.preload = 'metadata';
      const toca = await new Promise<boolean>((ok) => {
        e.onloadedmetadata = () => ok(true);
        e.onerror = () => ok(false);
        setTimeout(() => ok(false), 8000);
        e.src = u;
      });
      e.removeAttribute('src');
      return toca || u.startsWith('blob:') ? u : URL.createObjectURL(await (await fetch(u)).blob());
    })();
    p.catch(() => midias.delete(k));
    midias.set(k, p);
  }
  return p;
};

const memoria = new Map<string, Promise<HTMLImageElement>>();
const prontas = new Map<string, HTMLImageElement>();
/** Endereco de um arquivo do projeto, ou a propria imagem quando ela veio junto no texto. */
export const endereco = (projeto: string, src: string) => (/^(data|blob):/.test(src) ? src : urlDo(projeto, src));
export const carrega = (projeto: string, src: string) => {
  const k = `${projeto}:${src}`;
  let p = memoria.get(k);
  if (!p) {
    p = (async () => {
      const i = new Image();
      i.crossOrigin = 'anonymous';
      i.src = await endereco(projeto, src);
      await i.decode();
      prontas.set(k, i);
      return i;
    })();
    p.catch(() => memoria.delete(k));
    memoria.set(k, p);
  }
  return p;
};
export const esquece = (projeto: string, src: string) => {
  midias.delete(`${projeto}:${src}`);
  memoria.delete(`${projeto}:${src}`);
  prontas.delete(`${projeto}:${src}`);
};
export const pronta = (projeto: string, src: string) => prontas.get(`${projeto}:${src}`);
export const carregaTudo = async (projeto: string, itens: Item[]) => {
  await Promise.all(itens.filter((i) => i.tipo === 'imagem' && i.src).map((i) => carrega(projeto, i.src!).catch(() => null)));
  await Promise.all(
    [...new Set(itens.filter((i) => i.tipo === 'texto').map(estiloFonte))].map((f) => document.fonts.load(f).catch(() => [])),
  );
};

type Linha = { texto: string; recuo: number };
/** Quebra o texto na largura da caixa. Linha que comeca com "• " ou "- " vira item de lista, com recuo. */
export const linhasDe = (c: CanvasRenderingContext2D, i: Item): Linha[] => {
  c.font = estiloFonte(i);
  const r: Linha[] = [];
  for (const par of (i.texto ?? '').split('\n')) {
    const lista = par.match(/^\s*[-•]\s+/);
    const recuo = lista ? c.measureText('•  ').width : 0;
    const corpo = lista ? par.slice(lista[0].length) : par;
    const max = Math.max(1, i.w - recuo);
    let linha = '';
    let primeira = true;
    const fecha = () => {
      r.push({ texto: `${lista && primeira ? '\u0001' : ''}${linha}`, recuo });
      primeira = false;
      linha = '';
    };
    for (let p of corpo.split(' ')) {
      const junto = linha ? `${linha} ${p}` : p;
      if (c.measureText(junto).width <= max) {
        linha = junto;
        continue;
      }
      if (linha) fecha();
      while (p.length > 1 && c.measureText(p).width > max) {
        let n = p.length - 1;
        while (n > 1 && c.measureText(p.slice(0, n)).width > max) n--;
        linha = p.slice(0, n);
        fecha();
        p = p.slice(n);
      }
      linha = p;
    }
    fecha();
  }
  return r;
};
export const alturaLinha = (i: Item) => (i.tamanho ?? 32) * (i.entrelinha ?? 1.2);
let medidor: CanvasRenderingContext2D | undefined;
export const alturaTexto = (i: Item) => {
  medidor ??= document.createElement('canvas').getContext('2d')!;
  return Math.ceil(linhasDe(medidor, i).length * alturaLinha(i));
};

const contorno = (c: CanvasRenderingContext2D, i: Item) => {
  c.beginPath();
  if (i.forma === 'elipse' && i.tipo === 'forma') c.ellipse(i.w / 2, i.h / 2, i.w / 2, i.h / 2, 0, 0, Math.PI * 2);
  else c.roundRect(0, 0, i.w, i.h, Math.min(i.raio ?? 0, i.w / 2, i.h / 2));
};
const filtro = (f?: Filtros) =>
  f
    ? `brightness(${f.brilho ?? 100}%) contrast(${f.contraste ?? 100}%) saturate(${f.saturacao ?? 100}%) blur(${f.desfoque ?? 0}px)`
    : 'none';

/** Parte da imagem que aparece na moldura, em pixels da propria imagem. */
export const recorte = (i: Item, iw: number, ih: number) => {
  const cobre = i.encaixe !== 'cabe';
  const escala = (cobre ? Math.max(i.w / iw, i.h / ih) : Math.min(i.w / iw, i.h / ih)) * (cobre ? Math.max(1, i.zoom ?? 1) : 1);
  const lw = iw * escala;
  const lh = ih * escala;
  if (!cobre) return { sx: 0, sy: 0, sw: iw, sh: ih, dx: (i.w - lw) / 2, dy: (i.h - lh) / 2, dw: lw, dh: lh };
  const sw = i.w / escala;
  const sh = i.h / escala;
  return { sx: (iw - sw) * (i.focoX ?? 0.5), sy: (ih - sh) * (i.focoY ?? 0.5), sw, sh, dx: 0, dy: 0, dw: i.w, dh: i.h };
};

const pintaTexto = (c: CanvasRenderingContext2D, i: Item) => {
  const linhas = linhasDe(c, i);
  const alt = alturaLinha(i);
  const total = linhas.length * alt;
  const topo = i.vertical === 'meio' ? (i.h - total) / 2 : i.vertical === 'base' ? i.h - total : 0;
  c.fillStyle = i.cor ?? cores().texto;
  c.textBaseline = 'middle';
  c.textAlign = i.alinha ?? 'left';
  linhas.forEach((l, n) => {
    const y = topo + alt * (n + 0.5);
    const t = l.texto.replace('\u0001', '');
    const x = i.alinha === 'center' ? i.w / 2 + l.recuo / 2 : i.alinha === 'right' ? i.w : l.recuo;
    c.fillText(t, x, y);
    if (l.texto[0] === '\u0001') {
      const antes = i.alinha === 'center' ? x - c.measureText(t).width / 2 : i.alinha === 'right' ? x - c.measureText(t).width : l.recuo;
      c.textAlign = 'left';
      c.fillText('•', antes - l.recuo, y);
      c.textAlign = i.alinha ?? 'left';
    }
  });
};

export type Quadros = (i: Item) => { fonte: CanvasImageSource; w: number; h: number } | null | undefined;
export const pintaItem = (c: CanvasRenderingContext2D, i: Item, projeto: string, quadros?: Quadros) => {
  if (i.oculto) return;
  c.save();
  c.translate(i.x + i.w / 2, i.y + i.h / 2);
  c.rotate(((i.giro ?? 0) * Math.PI) / 180);
  c.translate(-i.w / 2, -i.h / 2);
  c.globalAlpha *= (i.opacidade ?? 100) / 100;
  if (i.sombra) {
    c.shadowColor = FOLHA.sombra;
    c.shadowBlur = 26;
    c.shadowOffsetY = 10;
  }
  if (i.tipo === 'texto') {
    if (i.fundo) {
      contorno(c, i);
      c.fillStyle = i.fundo;
      c.fill();
      c.shadowColor = 'transparent';
    }
    pintaTexto(c, i);
  } else if (i.tipo === 'forma') {
    if (i.forma === 'linha') {
      c.strokeStyle = i.borda ?? i.fundo ?? cores().texto;
      c.lineWidth = i.bordaL ?? 4;
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(0, i.h / 2);
      c.lineTo(i.w, i.h / 2);
      c.stroke();
    } else {
      contorno(c, i);
      if (i.fundo) {
        c.fillStyle = i.fundo;
        c.fill();
      }
      if (i.bordaL) {
        c.shadowColor = 'transparent';
        c.strokeStyle = i.borda ?? cores().texto;
        c.lineWidth = i.bordaL;
        c.stroke();
      }
    }
  } else {
    const img = i.tipo === 'imagem' && i.src ? pronta(projeto, i.src) : undefined;
    const q = quadros?.(i) ?? (img ? { fonte: img, w: img.naturalWidth, h: img.naturalHeight } : null);
    if (q?.w && q.h) {
      const r = recorte(i, q.w, q.h);
      if (i.sombra && i.encaixe !== 'cabe') {
        contorno(c, i);
        c.fillStyle = FOLHA.chapada;
        c.fill();
        c.shadowColor = 'transparent';
      }
      contorno(c, i);
      c.clip();
      c.filter = filtro(i.filtros);
      c.imageSmoothingQuality = 'high';
      c.drawImage(q.fonte, r.sx, r.sy, r.sw, r.sh, r.dx, r.dy, r.dw, r.dh);
      c.filter = 'none';
    } else {
      contorno(c, i);
      c.fillStyle = cores().painel;
      c.fill();
    }
  }
  c.restore();
};
export const pintaCena = (c: CanvasRenderingContext2D, cena: Cena, projeto: string, escala = 1, fora?: string) => {
  c.setTransform(escala, 0, 0, escala, 0, 0);
  c.clearRect(0, 0, cena.w, cena.h);
  if (cena.fundo) {
    c.fillStyle = cena.fundo;
    c.fillRect(0, 0, cena.w, cena.h);
  }
  for (const i of cena.itens) if (i.id !== fora) pintaItem(c, i, projeto);
};
export const telaDe = async (cena: Cena, projeto: string, escala = 1) => {
  await carregaTudo(projeto, cena.itens);
  const t = document.createElement('canvas');
  t.width = Math.round(cena.w * escala);
  t.height = Math.round(cena.h * escala);
  pintaCena(t.getContext('2d')!, cena, projeto, escala);
  return t;
};
export const comoBytes = async (t: HTMLCanvasElement, tipo: string, qualidade = 0.92) => {
  const b = await new Promise<Blob | null>((ok) => t.toBlob(ok, tipo, qualidade));
  if (!b) throw new Error('Não deu para gerar a imagem');
  return new Uint8Array(await b.arrayBuffer());
};

export const paraBase64 = (b: Uint8Array) => {
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
};
export const deBase64 = (t: string) => Uint8Array.from(atob(t), (c) => c.charCodeAt(0));
/** Guarda um arquivo solto na tela em `midia/`, sem apagar um que ja tenha o mesmo nome. */
export const guardaMidia = async (projeto: string, nome: string, dados: Uint8Array) => {
  const limpo =
    nome
      .normalize('NFD')
      .replace(/[^\w.-]+/g, '-')
      .replace(/^[-.]+/, '') || 'imagem.png';
  const ja = new Set(await pj(projeto, 'todos', {}).catch(() => [] as string[]));
  const [, raiz, fim] = limpo.match(/^(.*?)(\.\w+)?$/)!;
  let c = `midia/${limpo}`;
  for (let n = 2; ja.has(c); n++) c = `midia/${raiz}-${n}${fim ?? ''}`;
  await pj(projeto, 'gravarBytes', { caminho: c, dados: paraBase64(dados) });
  return c;
};

export const arrumaItem = (x: Partial<Item>): Item => ({
  ...x,
  id: x.id ?? novoId(),
  tipo: x.tipo ?? 'forma',
  x: +(x.x ?? 0),
  y: +(x.y ?? 0),
  w: Math.max(1, +(x.w ?? 200)),
  h: Math.max(1, +(x.h ?? 100)),
});
