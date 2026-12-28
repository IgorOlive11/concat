// Estado da tela. A verdade esta no nucleo: aqui fica so a copia e o que esta acontecendo agora.
import { createStore, produce, reconcile } from 'solid-js/store';
import { nucleo, type Estado, type Evento, type Linha, type Tema, type Thread } from './ponte';
import { PRONTOS } from '../../tema/nucleo.js';

export type Vida = '' | 'trabalha' | 'espera' | 'fala' | 'dorme';
type Vivo = { vida: Vida; pedaco: string; permissoes: Evento[] };
const NOVO: Vivo = { vida: '', pedaco: '', permissoes: [] };
export const [loja, muda] = createStore({ pronta: false, erro: '', projeto: '', thread: '', tela: 'projeto' as 'projeto' | 'tema', estado: { projetos: [], threads: [], contas: [], tema: null, trocar: true, tem: { claude: false, codex: false } } as Estado, linhas: {} as Record<string, Linha[]>, vivo: {} as Record<string, Vivo> });

export const tema = (): Tema => loja.estado.tema ?? (PRONTOS[0] as Tema);
export const vivo = (id: string) => loja.vivo[id] ?? NOVO;
export const threads = () => loja.estado.threads.filter((t) => t.projeto === loja.projeto);
export const atual = (): Thread | undefined => loja.estado.threads.find((t) => t.id === loja.thread);
export const projeto = () => loja.estado.projetos.find((p) => p.id === loja.projeto);

const comVivo = (id: string, f: (v: Vivo) => void) => muda(produce((s) => { f((s.vivo[id] ??= { ...NOVO, permissoes: [] })); }));
/** Roda um pedido ao nucleo. O erro aparece na tela, nunca some calado. */
export const tenta = async <T>(p: Promise<T>): Promise<T | undefined> => { try { const r = await p; muda('erro', ''); return r; } catch (e) { muda('erro', String(e)); } };
export const recarrega = async () => { const e = await tenta(nucleo.estado()); if (e) { muda('estado', reconcile(e)); if (!projeto()) muda('projeto', e.projetos[0]?.id ?? ''); } };

export const abreThread = async (id: string) => { muda({ thread: id, tela: 'projeto' }); if (id && !loja.linhas[id]) muda('linhas', id, (await tenta(nucleo.historico(id))) ?? []); };
export const abreProjeto = (id: string) => muda({ projeto: id, thread: '', tela: 'projeto' });
export const veste = (t: Tema) => { muda('estado', 'tema', t); void tenta(nucleo.mudarTema(t)); };
export const diz = async (id: string, texto: string) => { comVivo(id, (v) => { v.vida = 'trabalha'; }); try { await nucleo.dizer(id, texto); muda('erro', ''); return true; } catch (e) { comVivo(id, (v) => { v.vida = ''; }); muda('erro', String(e)); return false; } };
export const responde = (id: string, p: Evento, sim: boolean) => { comVivo(id, (v) => { v.permissoes = v.permissoes.filter((x) => x.id !== p.id); v.vida = v.permissoes.length ? 'espera' : 'trabalha'; }); void tenta(nucleo.responder(id, p.id!, sim, p.alvo || p.nome || '')); };

// O texto chega em muitos pedacos por segundo: junta e escreve uma vez por quadro.
const junta = new Map<string, string>(); let quadro = 0;
const despeja = () => { quadro = 0; for (const [id, t] of junta) comVivo(id, (v) => { v.pedaco += t; v.vida = 'fala'; }); junta.clear(); };

export const liga = async () => {
  await nucleo.ouvir({
    linha: (t, l) => { if (l.de === 'agente') { junta.delete(t); comVivo(t, (v) => { v.pedaco = ''; }); } if (loja.linhas[t]) muda('linhas', t, (x) => [...x, l]); },
    estado: () => void recarrega(),
    evento: (t, e) => {
      if (e.tipo === 'pedaco') { junta.set(t, (junta.get(t) ?? '') + e.texto); quadro ||= requestAnimationFrame(despeja); return; }
      comVivo(t, (v) => {
        if (e.tipo === 'permissao') { v.permissoes = [...v.permissoes, e]; v.vida = 'espera'; }
        else if (e.tipo === 'acao') v.vida = 'trabalha';
        else if (e.tipo === 'semConta') { v.vida = 'dorme'; v.permissoes = []; }
        else if (e.tipo === 'fim' || e.tipo === 'caiu') { if (v.vida !== 'dorme') v.vida = ''; v.pedaco = ''; v.permissoes = []; }
      });
    }
  });
  await recarrega(); muda('pronta', true);
};
