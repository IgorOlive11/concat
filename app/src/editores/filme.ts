// O documento de video, o que aparece em cada instante e a gravacao em MP4.
import {
  ALL_FORMATS,
  AudioBufferSource,
  BufferTarget,
  CanvasSink,
  CanvasSource,
  getFirstEncodableAudioCodec,
  getFirstEncodableVideoCodec,
  Input,
  Mp4OutputFormat,
  Output,
  QUALITY_HIGH,
  UrlSource,
} from 'mediabunny';
import { arrumaItem, carregaTudo, cores, endereco, novoId, pintaItem, type Item, type Quadros } from './cena';

export type Efeito = 'aparece' | 'sobe' | 'desliza' | 'cresce';
export type Clipe = {
  id: string;
  /** Segundos: quando entra, quanto dura e onde comeca dentro do arquivo. */
  de: number;
  dura: number;
  corta?: number;
  volume?: number;
  entra?: Efeito;
  sai?: Efeito;
  movimento?: 'aproxima' | 'afasta';
  item?: Item;
  som?: string;
};
export type Trilha = { id: string; clipes: Clipe[] };
export type Filme = { tipo: 'concat/video'; w: number; h: number; fps: number; fundo: string; trilhas: Trilha[] };
export const abreFilme = (t: string): Filme => {
  const x = t.trim() ? (JSON.parse(t) as Partial<Filme>) : {};
  const trilhas = (x.trilhas ?? []).map((r) => ({
    id: r.id ?? novoId(),
    clipes: (r.clipes ?? []).map((c) => ({
      ...c,
      id: c.id ?? novoId(),
      de: Math.max(0, +c.de || 0),
      dura: Math.max(0.1, +c.dura || 3),
      item: c.item && arrumaItem(c.item),
    })),
  }));
  return { tipo: 'concat/video', w: x.w ?? 1920, h: x.h ?? 1080, fps: x.fps ?? 30, fundo: x.fundo ?? cores().fundo, trilhas };
};
export const duracao = (f: Filme) => Math.max(0, ...f.trilhas.flatMap((t) => t.clipes.map((c) => c.de + c.dura)));
export const noAr = (c: Clipe, t: number) => t >= c.de && t < c.de + c.dura;
const suave = (x: number) => 1 - (1 - x) ** 3;
/** O item como ele aparece no segundo `t` do clipe, com entrada, saida e movimento. */
export const nesteInstante = (c: Clipe, t: number, w: number, h: number): Item => {
  const i = { ...c.item! };
  const tempo = Math.min(0.6, c.dura / 2);
  const faz = (e: Efeito | undefined, k: number, lado: 1 | -1) => {
    if (!e || k >= 1) return;
    const v = suave(Math.max(0, k));
    i.opacidade = (i.opacidade ?? 100) * v;
    if (e === 'sobe') i.y += (1 - v) * h * 0.06 * lado;
    if (e === 'desliza') i.x -= (1 - v) * w * 0.12 * lado;
    if (e === 'cresce') {
      const s = 0.8 + 0.2 * v;
      if (i.tipo === 'texto') i.tamanho = (i.tamanho ?? 32) * s;
      i.x += (i.w * (1 - s)) / 2;
      i.y += (i.h * (1 - s)) / 2;
      i.w *= s;
      i.h *= s;
    }
  };
  faz(c.entra, t / tempo, 1);
  faz(c.sai, (c.dura - t) / tempo, -1);
  if (c.movimento) {
    const k = Math.min(1, Math.max(0, t / c.dura));
    i.zoom = (i.zoom ?? 1) * (1 + 0.18 * (c.movimento === 'aproxima' ? k : 1 - k));
  }
  return i;
};
/** A primeira trilha da lista fica na frente, como se ve na linha do tempo. */
export const pintaFilme = (
  c: CanvasRenderingContext2D,
  f: Filme,
  t: number,
  projeto: string,
  escala: number,
  quadros: (c: Clipe) => ReturnType<Quadros>,
  fora?: string,
  /** Clipes que a pessoa esta editando com o video parado: aparecem prontos, sem a entrada nem a saida. */
  prontos: string[] = [],
) => {
  c.setTransform(escala, 0, 0, escala, 0, 0);
  c.fillStyle = f.fundo || 'black';
  c.fillRect(0, 0, f.w, f.h);
  for (const r of [...f.trilhas].reverse())
    for (const x of r.clipes)
      if (x.item && noAr(x, t) && x.item.id !== fora)
        pintaItem(c, prontos.includes(x.id) ? x.item : nesteInstante(x, t - x.de, f.w, f.h), projeto, () => quadros(x));
};
const fonteDe = (c: Clipe) => c.som ?? (c.item?.tipo === 'video' ? c.item.src : undefined);
const misturaSom = async (f: Filme, projeto: string) => {
  const clipes = f.trilhas.flatMap((t) => t.clipes).filter((c) => fonteDe(c) && (c.volume ?? 100) > 0);
  if (!clipes.length) return null;
  const mesa = new OfflineAudioContext(2, Math.max(1, Math.ceil(duracao(f) * 48000)), 48000);
  const lidos = new Map<string, Promise<AudioBuffer | null>>();
  const le = (s: string) => {
    let p = lidos.get(s);
    if (!p) {
      p = (async () => {
        try {
          return await mesa.decodeAudioData(await (await fetch(await endereco(projeto, s))).arrayBuffer());
        } catch {
          return null;
        }
      })();
      lidos.set(s, p);
    }
    return p;
  };
  let algum = false;
  for (const c of clipes) {
    const b = await le(fonteDe(c)!);
    if (!b) continue;
    algum = true;
    const [no, ganho, v] = [mesa.createBufferSource(), mesa.createGain(), (c.volume ?? 100) / 100];
    no.buffer = b;
    const fim = c.de + c.dura;
    // Entrada e saida de 20 ms para nao estalar no corte.
    ganho.gain.setValueAtTime(0, c.de);
    ganho.gain.linearRampToValueAtTime(v, c.de + 0.02);
    ganho.gain.setValueAtTime(v, Math.max(c.de + 0.02, fim - 0.02));
    ganho.gain.linearRampToValueAtTime(0, fim);
    no.connect(ganho).connect(mesa.destination);
    no.start(c.de, c.corta ?? 0, c.dura);
  }
  return algum ? mesa.startRendering() : null;
};
/** Grava quadro a quadro, sem perder nenhum, usando a placa de video quando ela existe. */
export const gravaFilme = async (f: Filme, projeto: string, anda: (parte: number) => void, parou: () => boolean): Promise<Uint8Array> => {
  const fim = duracao(f);
  if (!fim) throw new Error('O vídeo está vazio');
  await carregaTudo(
    projeto,
    f.trilhas.flatMap((t) => t.clipes.flatMap((c) => c.item ?? [])),
  );
  const [w, h] = [f.w & ~1, f.h & ~1];
  const codec = await getFirstEncodableVideoCodec(['avc', 'hevc', 'vp9', 'av1'], { width: w, height: h });
  if (!codec) throw new Error('Este computador não consegue gravar vídeo');
  const tela = new OffscreenCanvas(w, h);
  const c = tela.getContext('2d')! as unknown as CanvasRenderingContext2D;
  const saida = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() });
  const video = new CanvasSource(tela, { codec, bitrate: QUALITY_HIGH });
  saida.addVideoTrack(video, { frameRate: f.fps });
  const som = await misturaSom(f, projeto);
  const codecSom = som && (await getFirstEncodableAudioCodec(['aac', 'opus'], { numberOfChannels: 2, sampleRate: 48000 }));
  const audio = codecSom ? new AudioBufferSource({ codec: codecSom, bitrate: QUALITY_HIGH }) : null;
  if (audio) saida.addAudioTrack(audio);
  await saida.start();
  const total = Math.max(1, Math.round(fim * f.fps));
  const leitores = new Map<
    string,
    {
      vem: AsyncGenerator<{ canvas: HTMLCanvasElement | OffscreenCanvas } | null>;
      ultimo: { fonte: CanvasImageSource; w: number; h: number } | null;
      entrada: Input;
    }
  >();
  const leitor = async (x: Clipe) => {
    const entrada = new Input({ source: new UrlSource(await endereco(projeto, x.item!.src!)), formats: ALL_FORMATS });
    const trilha = await entrada.getPrimaryVideoTrack();
    if (!trilha) throw new Error(`Não consigo ler ${x.item!.src}`);
    const tempos = function* () {
      for (let n = 0; n < total; n++) if (noAr(x, n / f.fps)) yield (x.corta ?? 0) + n / f.fps - x.de;
    };
    return { vem: new CanvasSink(trilha, { poolSize: 2 }).canvasesAtTimestamps(tempos()), ultimo: null, entrada };
  };
  try {
    if (audio && som) await audio.add(som);
    for (let n = 0; n < total; n++) {
      if (parou()) throw new Error('parou');
      const t = n / f.fps;
      for (const x of f.trilhas.flatMap((r) => r.clipes)) {
        if (x.item?.tipo !== 'video' || !x.item.src) continue;
        if (!noAr(x, t)) {
          const l = leitores.get(x.id);
          if (l) {
            await l.vem.return(undefined);
            l.entrada.dispose();
            leitores.delete(x.id);
          }
          continue;
        }
        const l = leitores.get(x.id) ?? (await leitor(x));
        leitores.set(x.id, l);
        const q = (await l.vem.next()).value;
        if (q) l.ultimo = { fonte: q.canvas, w: q.canvas.width, h: q.canvas.height };
      }
      pintaFilme(c, { ...f, w, h }, t, projeto, 1, (x) => leitores.get(x.id)?.ultimo);
      await video.add(t, 1 / f.fps);
      if (n % 10 === 0) {
        anda(n / total);
        await new Promise((ok) => setTimeout(ok));
      }
    }
    await saida.finalize();
  } catch (e) {
    await saida.cancel().catch(() => {});
    throw e;
  } finally {
    for (const l of leitores.values()) l.entrada.dispose();
  }
  return new Uint8Array(saida.target.buffer!);
};
