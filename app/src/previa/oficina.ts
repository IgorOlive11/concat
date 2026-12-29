// Slides, documento, PDF e imagem na previa: o estado e o desenho foram gravados do motor de verdade. Mexer aqui nao muda nada.
import gravados from './oficina.json';

type Gravado = {
  estado: Record<string, unknown>;
  perguntas: Record<string, unknown>;
  /** Uma figura por pagina, e o tamanho da pagina na medida do motor. */
  folhas: { w: number; h: number }[];
  camadas?: number[];
};
const tudo = gravados as unknown as Record<string, Gravado>;
const figuras = import.meta.glob<string>('./*.webp', { eager: true, query: '?url', import: 'default' });
const nomeDe = (c: string) => c.split('/').at(-1)!.replace(/\W+/g, '-');
const abertas = new Map<string, Promise<ImageBitmap>>();
const figura = (n: string) => {
  if (!abertas.has(n))
    abertas.set(
      n,
      fetch(figuras[`./${n}.webp`])
        .then((r) => r.blob())
        .then(createImageBitmap),
    );
  return abertas.get(n)!;
};
export const caminhosGravados = Object.keys(tudo);

export const oficina = (caminho: string, pedido: { faz: string; qual?: string; passos?: unknown[] }) => {
  const g = tudo[caminho];
  if (!g) throw new Error('A prévia não tem esse arquivo');
  if (pedido.faz === 'pergunta') return g.perguntas[pedido.qual!] ?? null;
  return { ...g.estado, resposta: pedido.passos?.map(() => null) };
};
export const oficinaPinta = async (caminho: string, p: Record<string, number | string | undefined>) => {
  const g = tudo[caminho],
    n = nomeDe(caminho),
    k = Number(p.n ?? 0),
    f = g.folhas[k] ?? g.folhas[0],
    camada = p.lado !== undefined && p.camada !== undefined && p.camada !== null;
  const i = await figura(camada ? `${n}-c${p.camada}` : `${n}-${k}`);
  let [x, y, w, h] = [0, 0, f.w, f.h],
    escala = Number(p.escala ?? 1);
  if (p.largura) escala = Number(p.largura) / f.w;
  if (p.lado) escala = Number(p.lado) / Math.max(f.w, f.h);
  if (p.w) {
    [x, y] = [Number(p.x), Number(p.y)];
    [w, h] = [Math.min(Number(p.w), f.w - x), Math.min(Number(p.h), f.h - y)];
    escala = 1 / Number(p.por ?? 1);
  }
  const [lw, lh] = [Math.max(1, Math.round(w * escala)), Math.max(1, Math.round(h * escala))],
    t = new OffscreenCanvas(lw, lh).getContext('2d')!,
    e = i.width / f.w;
  t.imageSmoothingQuality = 'high';
  t.drawImage(i, x * e, y * e, w * e, h * e, 0, 0, lw, lh);
  const r = new Uint8Array(8 + lw * lh * 4);
  new Uint32Array(r.buffer, 0, 2).set([lw, lh]);
  r.set(t.getImageData(0, 0, lw, lh).data, 8);
  return r.buffer;
};
