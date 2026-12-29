// O que a tela sabe do filme aberto e como ela fala com o motor (nucleo/filme). Todo tempo aqui e em quadros.
import { cano, pede } from '../../ponte';

export type Clipe = {
  id: number;
  midia: number;
  nome: string;
  tipo: 'video' | 'foto' | 'texto' | 'forma' | 'som' | 'cor' | 'ajuste' | 'grupo';
  de: number;
  dura: number;
  /** Segundo da midia em que o clipe comeca. */
  ini: number;
  vel: number;
  volta: boolean;
  /** O som e a imagem do mesmo arquivo andam juntos. */
  liga: number | null;
  grupo: number | null;
  some: boolean;
  ganho: number;
  volume: number | null;
  fx: string[];
  chaves: number[];
};
export type Troca = { id: number; efeito: string; de: number; dura: number; a: number | null; b: number | null };
export type Trilha = {
  id: number;
  nome: string;
  trava: boolean;
  some: boolean;
  mudo: boolean;
  solo: boolean;
  volume: number;
  clipes: Clipe[];
  trocas: Troca[];
};
export type Fala = { id: number; de: number; dura: number; texto: string };
export type Legenda = { id: number; nome: string; some: boolean; estilo: Record<string, unknown>; falas: Fala[] };
export type Midia = {
  id: number;
  nome: string;
  tipo: 'video' | 'foto' | 'som' | 'cor';
  segundos: number;
  falta: boolean;
  w: number | null;
  h: number | null;
  som: boolean;
  caminho: string;
};
export type Estado = {
  w: number;
  h: number;
  fps: number;
  dura: number;
  sujo: boolean;
  desfaz: boolean;
  refaz: boolean;
  versao: number;
  video: Trilha[];
  audio: Trilha[];
  legendas: Legenda[];
  marcas: { id: number; de: number; nome: string }[];
  midia: Midia[];
  trabalhos: { id: number; label: string; progress: number }[];
  resposta?: unknown;
};
type Especie =
  | { t: 'numero'; de: number; ate: number; un: string; casas: number }
  | { t: 'escolha'; opcoes: string[] }
  | { t: 'ponto' | 'cor' | 'liga' | 'texto' | 'curva' | 'roda' | 'caminho' };
export type Valor = number | string | boolean | [number, number] | null;
export type Param = {
  id: string;
  nome: string;
  grupo: string | null;
  tipo: Especie;
  valor: Valor;
  padrao: Valor;
  anima: boolean;
  chaves: { q: number; t: number; valor: Valor; jeito: string }[];
};
export type Efeito = { n: number; id: string; nome: string; liga: boolean; fixo: boolean; mascaras: number; params: Param[] };
export type Quad = [number, number][];
export type Inteiro = {
  id: number;
  tipo: Clipe['tipo'];
  nome: string;
  vel: number;
  volta: boolean;
  tom: boolean;
  ganho: number;
  w: number;
  h: number;
  efeitos: Efeito[];
  camadas?: { n: number; fx: number; nome: string; quad: Quad }[];
};
export type Passo = { comando: string; params?: Record<string, unknown> };

export const falaCom =
  (projeto: string, caminho: string) =>
  <T>(faz: string, args: Record<string, unknown> = {}) =>
    pede<T>('filme', { projeto, caminho, pedido: { faz, ...args } });

