// Versao nova do Concat: procura ao abrir e quando a pessoa volta para a janela, no maximo uma vez por hora.
import { createSignal } from 'solid-js';
import { sujos } from './abas';
import { gosto, loja, muda, tenta } from './loja';
import { pergunta } from './partes';
import { noTauri, ouve, pede } from './ponte';

const FOLGA = 60 * 60 * 1000;
type Modo = 'sozinho' | 'avisa' | 'nunca';
export const modo = (): Modo => gosto().atualiza ?? 'sozinho';
let ultima = 0;

export const procura = async (baixar = modo() === 'sozinho') => {
  ultima = Date.now();
  const n = await pede<{ versao: string; pronta: boolean } | null>('versao_nova', { baixar });
  muda('nova', n && { ...n, baixando: -1 });
  return n;
};
const baixa = async () => {
  if (!loja.nova || loja.nova.baixando >= 0) return;
  muda('nova', { baixando: 0 });
  const f = await ouve<number>('baixando-versao', (p) => loja.nova && muda('nova', 'baixando', p));
  try {
    await procura(true);
  } finally {
    f();
    if (loja.nova) muda('nova', 'baixando', -1);
  }
};

const conta = (n: number, um: string, varios: string) => (n === 1 ? um : `${n} ${varios}`);
const reinicia = async () => {
  const daqui = new Set(loja.estado.projetos.filter((p) => !p.maquina).map((p) => p.id)),
    agentes = loja.estado.threads.filter(
      (t) => daqui.has(t.projeto) && ['trabalha', 'fala', 'espera'].includes(loja.vivo[t.id]?.vida ?? ''),
    ).length,
    abertos = () => Object.values(sujos).filter(Boolean).length,
    n = abertos();
  const motivos = [
    agentes && conta(agentes, 'Um agente está trabalhando e vai parar.', 'agentes estão trabalhando e vão parar.'),
    n && conta(n, 'Um arquivo ainda não foi salvo.', 'arquivos ainda não foram salvos.'),
  ].filter(Boolean);
  if (motivos.length) {
    const sim = await pergunta({ titulo: 'Reiniciar o Concat?', texto: motivos.join(' '), sim: n ? 'Salvar e reiniciar' : 'Reiniciar' });
    if (sim === null) return;
  }
  if (n) {
    await (await import('./codigo/modelos')).salvaTudo();
    // Os editores visuais gravam sozinhos meio segundo depois da ultima mudanca.
    for (let i = 0; i < 20 && abertos(); i++) await new Promise((ok) => setTimeout(ok, 150));
    if (abertos()) return;
  }
  await pede('instalar_versao');
};

/** Calada quando nao da: sem internet, a pessoa nao precisa saber. */
export const vigiaVersao = () => {
  if (!noTauri) return () => {};
  const olha = () => {
    if (modo() !== 'nunca' && Date.now() - ultima > FOLGA) void procura().catch(() => null);
  };
  const t = setTimeout(olha, 4000);
  window.addEventListener('focus', olha);
  return () => {
    clearTimeout(t);
    window.removeEventListener('focus', olha);
  };
};

/** O proximo passo da versao nova: baixar, esperar ou reiniciar. */
export const passo = () => {
  const n = loja.nova;
  if (!n) return null;
  if (n.pronta) return { nome: 'Reiniciar para atualizar', faz: () => void tenta(reinicia()) };
  if (n.baixando >= 0) return { nome: `Baixando ${n.baixando} %`, faz: null };
  return { nome: `Baixar ${n.versao}`, faz: () => void tenta(baixa()) };
};

const [adiada, poeAdiada] = createSignal('');
/** O aviso que pede para atualizar. "Depois" vale ate abrir o app de novo; o botao do topo continua la. */
export const aviso = () => {
  const n = loja.nova;
  return n && n.baixando < 0 && adiada() !== n.versao ? n : null;
};
export const adia = () => poeAdiada(loja.nova?.versao ?? '');
