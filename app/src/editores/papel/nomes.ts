// O que o motor de documento conta do arquivo aberto, e os nomes em portugues.
import type { Base } from '../oficina';

export type Estado = Base & {
  paginas: [number, number][];
  agora: number;
  cursor: { pagina: number; x: number; y: number; h: number } | null;
  trecho: boolean;
  areas: [number, number, number, number, number][];
  objeto: {
    tipo: 'imagem' | 'caixa' | 'forma';
    pagina: number;
    x: number;
    y: number;
    w: number;
    h: number;
    solto: boolean;
    atras: boolean;
  } | null;
  tabela: boolean;
  cabecalho: boolean;
  formato: {
    font: string | null;
    size: number | null;
    bold: boolean;
    italic: boolean;
    underline: boolean;
    strike: boolean;
    color: string | null;
    highlight: string | null;
    style: string;
    styleName: string;
  };
  paragrafo: {
    alinha: string;
    esquerda: number;
    direita: number;
    primeira: number;
    antes: number;
    depois: number;
    linha: Record<string, number> | string;
    lista: boolean;
  } | null;
  estilos: { id: string; nome: string }[];
  secao: { w: number; h: number; deitada: boolean; margens: [number, number, number, number]; colunas: { count?: number } } | null;
  titulos: { nivel: number; texto: string; pos: unknown; pagina: number | null }[];
  palavras: number;
  alteracoes: boolean;
};
const ESTILO: Record<string, string> = {
  Normal: 'Normal',
  'No Spacing': 'Sem espaço',
  Title: 'Título do documento',
  Subtitle: 'Subtítulo',
  Quote: 'Citação',
  'Intense Quote': 'Citação forte',
  'List Paragraph': 'Item de lista',
  'List Bullet': 'Lista com marcador',
  'List Number': 'Lista numerada',
  'List Continue': 'Lista, continuação',
  List: 'Lista',
  'Body Text': 'Corpo do texto',
  'Plain Text': 'Texto simples',
  Header: 'Cabeçalho',
  Footer: 'Rodapé',
  'Table Grid': 'Tabela com linhas',
  'TOC Heading': 'Título do sumário',
  Caption: 'Legenda',
  Strong: 'Forte',
  Emphasis: 'Ênfase',
  'Subtle Emphasis': 'Ênfase leve',
  'Intense Emphasis': 'Ênfase forte',
  'Subtle Reference': 'Referência leve',
  'Intense Reference': 'Referência forte',
  'Book Title': 'Título de livro',
};
export const nomeEstilo = (n: string) =>
  ESTILO[n] ??
  ESTILO[n.replace(/ \d$/, '')]?.concat(` ${n.at(-1)}`) ??
  n.replace(/^heading (\d)$/i, 'Título $1').replace(/^toc (\d)$/i, 'Sumário $1');
export const FOLHAS: [string, string, number, number][] = [
  ['A4', 'A4', 595.3, 841.9],
  ['Letter', 'Carta', 612, 792],
  ['Legal', 'Ofício', 612, 1008],
  ['A5', 'A5', 419.5, 595.3],
  ['A3', 'A3', 841.9, 1190.6],
];
export const MARGENS: [string, string][] = [
  ['normal', 'Normais'],
  ['narrow', 'Estreitas'],
  ['moderate', 'Médias'],
  ['wide', 'Largas'],
];
export const REALCES: [string, string, string][] = [
  ['yellow', 'Amarelo', 'yellow'],
  ['brightGreen', 'Verde', 'lime'],
  ['turquoise', 'Turquesa', 'aqua'],
  ['pink', 'Rosa', 'fuchsia'],
  ['blue', 'Azul', 'blue'],
  ['red', 'Vermelho', 'red'],
];
