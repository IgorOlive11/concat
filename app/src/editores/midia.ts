// Foto, som e video do projeto, e as cores do tema para quem desenha.
import { paleta } from '../../../tema/nucleo.js';
import { tema } from '../loja';
import { pj, urlDo } from '../ponte';

export const cores = () => {
  const p = paleta(tema()) as unknown as Record<string, string>;
  return { fundo: p.bg, texto: p.tx, fraco: p.mu, painel: p.cd, destaque: p.ac, realce: tema().cor, segundo: tema().c2 };
};
/** A cor que vai para dentro do arquivo da pessoa, no formato que os motores leem. As da tela sempre vem do tema. */
export const tinta = (nome: string) => {
  const g = document.createElement('canvas').getContext('2d')!;
  g.fillStyle = nome;
  return String(g.fillStyle);
};
export const endereco = (projeto: string, src: string) => (/^(data|blob):/.test(src) ? src : urlDo(projeto, src));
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
