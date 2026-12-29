// Um arquivo aberto num editor visual: le, grava sozinho depois de cada mudanca, desfaz e acompanha o agente.
import { createEffect, createSignal, on, onCleanup } from 'solid-js';
import { chaveSujo, marcaSujo } from '../abas';
import { comandos } from '../comandos';
import { falha, loja, mexida } from '../loja';
import { pergunta } from '../partes';
import { pj } from '../ponte';

const ESPERA = 500;
const JUNTA = 900;

/**
 * `abre` transforma o texto do disco no documento; `fecha` faz o caminho de volta.
 * `novo`: como o documento comeca quando o arquivo ainda nao existe. Ele so nasce no disco na primeira mudanca.
 */
export function usaDocumento<T>(
  caminho: string,
  abre: (texto: string) => T,
  fecha: (doc: T) => string,
  inicio?: () => Promise<T>,
  nome = caminho.split('/').at(-1),
) {
  const projeto = loja.projeto;
  const chave = chaveSujo(caminho, projeto);
  const [doc, poe] = createSignal<T | null>(null);
  const [passado, poePassado] = createSignal<T[]>([]);
  const [falhou, poeFalhou] = createSignal(false);
  const [futuro, poeFuturo] = createSignal<T[]>([]);
  let versao: string | null = null;
  /** O arquivo volta com a mesma quebra de linha que tinha. */
  let quebra = '\n';
  let relogio = 0;
  let grupo = '';
  let vez = 0;
  let fila = Promise.resolve();

  const le = async () => {
    try {
      const a = await pj(projeto, 'ler', { caminho }).catch(async (e) => {
        if (!inicio) throw e;
        if (doc() === null) {
          const x = await inicio();
          poe(() => x);
        }
        return null;
      });
      if (!a) return;
      if (a.versao === versao || a.texto === null) return;
      versao = a.versao;
      quebra = a.texto.includes('\r\n') ? '\r\n' : '\n';
      const novo = abre(a.texto);
      const antes = doc();
      if (antes !== null) poePassado((v) => [...v.slice(-99), antes]);
      poe(() => novo);
    } catch (e) {
      poeFalhou(doc() === null);
      falha(e);
    }
  };
  const escreve = async () => {
    const d = doc();
    if (d === null) return;
    const texto = fecha(d).replace(/\r?\n/g, quebra);
    const grava = (antes: string | null) => pj(projeto, 'gravar', { caminho, texto, antes });
    try {
      versao = await grava(versao);
    } catch (e) {
      if (!/mudou no disco/.test(String(e))) return falha(e);
      const sim = await pergunta({
        titulo: 'O arquivo mudou no disco',
        texto: `Alguém gravou ${caminho} enquanto você editava.`,
        sim: 'Ficar com o meu',
      });
      if (sim === null) return le();
      try {
        versao = await grava(null);
      } catch (x) {
        return falha(x);
      }
    }
    if (!relogio) marcaSujo(chave, false);
  };
  const grava = () => {
    clearTimeout(relogio);
    relogio = 0;
    fila = fila.then(escreve);
    return fila;
  };
  const agenda = () => {
    marcaSujo(chave, true);
    clearTimeout(relogio);
    relogio = window.setTimeout(() => void grava(), ESPERA);
  };

  /** Mudancas seguidas com o mesmo `junta` (arrastar, digitar) viram um desfazer so. */
  const muda = (f: (d: T) => T, junta = '') => {
    const antes = doc();
    if (antes === null) return;
    const novo = f(antes);
    if (novo === antes) return;
    const agora = Date.now();
    if (!junta || junta !== grupo || agora - vez > JUNTA) poePassado((v) => [...v.slice(-99), antes]);
    grupo = junta;
    vez = agora;
    poeFuturo([]);
    poe(() => novo);
    agenda();
  };
  const volta = (de: () => T[], tira: (f: (v: T[]) => T[]) => void, guarda: (f: (v: T[]) => T[]) => void) => () => {
    const x = de().at(-1);
    const agora = doc();
    if (x === undefined || agora === null) return;
    tira((v) => v.slice(0, -1));
    guarda((v) => [...v, agora]);
    grupo = '';
    poe(() => x);
    agenda();
  };
  const desfaz = volta(passado, poePassado, poeFuturo);
  const refaz = volta(futuro, poeFuturo, poePassado);

  void le();
  const salvar = () => void grava();
  comandos.salvar = salvar;
  createEffect(
    on(
      mexida,
      (m) => {
        if (m.projeto !== projeto || (m.caminhos.length && !m.caminhos.includes(caminho))) return;
        if (!relogio) void fila.then(le);
      },
      { defer: true },
    ),
  );
  onCleanup(() => {
    if (relogio) void grava();
    if (comandos.salvar === salvar) delete comandos.salvar;
  });
  return {
    doc,
    muda,
    desfaz,
    refaz,
    podeDesfazer: () => passado().length > 0,
    podeRefazer: () => futuro().length > 0,
    projeto,
    /** O que dizer enquanto nao ha documento. */
    espera: () => (falhou() ? `Não consegui abrir ${nome}` : 'Abrindo'),
  };
}

/** Ctrl+Z e Ctrl+Y dentro de um editor visual. Campo de texto com foco cuida do proprio desfazer. */
export const teclaDesfaz = (e: KeyboardEvent, d: { desfaz: () => void; refaz: () => void }) => {
  const a = e.target as HTMLElement;
  if (!(e.ctrlKey || e.metaKey) || a.matches('input:not([type=range]):not([type=color]), textarea, [contenteditable=true]')) return false;
  const k = e.key.toLowerCase();
  if (k !== 'z' && k !== 'y') return false;
  e.preventDefault();
  if (k === 'y' || e.shiftKey) d.refaz();
  else d.desfaz();
  return true;
};
