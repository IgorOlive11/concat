// O que o motor de imagem conta do arquivo aberto, e os nomes que a pessoa ve.
import type { NomeIcone } from '../../partes';
import type { Base, Passo } from '../oficina';

export type P = [number, number];
/** x, y, largura e altura. */
export type Caixa = [number, number, number, number];
export type Camada = {
  id: number;
  name: string;
  kind: string;
  visible: boolean;
  opacity: number;
  fill: number;
  blend: string;
  clipped: boolean;
  hasMask: boolean;
  bounds: Caixa | null;
  children?: Camada[];
  expanded?: boolean;
  adjustment?: { kind: string; params: Record<string, unknown> };
  smartFilters?: { command: string; params: Record<string, unknown>; visible: boolean }[];
  effects?: { enabled: boolean; items: { kind: string; enabled: boolean }[] };
};
export type Efeito = { tipo: string; valores: Record<string, number | string | boolean> };
/** A letra do trecho escolhido, ou da camada toda. */
export type Letra = {
  fonte: string;
  tamanho: number;
  peso: number;
  italico: boolean;
  sublinhado: boolean;
  maiusculas: boolean;
  cor: string;
  espaco: number;
  entrelinha: number | null;
  alinha: string;
};
export type Forma = { tipo: string | null; cor: string | null; borda: { width: number; color: string } | null; raio: number | null };
export type Estado = Base & {
  w: number;
  h: number;
  dpi: number;
  camadas: Camada[];
  ativa: number | null;
  escolhidas: number[];
  ajuste: string | null;
  efeitos: Efeito[];
  letra: Letra | null;
  forma: Forma | null;
  selecao: { caixa: Caixa; risco: string } | null;
  cores: { frente: string; fundo: string };
  historico: { nome: string; agora: boolean }[];
  escreve: { camada: number; de: number; ate: number; cursor: [P, P] | null; areas: P[][] } | null;
};

export type Ferramenta =
  | 'mover'
  | 'area'
  | 'laco'
  | 'varinha'
  | 'cortar'
  | 'pincel'
  | 'borracha'
  | 'balde'
  | 'carimbo'
  | 'remover'
  | 'texto'
  | 'forma'
  | 'conta'
  | 'mao';
