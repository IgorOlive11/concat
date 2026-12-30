// O que esta aberto no meio da tela, por projeto. Fechar o Concat e voltar encontra tudo no lugar.
import { createStore, produce } from 'solid-js/store';
import { abreProjeto, aqui, geral, muda } from './loja';

export type TipoAba = 'arquivo' | 'mudanca' | 'versoes' | 'pedidos' | 'provas' | 'navegador' | 'banco' | 'publicar' | 'busca' | 'comparar';
export type Aba = {
  id: string;
  tipo: TipoAba;
  nome: string;
  caminho?: string;
  lado?: string;
  de?: string | null;
  linha?: number;
  permissao?: string;
  /** O nome com que a aba abriu, quando o editor passou a gravar outro arquivo: a tela segue a mesma. */
  nasceu?: string;
  /** Com que ferramenta o arquivo esta aberto. */
  como?: string;
  /** Oficio que abriu esta aba sozinho, para mostrar o gato dele. */
  quem?: string;
};
const NOMES_DE = { versoes: 1, pedidos: 1, provas: 1, navegador: 1, banco: 1, publicar: 1, busca: 1, comparar: 1 };
type Mesa = { abertas: Aba[]; atual: string; aoLado?: string };
const CHAVE = 'concat.abas',
  le = <T>(k: string, p: T): T => {
    try {
      return JSON.parse(localStorage.getItem(k) ?? 'null') ?? p;
    } catch {
      return p;
    }
  };
export const lembra = (k: string, v: unknown) => {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch {
    /* cheio ou bloqueado: so nao lembra */
  }
};
export const lembrado = le;

const [mesas, mudaMesas] = createStore<Record<string, Mesa>>(
  Object.fromEntries(
    Object.entries(le<Record<string, Mesa>>(CHAVE, {})).map(([p, m]) => [
      p,
      { ...m, abertas: m.abertas.filter((a) => a.tipo === 'arquivo' || a.tipo in NOMES_DE) },
    ]),
  ),
);
/** Arquivos com mudanca que ainda nao foi gravada. */
export const [sujos, marcaSujo] = createStore<Record<string, boolean>>({});
const guarda = () =>
  lembra(
    CHAVE,
    Object.fromEntries(Object.entries(mesas).map(([p, m]) => [p, { ...m, abertas: m.abertas.filter((a) => a.tipo !== 'mudanca') }])),
  );
export const abas = () => mesas[aqui()]?.abertas ?? [];
export const abaAtual = () => abas().find((a) => a.id === mesas[aqui()]?.atual);
export const chaveSujo = (caminho: string, projeto = aqui()) => `${projeto}:${caminho}`;

export const abre = (a: Omit<Aba, 'id'> & { id?: string }) => {
  const p = aqui(),
    ja = a.id ? undefined : mesas[p]?.abertas.find((y) => y.tipo === a.tipo && y.caminho === a.caminho && y.lado === a.lado),
    feito = `${a.tipo}:${a.caminho ?? ''}${a.lado ? `@${a.lado}` : ''}`,
    // A aba que nasceu com este nome pode ja estar com outro arquivo.
    id = a.id ?? ja?.id ?? (mesas[p]?.abertas.some((y) => y.id === feito) ? `${feito}#${Date.now()}` : feito);
  if (!p) return;
  mudaMesas(
    produce((m) => {
      const x = (m[p] ??= { abertas: [], atual: '' });
      const i = x.abertas.findIndex((y) => y.id === id);
      if (i < 0) x.abertas.push({ ...a, id });
      else x.abertas[i] = { ...x.abertas[i], ...a, id };
      x.atual = id;
    }),
  );
  muda('tela', 'projeto');
  guarda();
};
export const abreArquivo = (caminho: string, linha?: number) =>
  abre({
    tipo: 'arquivo',
    nome: caminho
      .split('/')
      .at(-1)!
      .replace(/\.(slides|video|imagem)\.json$/i, ''),
    caminho,
    linha,
  });
export const NOMES: Partial<Record<TipoAba, string>> = {
  versoes: 'Versões',
  pedidos: 'Pull requests',
  provas: 'Testes',
  navegador: 'Navegador',
  banco: 'Banco',
  publicar: 'Publicação',
  busca: 'Busca',
};
export const abreFerramenta = (tipo: TipoAba, quem?: string) => abre({ tipo, nome: NOMES[tipo] ?? tipo, quem });
/** A segunda aba, quando a pessoa pos duas lado a lado. */
export const abaAoLado = () => {
  const m = mesas[aqui()];
  return m && m.aoLado !== m.atual ? m.abertas.find((a) => a.id === m.aoLado) : undefined;
};
export const poeAoLado = (id: string) => {
  mudaMesas(
    aqui(),
    produce((m) => {
      m.aoLado = id;
      if (m.atual === id) m.atual = m.abertas.find((a) => a.id !== id)?.id ?? id;
    }),
  );
  guarda();
};
export const mudaAba = (id: string, m: Partial<Aba>) => {
  mudaMesas(aqui(), 'abertas', (a) => a.id === id, m);
  guarda();
};
export const vaiPara = (id: string) => {
  // Trocar para a aba que esta ao lado troca as duas de lugar, em vez de mostrar a mesma duas vezes.
  if (mesas[aqui()]?.aoLado === id) mudaMesas(aqui(), 'aoLado', mesas[aqui()].atual);
  mudaMesas(aqui(), 'atual', id);
  muda('tela', 'projeto');
  guarda();
};
export const inicio = () => {
  if (mesas[aqui()]) mudaMesas(aqui(), 'atual', '');
  muda('tela', 'projeto');
  guarda();
};
/** Abre a tarefa no quadro. Uma aba aberta no Geral cobriria o quadro: ela fica guardada. */
export const abreTarefa = (id: string) => {
  abreProjeto(geral()!.id);
  inicio();
  muda('avisos', (a) => a.filter((c) => c.id !== id));
  muda('tarefa', id);
};
export const fechaAba = (id: string) => {
  mudaMesas(
    produce((m) => {
      const x = m[aqui()];
      if (!x) return;
      const i = x.abertas.findIndex((a) => a.id === id);
      if (i < 0) return;
      x.abertas.splice(i, 1);
      if (x.aoLado === id) x.aoLado = undefined;
      if (x.atual === id) x.atual = (x.abertas[i] ?? x.abertas[i - 1])?.id ?? '';
      if (x.aoLado === x.atual) x.aoLado = undefined;
    }),
  );
  guarda();
};
export const giraAba = (d: number) => {
  const a = abas();
  if (a.length < 2) return;
  const i = a.findIndex((x) => x.id === mesas[aqui()]?.atual);
  vaiPara(a[(i + d + a.length) % a.length].id);
};
/** Um arquivo mudou de nome ou sumiu: as abas acompanham. */
export const renomeiaAbas = (de: string, para: string | null) => {
  for (const a of [...abas()]) {
    if (a.caminho !== de && !a.caminho?.startsWith(`${de}/`)) continue;
    const novo = para && para + a.caminho!.slice(de.length);
    fechaAba(a.id);
    if (novo) abreArquivo(novo);
  }
};
