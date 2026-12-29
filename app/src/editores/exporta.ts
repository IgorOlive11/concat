// Transforma o que esta na tela no arquivo que a pessoa vai mandar para alguem.
import archivo from '@fontsource-variable/archivo/files/archivo-latin-wght-normal.woff2?url';
import mono from '@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-wght-normal.woff2?url';
import { FOLHA } from '../../../tema/nucleo.js';
import { falha, loja, muda } from '../loja';
import { exportaArquivo, fazPdf, pj } from '../ponte';
import { alturaLinha, comoBytes, cores, estiloFonte, paraBase64, pintaItem, telaDe, carregaTudo, type Cena, type Item } from './cena';
import type { Figura } from './pptx';

export const escapaHtml = (t: string) =>
  t.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
export const semFim = (c: string) =>
  c
    .split('/')
    .at(-1)!
    .replace(/\.(slides|imagem|video)\.json$|\.\w+$/i, '');
const baixaUrl = async (u: string) => `data:font/woff2;base64,${paraBase64(new Uint8Array(await (await fetch(u)).arrayBuffer()))}`;
let guardadas: Promise<string> | undefined;
export const fontesCss = () =>
  (guardadas ??= Promise.all([baixaUrl(archivo), baixaUrl(mono)]).then(
    ([a, m]) =>
      `@font-face{font-family:'Archivo Variable';src:url(${a});font-weight:100 900}@font-face{font-family:'JetBrains Mono Variable';src:url(${m});font-weight:100 800}`,
  ));

/** Nome que ainda nao existe ao lado do original: exportar nunca oferece escrever por cima dele. */
export const nomeLivre = (nome: string, tem: string[]) => {
  const usados = new Set(tem.map((x) => x.toLowerCase()));
  const i = nome.lastIndexOf('.');
  let n = nome;
  for (let k = 1; usados.has(n.toLowerCase()); k++) n = `${nome.slice(0, i)}-final${k > 1 ? `-${k}` : ''}${nome.slice(i)}`;
  return n;
};
/** Escolhe onde salvar e grava. Erro aparece na faixa de aviso; desistir nao e erro. */
export const exporta = async (pedido: string, faz: () => Promise<Uint8Array>, de = '') => {
  muda('aviso', `Gerando ${pedido}`);
  try {
    const vizinhos = de ? await pj(loja.projeto, 'listar', { dir: de.split('/').slice(0, -1).join('/') }).catch(() => []) : [];
    const nome = nomeLivre(
      pedido,
      vizinhos.map((v) => v.nome),
    );
    const onde = await exportaArquivo(nome, await faz());
    muda('aviso', onde ? `Salvo em ${onde}` : '');
    if (onde) setTimeout(() => muda('aviso', (v) => (v === `Salvo em ${onde}` ? '' : v)), 6000);
  } catch (e) {
    muda('aviso', '');
    falha(e);
  }
};

/** Uma imagem ja recortada, com filtro, no tamanho em que aparece. */
const figuraDe = async (i: Item, projeto: string): Promise<Figura> => {
  const t = document.createElement('canvas');
  const k = 2;
  t.width = Math.round(i.w * k);
  t.height = Math.round(i.h * k);
  const c = t.getContext('2d')!;
  c.scale(k, k);
  pintaItem(c, { ...i, x: 0, y: 0, giro: 0, opacidade: 100, sombra: false, raio: 0 }, projeto);
  const foto = /\.jpe?g$/i.test(i.src ?? '') && i.encaixe !== 'cabe';
  return { dados: await comoBytes(t, foto ? 'image/jpeg' : 'image/png'), tipo: foto ? 'jpeg' : 'png' };
};
export const figurasDe = async (cena: Cena, projeto: string) => {
  await carregaTudo(projeto, cena.itens);
  return new Map(
    await Promise.all(
      cena.itens.filter((i) => i.tipo === 'imagem' && i.src && !i.oculto).map(async (i) => [i.id, await figuraDe(i, projeto)] as const),
    ),
  );
};

const caixaHtml = (i: Item, f?: Figura) => {
  const base = `position:absolute;left:${i.x}px;top:${i.y}px;width:${i.w}px;height:${i.h}px;opacity:${(i.opacidade ?? 100) / 100};${i.giro ? `transform:rotate(${i.giro}deg);` : ''}border-radius:${i.tipo === 'forma' && i.forma === 'elipse' ? '50%' : `${i.raio ?? 0}px`};${i.sombra ? `box-shadow:0 10px 26px ${FOLHA.sombra};` : ''}`;
  if (i.tipo === 'imagem') return f ? `<img style="${base}" src="data:image/${f.tipo};base64,${paraBase64(f.dados)}">` : '';
  if (i.tipo === 'forma' && i.forma === 'linha')
    return `<div style="${base}"><div style="position:absolute;left:0;right:0;top:50%;height:${i.bordaL ?? 4}px;margin-top:-${(i.bordaL ?? 4) / 2}px;border-radius:9px;background:${i.borda ?? i.fundo ?? cores().texto}"></div></div>`;
  if (i.tipo === 'forma')
    return `<div style="${base}box-sizing:border-box;${i.fundo ? `background:${i.fundo};` : ''}${i.bordaL ? `border:${i.bordaL}px solid ${i.borda ?? cores().texto}` : ''}"></div>`;
  const linhas = (i.texto ?? '').split('\n').map((l) => {
    const lista = l.match(/^\s*[-•]\s+/);
    return lista
      ? `<div style="padding-left:.9em;text-indent:-.9em">•&nbsp;&nbsp;${escapaHtml(l.slice(lista[0].length))}</div>`
      : `<div>${escapaHtml(l) || '&nbsp;'}</div>`;
  });
  return `<div style="${base}${i.fundo ? `background:${i.fundo};` : ''}display:flex;flex-direction:column;justify-content:${{ topo: 'flex-start', meio: 'center', base: 'flex-end' }[i.vertical ?? 'topo']};text-align:${i.alinha ?? 'left'};font:${estiloFonte(i).replaceAll('"', "'")};line-height:${alturaLinha(i)}px;color:${i.cor ?? cores().texto};overflow-wrap:anywhere">${linhas.join('')}</div>`;
};
/** Um PDF com uma pagina por cena. O texto continua selecionavel. */
export const pdfDeCenas = async (cenas: Cena[], projeto: string) => {
  const pags = await Promise.all(
    cenas.map(async (c) => {
      const f = await figurasDe(c, projeto);
      return `<section style="position:relative;width:${c.w}px;height:${c.h}px;overflow:hidden;background:${c.fundo || 'white'};break-after:page">${c.itens
        .filter((i) => !i.oculto)
        .map((i) => caixaHtml(i, f.get(i.id)))
        .join('')}</section>`;
    }),
  );
  const { w, h } = cenas[0];
  return fazPdf(
    `<!doctype html><meta charset="utf-8"><style>${await fontesCss()}@page{size:${w}px ${h}px;margin:0}*{-webkit-print-color-adjust:exact}body{margin:0}section:last-child{break-after:auto!important}</style>${pags.join('')}`,
  );
};
export const fotoDe = async (cena: Cena, projeto: string, tipo: 'png' | 'jpeg' | 'webp', escala = 1) =>
  comoBytes(await telaDe(tipo === 'jpeg' && !cena.fundo ? { ...cena, fundo: 'white' } : cena, projeto, escala), `image/${tipo}`);
