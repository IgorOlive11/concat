declare module '*/tema/nucleo.js' {
  export const FOLHA: { papel: string; sombra: string; chapada: string };
  export type Gato = {
    nome: string;
    chaves: string;
    orelha: string;
    pelagem: string;
    pelo: string;
    olhos: string;
    boca: string;
    acess: string;
    cor: string;
  };
  export const GATOS: Gato[];
  export const PECAS: Record<string, [keyof Gato, string[]] | null>;
  export const PRONTOS: {
    name: string;
    modo: string;
    cor: string;
    c2: string;
    fundo: string;
    transp: number;
    letra: string;
    gatos: string;
  }[];
  export const CORES: [string, string][];
  export function gato(g: Gato, cinza: string, vida?: string): string;
  export function pontos(g: Gato, funcao: string): number;
  export function mix(a: string, b: string, t: number): string;
  export function paleta(t: object): Record<string, string>;
  export function coresFundo(t: object, forca?: number): object;
}
declare module '*/tema/fundo.js' {
  export const FUNDOS: Record<string, unknown>;
  export function ligaFundo(
    alvo: HTMLElement,
    nome: string,
    cores: object,
    move: boolean,
  ): { muda(c: object): void; move(sim: boolean): void; tira(): void };
  export function vesteAmostras(cores: object, anda: boolean): void;
}
declare module '*/tema/terminal.js' {
  export function coresTerminal(t: object): Record<string, string>;
}
declare module 'monaco-editor/*?worker' {
  const W: new () => Worker;
  export default W;
}