export const FERRAMENTAS: [Ferramenta, string, NomeIcone, string][] = [
  ['mover', 'Mover', 'mover', 'v'],
  ['area', 'Selecionar área', 'area', 'm'],
  ['laco', 'Laço', 'laco', 'l'],
  ['varinha', 'Varinha', 'varinha', 'w'],
  ['cortar', 'Cortar', 'enquadra', 'c'],
  ['pincel', 'Pincel', 'lapis', 'b'],
  ['borracha', 'Borracha', 'borracha', 'e'],
  ['balde', 'Balde e degradê', 'balde', 'g'],
  ['carimbo', 'Carimbo', 'carimbo', 's'],
  ['remover', 'Remover', 'curativo', 'j'],
  ['texto', 'Texto', 'texto', 't'],
  ['forma', 'Forma', 'forma', 'u'],
  ['conta', 'Conta-gotas', 'contaGotas', 'i'],
  ['mao', 'Mão', 'mao', 'h'],
];
export type Opcoes = {
  ferramenta: Ferramenta;
  tamanho: number;
  dureza: number;
  opacidade: number;
  area: 'rect' | 'ellipse';
  modo: 'replace' | 'add' | 'subtract' | 'intersect';
  suave: number;
  tolerancia: number;
  junto: boolean;
  degrade: '' | 'linear' | 'radial';
  forma: 'rect' | 'roundedRect' | 'ellipse' | 'triangle' | 'star' | 'line';
  proporcao: number;
  origem: P | null;
};
export const FORMAS: [Opcoes['forma'], string][] = [
  ['rect', 'Retângulo'],
  ['roundedRect', 'Arredondado'],
  ['ellipse', 'Elipse'],
  ['triangle', 'Triângulo'],
  ['star', 'Estrela'],
  ['line', 'Linha'],
];
export const PROPORCOES: [number, string][] = [
  [0, 'Livre'],
  [1, '1:1'],
  [4 / 5, '4:5'],
  [9 / 16, '9:16'],
  [16 / 9, '16:9'],
  [3 / 2, '3:2'],
];
export const MESCLA: [string, string][] = [
  ['Normal', 'Normal'],
  ['Dissolve', 'Dissolver'],
  ['Darken', 'Escurecer'],
  ['Multiply', 'Multiplicar'],
  ['Color Burn', 'Superexposição de cor'],
  ['Linear Burn', 'Superexposição linear'],
  ['Lighten', 'Clarear'],
  ['Screen', 'Divisão'],
  ['Color Dodge', 'Subexposição de cor'],
  ['Linear Dodge (Add)', 'Somar'],
  ['Overlay', 'Sobrepor'],
  ['Soft Light', 'Luz suave'],
  ['Hard Light', 'Luz direta'],
  ['Difference', 'Diferença'],
  ['Exclusion', 'Exclusão'],
  ['Hue', 'Matiz'],
  ['Saturation', 'Saturação'],
  ['Color', 'Cor'],
  ['Luminosity', 'Luminosidade'],
];
export const TIPO: Record<string, [string, NomeIcone]> = {
  Pixel: ['Pontos', 'imagem'],
  Type: ['Texto', 'texto'],
  Shape: ['Forma', 'forma'],
  Group: ['Grupo', 'pasta'],
  Adjustment: ['Ajuste', 'ajustes'],
  Fill: ['Preenchimento', 'balde'],
  'Smart Object': ['Foto', 'imagem'],
  Filter: ['Filtro', 'brilho'],
};
export type Controle = [chave: string, nome: string, de: number, ate: number, padrao: number, passo?: number];
/** Cada ajuste com os numeros que o motor recebe. */
export const AJUSTES: Record<string, { nome: string; controles: Controle[]; curva?: boolean; cor?: string }> = {
  curves: { nome: 'Curvas', controles: [], curva: true },
  levels: {
    nome: 'Níveis',
    controles: [
      ['inBlack', 'Preto', 0, 253, 0],
      ['gamma', 'Meio', 0.1, 9.99, 1, 0.01],
      ['inWhite', 'Branco', 2, 255, 255],
      ['outBlack', 'Saída do preto', 0, 255, 0],
      ['outWhite', 'Saída do branco', 0, 255, 255],
    ],
  },
  brightnessContrast: {
    nome: 'Brilho e contraste',
    controles: [
      ['brightness', 'Brilho', -150, 150, 0],
      ['contrast', 'Contraste', -50, 100, 0],
    ],
  },
  light: {
    nome: 'Luz',
    controles: [
      ['exposure', 'Exposição', -5, 5, 0, 0.05],
      ['contrast', 'Contraste', -100, 100, 0],
      ['highlights', 'Realces', -100, 100, 0],
      ['shadows', 'Sombras', -100, 100, 0],
      ['whites', 'Brancos', -100, 100, 0],
      ['blacks', 'Pretos', -100, 100, 0],
    ],
  },
  hueSaturation: {
    nome: 'Matiz e saturação',
    controles: [
      ['hue', 'Matiz', -180, 180, 0],
      ['saturation', 'Saturação', -100, 100, 0],
      ['lightness', 'Luminosidade', -100, 100, 0],
    ],
  },
  vibrance: {
    nome: 'Vibração e temperatura',
    controles: [
      ['vibrance', 'Vibração', -100, 100, 0],
      ['saturation', 'Saturação', -100, 100, 0],
      ['temperature', 'Temperatura', -100, 100, 0],
      ['tint', 'Matiz', -100, 100, 0],
    ],
  },
  blackWhite: {
    nome: 'Preto e branco',
    controles: [
      ['reds', 'Vermelhos', -200, 300, 40],
      ['yellows', 'Amarelos', -200, 300, 60],
      ['greens', 'Verdes', -200, 300, 40],
      ['cyans', 'Cianos', -200, 300, 60],
      ['blues', 'Azuis', -200, 300, 20],
      ['magentas', 'Magentas', -200, 300, 80],
    ],
  },
  clarityDehaze: {
    nome: 'Clareza e névoa',
    controles: [
      ['clarity', 'Clareza', -100, 100, 0],
      ['dehaze', 'Tirar névoa', -100, 100, 0],
    ],
  },
  grain: {
    nome: 'Grão',
    controles: [
      ['amount', 'Quantidade', 0, 100, 25],
      ['size', 'Tamanho', 0, 100, 25],
      ['roughness', 'Aspereza', 0, 100, 50],
    ],
  },
  photoFilter: { nome: 'Filtro de cor', controles: [['density', 'Força', 1, 100, 25]], cor: 'color' },
  gradientMap: { nome: 'Mapa de degradê', controles: [] },
  posterize: { nome: 'Posterizar', controles: [['levels', 'Níveis', 2, 32, 4]] },
  threshold: { nome: 'Limiar', controles: [['level', 'Corte', 1, 255, 128]] },
  invert: { nome: 'Inverter', controles: [] },
};
export const FILTROS: Record<string, { nome: string; controles: Controle[]; mais?: Record<string, unknown> }> = {
  'filter.blur.gaussianBlur': { nome: 'Desfoque', controles: [['radius', 'Raio', 0.1, 200, 6, 0.1]] },
  'filter.blur.motionBlur': {
    nome: 'Desfoque de movimento',
    controles: [
      ['distance', 'Distância', 1, 500, 40],
      ['angle', 'Ângulo', -180, 180, 0],
    ],
  },
  'filter.blur.radialBlur': { nome: 'Desfoque de zoom', controles: [['amount', 'Força', 1, 100, 20]], mais: { method: 'zoom' } },
  'filter.sharpen.unsharpMask': {
    nome: 'Nitidez',
    controles: [
      ['amount', 'Força', 1, 500, 100],
      ['radius', 'Raio', 0.1, 50, 1.5, 0.1],
    ],
  },
  'filter.noise.addNoise': { nome: 'Ruído', controles: [['amount', 'Força', 0.1, 200, 12, 0.1]] },
  'filter.pixelate.mosaic': { nome: 'Mosaico', controles: [['cellSize', 'Tamanho', 2, 200, 12]] },
  'filter.pixelate.colorHalftone': { nome: 'Retícula de cor', controles: [['maxRadius', 'Raio', 4, 127, 8]] },
  'filter.stylize.oilPaint': { nome: 'Tinta a óleo', controles: [['stylization', 'Força', 0.1, 10, 4, 0.1]] },
};
export const EFEITOS: Record<string, { nome: string; controles: Controle[]; cores: [string, string][] }> = {
  dropShadow: {
    nome: 'Sombra',
    cores: [['color', 'Cor']],
    controles: [
      ['opacity', 'Opacidade', 0, 100, 50],
      ['distance', 'Distância', 0, 200, 8],
      ['size', 'Tamanho', 0, 250, 24],
      ['angle', 'Ângulo', -180, 180, 120],
    ],
  },
  stroke: {
    nome: 'Contorno',
    cores: [['color', 'Cor']],
    controles: [
      ['size', 'Largura', 1, 100, 6],
      ['opacity', 'Opacidade', 0, 100, 100],
    ],
  },
  outerGlow: {
    nome: 'Brilho em volta',
    cores: [['color', 'Cor']],
    controles: [
      ['opacity', 'Opacidade', 0, 100, 60],
      ['size', 'Tamanho', 0, 250, 40],
    ],
  },
  colorOverlay: { nome: 'Cor por cima', cores: [['color', 'Cor']], controles: [['opacity', 'Opacidade', 0, 100, 100]] },
  gradientOverlay: {
    nome: 'Degradê por cima',
    cores: [
      ['from', 'De'],
      ['to', 'Até'],
    ],
    controles: [
      ['opacity', 'Opacidade', 0, 100, 100],
      ['angle', 'Ângulo', -180, 180, 90],
    ],
  },
  innerShadow: {
    nome: 'Sombra por dentro',
    cores: [['color', 'Cor']],
    controles: [
      ['opacity', 'Opacidade', 0, 100, 50],
      ['distance', 'Distância', 0, 200, 6],
      ['size', 'Tamanho', 0, 250, 12],
    ],
  },
  bevelEmboss: {
    nome: 'Relevo',
    cores: [],
    controles: [
      ['depth', 'Profundidade', 1, 1000, 100],
      ['size', 'Tamanho', 0, 250, 8],
    ],
  },
};
export const inicio = (c: Controle[]) => Object.fromEntries(c.map(([k, , , , p]) => [k, p]));
export const todas = (v: Camada[]): Camada[] => v.flatMap((c) => [c, ...todas(c.children ?? [])]);
export const passo = (comando: string, params: Record<string, unknown> = {}): Passo => ({ comando, params });
const NOMES: [RegExp, string][] = [
  [/^Layer (\d+)$/, 'Camada $1'],
  [/^Background$/, 'Fundo'],
  [/^Rectangle (\d+)$/, 'Retângulo $1'],
  [/^Rounded Rectangle (\d+)$/, 'Arredondado $1'],
  [/^Ellipse (\d+)$/, 'Elipse $1'],
  [/^Triangle (\d+)$/, 'Triângulo $1'],
  [/^Star (\d+)$/, 'Estrela $1'],
  [/^Line (\d+)$/, 'Linha $1'],
  [/^Group (\d+)$/, 'Grupo $1'],
  [/^(.+) copy( \d+)?$/, '$1, cópia$2'],
];
export const nomeCamada = (c: Camada): string => {
  if (c.adjustment && /^[A-Z][\w &/]+ \d+$/.test(c.name)) return AJUSTES[c.adjustment.kind]?.nome ?? c.name;
  for (const [r, t] of NOMES) if (r.test(c.name)) return c.name.replace(r, t);
  return c.name;
};
