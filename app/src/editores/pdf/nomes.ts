// O que o motor de PDF conta do arquivo aberto. Paginas e indices comecam em 1, como no motor.
import type { Base } from '../oficina';
import type { NomeIcone } from '../../partes';

export type Caixa = [number, number, number, number];
export type Pagina = { page: number; label: string | null; width: number; height: number; rotation: number };
export type Comentario = {
  id: string | null;
  page: number;
  index: number;
  type: string;
  author: string;
  contents: string;
  modified: string | null;
  rect: Caixa;
  color: string | null;
  replies?: { author: string; contents: string }[];
};
export type Campo = {
  name: string;
  type: 'text' | 'checkbox' | 'radio' | 'combo' | 'list' | 'button' | 'signature';
  value: string | boolean | string[] | null;
  options?: (string | { export: string; label: string })[];
  widgets?: { page: number | null; rect: Caixa | null; option?: string; export?: string; widget?: number }[];
  page: number | null;
  rect: Caixa | null;
  read_only: boolean;
  required: boolean;
  tooltip?: string;
  multiline?: boolean;
};
export type Posto = { page: number; index: number; rect: Caixa; type: 'text' | 'image'; text?: string; size?: number };
export type Titulo = { title: string; page: number | null; children?: Titulo[] };
export type Estado = Base & {
  paginas: Pagina[];
  titulo: string | null;
  senha: boolean;
  indice: Titulo[] | null;
  campos: Campo[];
  comentarios: Comentario[];
  postos: Posto[];
  tarjas: number;
  edita: boolean;
  assinado: boolean;
};
export type Paragrafo = {
  paragraph: number;
  text: string;
  editor_text: string;
  rect: Caixa;
  font: string;
  size: number;
  clipping?: boolean;
};
export type Linha = { line: number; text: string; rect: Caixa; size: number };
export type Modo = 'ler' | 'editar' | 'texto' | 'marca' | 'nota' | 'caneta' | 'retangulo' | 'seta' | 'assinar' | 'tarja';
export const MODOS: [Modo, string, NomeIcone][] = [
  ['ler', 'Ler', 'mao'],
  ['editar', 'Editar texto', 'texto'],
  ['texto', 'Texto novo', 'mais'],
  ['marca', 'Marca-texto', 'marcador'],
  ['nota', 'Nota', 'conversa'],
  ['caneta', 'Caneta', 'lapis'],
  ['retangulo', 'Retângulo', 'forma'],
  ['seta', 'Seta', 'seta'],
  ['assinar', 'Assinar', 'assina'],
  ['tarja', 'Tarja', 'tarja'],
];
export const TIPO: Record<string, string> = {
  Text: 'Nota',
  Highlight: 'Marca-texto',
  Underline: 'Sublinhado',
  StrikeOut: 'Riscado',
  Squiggly: 'Ondulado',
  Square: 'Retângulo',
  Circle: 'Oval',
  Line: 'Seta',
  Ink: 'Desenho',
  FreeText: 'Texto',
  Stamp: 'Carimbo',
  Redact: 'Tarja',
  Caret: 'Inserção',
  Polygon: 'Polígono',
  PolyLine: 'Linhas',
  FileAttachment: 'Anexo',
};
