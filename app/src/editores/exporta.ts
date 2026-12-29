// Transforma o que esta na tela no arquivo que a pessoa vai mandar para alguem.
import archivo from '@fontsource-variable/archivo/files/archivo-latin-wght-normal.woff2?url';
import mono from '@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-wght-normal.woff2?url';
import { aqui, falha, muda } from '../loja';
import { exportaArquivo, pj } from '../ponte';
import { paraBase64 } from './midia';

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
    const vizinhos = de ? await pj(aqui(), 'listar', { dir: de.split('/').slice(0, -1).join('/') }).catch(() => []) : [];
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
