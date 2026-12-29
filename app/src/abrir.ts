// Com que ferramenta cada tipo de arquivo abre. A pessoa escolhe, e o Concat lembra por tipo.
import { createContext, createSignal, type Accessor } from 'solid-js';
import { lembra, lembrado, type Aba } from './abas';
import type { ItemMenu, NomeIcone } from './partes';

export type Como =
  | 'codigo'
  | 'documento'
  | 'planilha'
  | 'slides'
  | 'imagem'
  | 'video'
  | 'pagina'
  | 'foto'
  | 'tocar'
  | 'som'
  | 'pdf'
  | 'fonte'
  | 'modelo'
  | 'outro';
export const FERRAMENTA: Record<Como, [string, NomeIcone]> = {
  codigo: ['Código', 'codigo'],
  documento: ['Documento', 'texto'],
  planilha: ['Planilha', 'tabela'],
  slides: ['Slides', 'quadro'],
  imagem: ['Editor de imagem', 'lapis'],
  video: ['Editor de vídeo', 'corta'],
  tocar: ['Vídeo', 'video'],
  pagina: ['Página', 'navegador'],
  foto: ['Imagem', 'imagem'],
  som: ['Som', 'som'],
  pdf: ['PDF', 'arquivo'],
  fonte: ['Fonte', 'texto'],
  modelo: ['Modelo 3D', 'forma'],
  outro: ['Outro programa', 'externo'],
};
const TABELA: [RegExp, Como[]][] = [
  [/\.slides\.json$/i, ['slides', 'codigo']],
  [/\.(pptx|potx|ppsx|ppt|pps)$/i, ['slides', 'outro']],
  [/\.video\.json$/i, ['video', 'codigo']],
  [/\.imagem\.json$/i, ['imagem', 'codigo']],
  [/\.(psd|psb|pcraft|xcf|kra|ora|tiff?|tga|heic|dng|cr2|nef|arw)$/i, ['imagem', 'outro']],
  [/\.html?$/i, ['pagina', 'codigo']],
  [/\.(md|markdown)$/i, ['documento', 'codigo']],
  [/\.(docx|docm|dotx|doc|odt|rtf)$/i, ['documento', 'outro']],
  [/\.(csv|tsv)$/i, ['planilha', 'codigo']],
  [/\.(xlsx|xlsm|xltx|xls|xlsb|ods)$/i, ['planilha']],
  [/\.svg$/i, ['foto', 'imagem', 'codigo']],
  [/\.(png|jpe?g|webp|bmp)$/i, ['foto', 'imagem']],
  [/\.avif$/i, ['foto', 'imagem']],
  [/\.(gif|ico)$/i, ['foto']],
  [/\.(mp4|webm|mov|m4v)$/i, ['tocar', 'video']],
  [/\.(mp3|wav|m4a|ogg|flac)$/i, ['som']],
  [/\.pdf$/i, ['pdf', 'outro']],
  [/\.(ttf|otf|woff2?)$/i, ['fonte']],
  [/\.(glb|gltf|obj|stl)$/i, ['modelo']],
  [/\.(zip|rar|7z|gz|exe|dll|psd|ai|db|sqlite3?|wasm|bin|heic|blend|fbx)$/i, ['outro']],
];
export const jeitos = (caminho: string): Como[] => TABELA.find(([r]) => r.test(caminho))?.[1] ?? ['codigo'];
export const tipo = (c: string) => c.match(/\.(slides|video|imagem)\.json$|\.\w+$/i)?.[0].toLowerCase() ?? '';
export const comoAbre = (a: Pick<Aba, 'caminho' | 'como' | 'lado'>): Como => {
  const v = jeitos(a.caminho!);
  const quer = (a.lado === 'texto' ? 'codigo' : a.como) ?? lembrado<Record<string, Como>>('concat.abre-com', {})[tipo(a.caminho!)];
  return v.includes(quer as Como) || quer === 'codigo' ? (quer as Como) : v[0];
};
/** Com o que um arquivo deste tipo abre quando ninguem pediu outra coisa. */
export const padraoDe = (caminho: string) => comoAbre({ caminho });
export const lembraComo = (caminho: string, como: Como) =>
  lembra('concat.abre-com', { ...lembrado<Record<string, Como>>('concat.abre-com', {}), [tipo(caminho)]: como });
/** O nome que a arvore mostra: os arquivos de projeto do Concat parecem o que sao. */
export const nomeVisivel = (n: string) => n.replace(/\.(slides|video|imagem)\.json$/i, '');

/** O lugar, na linha do nome do arquivo, onde o editor aberto poe os botoes dele. */
export type Linha = { onde: Accessor<HTMLElement | null>; mais: (itens: (() => ItemMenu[]) | null) => void };
export const Vaga = createContext<Linha>({ onde: () => null, mais: () => {} });

/** Quantas vezes a pessoa pediu para recarregar a pagina aberta. */
export const [recarga, recarrega] = createSignal(0);
/** O tipo de um arquivo pelo fim do nome. */
export const tipoMime = (c: string) =>
  ({
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    webp: 'image/webp',
    gif: 'image/gif',
    svg: 'image/svg+xml',
    avif: 'image/avif',
    bmp: 'image/bmp',
    mp4: 'video/mp4',
    m4v: 'video/mp4',
    mov: 'video/quicktime',
    webm: 'video/webm',
    mp3: 'audio/mpeg',
    wav: 'audio/wav',
    ogg: 'audio/ogg',
    m4a: 'audio/mp4',
    aac: 'audio/aac',
    flac: 'audio/flac',
    pdf: 'application/pdf',
  })[c.split('.').at(-1)!.toLowerCase()] ?? 'application/octet-stream';
