declare module '*/tema/nucleo.js' {
  type Gato = { nome: string; chaves: string; olhos: string; acess: string };
  export const GATOS: Gato[]; export const PRONTOS: { name: string; modo: string; cor: string; c2: string; fundo: string; transp: number; letra: string; gatos: string }[]; export const CORES: [string, string][];
  export function gato(g: Gato, cinza: string, vida?: string): string; export function pontos(g: Gato, funcao: string): number; export function paleta(t: object): Record<string, string>; export function coresFundo(t: object, forca?: number): object;
}
declare module '*/tema/fundo.js' {
  export const FUNDOS: Record<string, unknown>; export function ligaFundo(alvo: HTMLElement, nome: string, cores: object, move: boolean): { muda(c: object): void; move(sim: boolean): void; tira(): void }; export function vesteAmostras(cores: object, anda: boolean): void;
}