export const relogio = (q: number, fps: number, quadros = true) => {
  const s = Math.floor(q / fps + 1e-6),
    r = Math.round(q - s * fps);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${s >= 3600 ? `${Math.floor(s / 3600)}:` : ''}${p(Math.floor(s / 60) % 60)}:${p(s % 60)}${quadros ? `:${p(r)}` : ''}`;
};
export const param = (c: Inteiro | null | undefined, efeito: string, id: string) =>
  c?.efeitos.find((e) => e.id === efeito)?.params.find((p) => p.id === id);
export const VISUAL = (t: Clipe['tipo']) => t !== 'som';

/** Um pacote do motor: tipo, tres numeros e os dados. */
const le = (b: ArrayBuffer) => {
  const [tipo, a, x, y] = new Uint32Array(b, 0, 4);
  return { tipo, a, x, y, dados: b.slice(16) };
};
export type Quadro = { q: number; w: number; h: number; px: Uint8ClampedArray };
export const pedeQuadro = async (projeto: string, caminho: string, quadro: number, escala: number): Promise<Quadro> => {
  const p = le(await pede<ArrayBuffer>('filme_quadro', { projeto, caminho, quadro, escala }));
  return { q: p.a, w: p.x, h: p.y, px: new Uint8ClampedArray(p.dados) };
};
/** Toca o filme. Quem marca o tempo e a placa de som: a imagem espera por ela. */
export class Toca {
  private mesa: AudioContext | null = null;
  private ganho: GainNode | null = null;
  private vez = 0;
  private quadros: Quadro[] = [];
  private tocando = false;
  constructor(
    private projeto: string,
    private caminho: string,
    private pinta: (q: Quadro) => void,
    private anda: (q: number) => void,
    private parou: () => void,
  ) {}
  volume(v: number) {
    if (this.ganho) this.ganho.gain.value = v;
  }
  async toca(de: number, fps: number, escala: number, volume: number) {
    this.para();
    this.tocando = true;
    const mesa = (this.mesa = new AudioContext({ latencyHint: 'playback' }));
    const ganho = (this.ganho = mesa.createGain());
    ganho.gain.value = volume;
    ganho.connect(mesa.destination);
    void mesa.resume();
    // Sem placa de som o relogio dela nao anda: o do computador assume.
    let t0 = -1,
      parede = 0,
      fim = Infinity;
    const agora = () => {
      if (t0 < 0) return de;
      const som = mesa.currentTime - t0 - (mesa.outputLatency || 0),
        rel = (performance.now() - parede) / 1000;
      return de + Math.max(0, mesa.state === 'running' && mesa.currentTime > 0 && Math.abs(som - rel) < 1 ? som : rel - 0.12) * fps;
    };
    const canal = cano((b) => {
      if (this.mesa !== mesa) return;
      const p = le(b);
      if (p.tipo === 1) this.quadros.push({ q: p.a, w: p.x, h: p.y, px: new Uint8ClampedArray(p.dados) });
      else if (p.tipo === 3) fim = p.a;
      else {
        if (t0 < 0) {
          t0 = mesa.currentTime + 0.12;
          parede = performance.now();
        }
        const f = new Float32Array(p.dados),
          s = mesa.createBuffer(2, p.y, p.x);
        for (const l of [0, 1]) {
          const c = s.getChannelData(l);
          for (let i = 0; i < c.length; i++) c[i] = f[i * 2 + l];
        }
        const no = mesa.createBufferSource(),
          quando = t0 + p.a / p.x;
        no.buffer = s;
        no.connect(ganho);
        no.start(Math.max(mesa.currentTime, quando), Math.max(0, mesa.currentTime - quando));
      }
    });
    const roda = () => {
      if (this.mesa !== mesa) return;
      const q = agora();
      let mostra: Quadro | undefined;
      while (this.quadros.length && this.quadros[0].q <= q) mostra = this.quadros.shift();
      if (mostra) this.pinta(mostra);
      this.anda(Math.min(q, fim));
      if (q >= fim) {
        this.para();
        this.parou();
        return;
      }
      this.vez = requestAnimationFrame(roda);
    };
    this.vez = requestAnimationFrame(roda);
    await pede('filme_toca', { projeto: this.projeto, caminho: this.caminho, de: Math.round(de), escala, canal });
  }
  para() {
    if (!this.tocando) return;
    this.tocando = false;
    cancelAnimationFrame(this.vez);
    this.quadros = [];
    void this.mesa?.close();
    this.mesa = this.ganho = null;
    void pede('filme_para', { projeto: this.projeto, caminho: this.caminho }).catch(() => {});
  }
}
