// O nome em portugues do que o motor de slides sabe fazer, e o que ele conta do arquivo aberto.
import type { Base } from '../oficina';

export type P = [number, number];
export type Pinta = { t: 'nada' | 'cor' | 'degrade' | 'imagem' | 'trama' | 'fundo'; cor?: string; cores?: string[]; alfa?: number };
export type Slide = {
  id: number;
  v: string;
  n: number;
  titulo: string;
  escondido: boolean;
  troca: { tipo: string; jeito: string; dura: number; clique: boolean; depois: number | null } | null;
  anima: number;
  comentarios: number;
};
export type Objeto = {
  id: number;
  nome: string;
  tipo:
    | 'texto'
    | 'espaco'
    | 'forma'
    | 'imagem'
    | 'diagrama'
    | 'grupo'
    | 'linha'
    | 'tabela'
    | 'grafico'
    | 'midia'
    | 'traco'
    | 'modelo'
    | 'outro';
  texto: string;
  some: boolean;
  preso: boolean;
  caixa: { x: number; y: number; w: number; h: number; giro: number };
};
export type Alca = { id: number; linha?: [P, P]; cantos?: P[]; gira?: P; ajuste?: P[]; preso?: boolean };
export type Cara = {
  fundo: Pinta;
  linha: { pinta: Pinta; largura: number | null; traco: { name?: string } | null };
  forma: { kind?: string; name?: string; adj?: number[] };
  corpo: { anchor?: string; autofit?: string; [k: string]: unknown };
  sombra: boolean;
  brilho: boolean;
  reflexo: boolean;
  borrado: number | null;
  descreve: string;
  preso: boolean;
  dono: Record<string, unknown> | null;
  anima: number;
};
export type Estado = Base & {
  w: number;
  h: number;
  slides: Slide[];
  secoes: { nome: string; slides: number[] }[];
  agora: number;
  paginas: number[];
  mestre: boolean;
  sel: number[];
  formas: Objeto[];
  alcas: Alca[];
  texto: { id: number; cursor: [P, P] | null; areas: P[][]; trecho: boolean; celula: [number, number] | null } | null;
  celulas: P[][];
  pontos: { p: P; sel: boolean }[];
  puxa: [P, P][];
  ferramenta: string;
  arrasta: boolean;
  laco: [number, number, number, number] | null;
  previa: P[] | null;
  guias: { v: boolean; em: number; de: number; ate: number }[];
  encaixes: P[];
  traco: P[];
  formato: {
    font: string;
    size: number | null;
    bold: boolean;
    italic: boolean;
    underline: boolean;
    strike: boolean;
    align: string | null;
    bullets: boolean;
    numbering: boolean;
  };
  corTexto: string | null;
  cara: Cara | null;
  tema: { nome: string; cor: string }[];
  layout: string | null;
  layouts: string[];
  anotacoes: string;
  fundo: Pinta | null;
  faltam: string[];
};
export type Anima = {
  shape: number;
  class: string;
  effect: string;
  option: string;
  start: string;
  durationMs: number;
  delayMs: number;
  textBuild: string;
};

export const FORMAS: [string, [string, string][]][] = [
  [
    'Básicas',
    [
      ['rect', 'Retângulo'],
      ['roundRect', 'Cantos redondos'],
      ['ellipse', 'Elipse'],
      ['triangle', 'Triângulo'],
      ['rtTriangle', 'Triângulo reto'],
      ['parallelogram', 'Paralelogramo'],
      ['trapezoid', 'Trapézio'],
      ['diamond', 'Losango'],
      ['pentagon', 'Pentágono'],
      ['hexagon', 'Hexágono'],
      ['octagon', 'Octógono'],
      ['plus', 'Cruz'],
      ['donut', 'Rosca'],
      ['pie', 'Pizza'],
      ['blockArc', 'Arco'],
      ['frame', 'Moldura'],
      ['can', 'Cilindro'],
      ['cube', 'Cubo'],
      ['foldedCorner', 'Folha dobrada'],
      ['heart', 'Coração'],
      ['lightningBolt', 'Raio'],
      ['sun', 'Sol'],
      ['moon', 'Lua'],
      ['cloud', 'Nuvem'],
    ],
  ],
  [
    'Setas',
    [
      ['rightArrow', 'Seta para a direita'],
      ['leftArrow', 'Seta para a esquerda'],
      ['upArrow', 'Seta para cima'],
      ['downArrow', 'Seta para baixo'],
      ['leftRightArrow', 'Seta dupla'],
      ['bentArrow', 'Seta dobrada'],
      ['uturnArrow', 'Retorno'],
      ['curvedRightArrow', 'Seta curva'],
      ['chevron', 'Divisa'],
      ['homePlate', 'Etiqueta'],
      ['circularArrow', 'Seta circular'],
      ['notchedRightArrow', 'Seta com entalhe'],
    ],
  ],
  [
    'Estrelas e balões',
    [
      ['star4', 'Estrela de 4'],
      ['star5', 'Estrela'],
      ['star6', 'Estrela de 6'],
      ['star12', 'Selo'],
      ['irregularSeal1', 'Explosão'],
      ['ribbon2', 'Faixa'],
      ['wedgeRectCallout', 'Balão reto'],
      ['wedgeRoundRectCallout', 'Balão redondo'],
      ['wedgeEllipseCallout', 'Balão oval'],
      ['cloudCallout', 'Pensamento'],
      ['bracePair', 'Chaves'],
      ['bracketPair', 'Colchetes'],
    ],
  ],
  [
    'Fluxo',
    [
      ['flowChartProcess', 'Processo'],
      ['flowChartDecision', 'Decisão'],
      ['flowChartTerminator', 'Início e fim'],
      ['flowChartDocument', 'Documento'],
      ['flowChartInputOutput', 'Entrada e saída'],
      ['flowChartMagneticDisk', 'Banco de dados'],
      ['flowChartManualInput', 'Entrada manual'],
      ['flowChartPreparation', 'Preparo'],
    ],
  ],
];
/** Estas se desenham arrastando de um ponto a outro, e nao numa caixa. */
export const LINHAS: [string, string, string][] = [
  ['line', 'Linha', 'M3 19 21 5'],
  ['straightConnector1', 'Seta', 'M3 19 20 6M20 6h-7M20 6v7'],
  ['bentConnector3', 'Conector', 'M3 6h9v12h9'],
  ['curve', 'Curva', 'M3 18C8 2 14 22 21 6'],
  ['freeform', 'Polígono', 'M4 18 8 6l8 3 4 9z'],
  ['scribble', 'À mão', 'M3 15c3-8 5-8 5-2s3 7 5-1 4-7 8-3'],
];
export const TEMA: Record<string, string> = {
  DeckCraft: 'Claro',
  Harbor: 'Porto',
  Ember: 'Brasa',
  Meadow: 'Campo',
  Nocturne: 'Noite',
  Paper: 'Papel',
  'Coral Reef': 'Coral',
  Slate: 'Ardósia',
};
export const LAYOUT: Record<string, string> = {
  'Title Slide': 'Capa',
  'Title and Content': 'Título e conteúdo',
  'Section Header': 'Abertura de seção',
  'Two Content': 'Dois conteúdos',
  Comparison: 'Comparação',
  'Title Only': 'Só título',
  Blank: 'Vazio',
  'Content with Caption': 'Conteúdo com legenda',
  'Picture with Caption': 'Imagem com legenda',
  'Title and Vertical Text': 'Título e texto vertical',
  'Vertical Title and Text': 'Título vertical e texto',
};
export const GRAFICOS: [string, string][] = [
  ['column', 'Colunas'],
  ['stackedColumn', 'Colunas empilhadas'],
  ['bar', 'Barras'],
  ['line', 'Linhas'],
  ['area', 'Área'],
  ['pie', 'Pizza'],
  ['doughnut', 'Rosca'],
  ['scatter', 'Dispersão'],
];
export const DIAGRAMAS: [string, string][] = [
  ['list', 'Lista'],
  ['process', 'Processo'],
  ['chevron', 'Etapas'],
  ['cycle', 'Ciclo'],
  ['hierarchy', 'Hierarquia'],
  ['pyramid', 'Pirâmide'],
  ['matrix', 'Matriz'],
  ['timeline', 'Linha do tempo'],
  ['venn', 'Conjuntos'],
];
export const TROCAS: [string, string][] = [
  ['none', 'Nenhuma'],
  ['morph', 'Transformar'],
  ['fade', 'Esmaecer'],
  ['push', 'Empurrar'],
  ['wipe', 'Varrer'],
  ['split', 'Dividir'],
  ['reveal', 'Revelar'],
  ['cut', 'Corte'],
  ['cover', 'Cobrir'],
  ['uncover', 'Descobrir'],
  ['shape', 'Forma'],
  ['flash', 'Clarão'],
  ['randomBar', 'Barras'],
  ['dissolve', 'Dissolver'],
  ['checker', 'Xadrez'],
  ['blinds', 'Persiana'],
  ['clock', 'Relógio'],
  ['zoom', 'Zoom'],
  ['pan', 'Deslizar'],
  ['cube', 'Cubo'],
  ['doors', 'Portas'],
  ['flip', 'Virar'],
  ['gallery', 'Galeria'],
  ['pageCurlDouble', 'Folhear'],
  ['curtains', 'Cortina'],
  ['ripple', 'Onda'],
  ['vortex', 'Vórtice'],
  ['glitter', 'Brilho'],
  ['honeycomb', 'Colmeia'],
  ['shred', 'Picotar'],
  ['conveyor', 'Esteira'],
  ['rotate', 'Girar'],
  ['orbit', 'Órbita'],
  ['flythrough', 'Atravessar'],
];
export const JEITOS: Record<string, string> = {
  l: 'Da direita',
  r: 'Da esquerda',
  u: 'De baixo',
  d: 'De cima',
  smoothly: 'Suave',
  throughBlack: 'Passando pelo preto',
  objects: 'Objetos',
  words: 'Palavras',
  characters: 'Letras',
  vert: 'Vertical',
  horz: 'Horizontal',
  vertOut: 'Vertical, para fora',
  vertIn: 'Vertical, para dentro',
  horzOut: 'Horizontal, para fora',
  horzIn: 'Horizontal, para dentro',
  in: 'Para dentro',
  out: 'Para fora',
  circle: 'Círculo',
  diamond: 'Losango',
  plus: 'Cruz',
};
export const JEITO_ANIMA: Record<string, string> = {
  ...JEITOS,
  b: 'De baixo',
  t: 'De cima',
  l: 'Da esquerda',
  r: 'Da direita',
  u: 'Subindo',
  d: 'Descendo',
  clockwise: 'Sentido horário',
  counterClockwise: 'Sentido anti-horário',
  both: 'Nos dois sentidos',
  down: 'Para baixo',
  up: 'Para cima',
  right: 'Para a direita',
  left: 'Para a esquerda',
  across: 'De lado',
  circleIn: 'Círculo fechando',
  circleOut: 'Círculo abrindo',
};
export const ANIMAS: [string, [string, string, string[]?][]][] = [
  [
    'Entrada',
    [
      ['appear', 'Aparecer'],
      ['fade', 'Esmaecer'],
      ['fly', 'Voar', ['b', 'l', 't', 'r']],
      ['float', 'Flutuar', ['u', 'd']],
      ['wipe', 'Varrer', ['b', 'l', 't', 'r']],
      ['split', 'Dividir', ['vertOut', 'vertIn', 'horzOut', 'horzIn']],
      ['shape', 'Forma', ['circleOut', 'circleIn']],
      ['zoom', 'Zoom', ['in', 'out']],
      ['grow', 'Crescer e girar'],
      ['bounce', 'Quicar'],
      ['swivel', 'Pivô', ['vert', 'horz']],
      ['wheel', 'Roda'],
      ['peek', 'Espiar', ['b', 'l', 't', 'r']],
      ['rise', 'Subir'],
      ['expand', 'Expandir'],
    ],
  ],
  [
    'Destaque',
    [
      ['pulse', 'Pulsar'],
      ['teeter', 'Balançar'],
      ['spin', 'Girar', ['clockwise', 'counterClockwise']],
      ['growShrink', 'Crescer', ['both', 'horz', 'vert']],
      ['transparency', 'Transparência'],
      ['darken', 'Escurecer'],
      ['lighten', 'Clarear'],
      ['wave', 'Onda'],
    ],
  ],
  [
    'Saída',
    [
      ['disappear', 'Sumir'],
      ['fadeOut', 'Esmaecer'],
      ['flyOut', 'Voar', ['b', 'l', 't', 'r']],
      ['floatOut', 'Flutuar', ['u', 'd']],
      ['wipeOut', 'Varrer', ['b', 'l', 't', 'r']],
      ['zoomOut', 'Zoom', ['in', 'out']],
      ['shrinkTurn', 'Encolher e girar'],
      ['bounceOut', 'Quicar'],
      ['sinkDown', 'Descer'],
    ],
  ],
  [
    'Caminho',
    [
      ['lines', 'Reta', ['right', 'left', 'up', 'down']],
      ['arcs', 'Arco', ['right', 'left', 'up', 'down']],
      ['turns', 'Curva', ['right', 'left', 'up', 'down']],
      ['loops', 'Laço'],
      ['zigzag', 'Zigue-zague'],
      ['spiralRight', 'Espiral'],
    ],
  ],
];
export const nomeAnima = (e: string) => ANIMAS.flatMap((g) => g[1]).find((a) => a[0] === e)?.[1] ?? e;
export const TIPO: Record<Objeto['tipo'], string> = {
  texto: 'Texto',
  espaco: 'Texto',
  forma: 'Forma',
  imagem: 'Imagem',
  diagrama: 'Diagrama',
  grupo: 'Grupo',
  linha: 'Linha',
  tabela: 'Tabela',
  grafico: 'Gráfico',
  midia: 'Mídia',
  traco: 'Desenho',
  modelo: 'Modelo 3D',
  outro: 'Objeto',
};
export const nomeObjeto = (o?: Objeto) => (o ? o.texto || TIPO[o.tipo] : '');
