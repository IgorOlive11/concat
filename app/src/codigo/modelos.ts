// Os arquivos abertos no editor. Um modelo por arquivo guarda o desfazer, a posicao e o que ainda nao foi gravado.
import { createSignal } from 'solid-js';
import { chaveSujo, marcaSujo } from '../abas';
import { acentua, falha, loja, projeto } from '../loja';
import { pj } from '../ponte';
import { pergunta } from '../partes';
import { monaco } from './monaco';

type Guardado = {
  projeto: string;
  caminho: string;
  modelo: monaco.editor.ITextModel;
  versao: string;
  gravada: number;
  vista: monaco.editor.ICodeEditorViewState | null;
  conflito: boolean;
};
const abertos = new Map<string, Guardado>();
const uri = (p: string, c: string) => monaco.Uri.from({ scheme: 'file', path: `/${p}/${c}` });
export const caminhoDe = (u: monaco.Uri) => {
  const [, p, ...c] = u.path.split('/');
  return { projeto: p, caminho: c.join('/') };
};
export const [conflitos, avisaConflito] = createSignal(0, { equals: false });
export const guardado = (caminho: string, p = loja.projeto) => abertos.get(chaveSujo(caminho, p));

export const abreModelo = async (caminho: string, p = loja.projeto): Promise<Guardado | null> => {
  const k = chaveSujo(caminho, p),
    ja = abertos.get(k);
  if (ja) return ja;
  const a = await pj(p, 'ler', { caminho });
  if (a.texto === null) return null;
  const outro = abertos.get(k);
  if (outro) return outro;
  const u = uri(p, caminho);
  const modelo = monaco.editor.getModel(u) ?? monaco.editor.createModel(a.texto, undefined, u);
  if (modelo.getValue() !== a.texto) modelo.setValue(a.texto);
  modelo.detectIndentation(true, 2);
  const g: Guardado = {
    projeto: p,
    caminho,
    modelo,
    versao: a.versao,
    gravada: modelo.getAlternativeVersionId(),
    vista: null,
    conflito: false,
  };
  abertos.set(k, g);
  modelo.onDidChangeContent(() => marcaSujo(k, modelo.getAlternativeVersionId() !== g.gravada));
  void vizinhos(p, caminho);
  return g;
};
export const larga = (caminho: string, p = loja.projeto) => {
  const k = chaveSujo(caminho, p),
    g = abertos.get(k);
  if (!g) return;
  abertos.delete(k);
  marcaSujo(k, false);
  if (/\.[cm]?[jt]sx?$/.test(caminho)) {
    if (g.modelo.getAlternativeVersionId() !== g.gravada)
      void pj(p, 'ler', { caminho })
        .then((a) => g.modelo.setValue(a.texto ?? ''))
        .catch(() => g.modelo.dispose());
  } else g.modelo.dispose();
};

export const salva = async (caminho: string, p = loja.projeto): Promise<boolean> => {
  const g = abertos.get(chaveSujo(caminho, p));
  if (!g) return true;
  const texto = g.modelo.getValue(),
    v = g.modelo.getAlternativeVersionId();
  const grava = (antes: string | null) => pj(p, 'gravar', { caminho, texto, antes });
  try {
    g.versao = await grava(g.versao);
  } catch (e) {
    if (!/mudou no disco/.test(String(e))) {
      falha(e);
      return false;
    }
    if (
      (await pergunta({
        titulo: 'O arquivo mudou no disco',
        texto: `Alguém gravou ${caminho} depois que você abriu. Salvar troca o que está lá pelo seu.`,
        sim: 'Salvar o meu',
      })) === null
    )
      return false;
    try {
      g.versao = await grava(null);
    } catch (x) {
      falha(x);
      return false;
    }
  }
  g.gravada = v;
  g.conflito = false;
  avisaConflito(0);
  marcaSujo(chaveSujo(caminho, p), g.modelo.getAlternativeVersionId() !== v);
  return true;
};
export const salvaTudo = async () => {
  for (const g of abertos.values()) if (g.modelo.getAlternativeVersionId() !== g.gravada) await salva(g.caminho, g.projeto);
};

/** O disco mudou (o agente gravou, a branch trocou): o editor acompanha sem perder o desfazer. Se a pessoa tem mudanca nao gravada, so avisa. */
export const acompanha = async (p: string, caminhos: string[]) => {
  for (const g of [...abertos.values()]) {
    if (g.projeto !== p || (caminhos.length && !caminhos.includes(g.caminho))) continue;
    try {
      const a = await pj(p, 'ler', { caminho: g.caminho });
      if (a.versao === g.versao || a.texto === null) continue;
      if (a.texto === g.modelo.getValue()) {
        g.versao = a.versao;
        g.gravada = g.modelo.getAlternativeVersionId();
        marcaSujo(chaveSujo(g.caminho, p), false);
        continue;
      }
      if (g.modelo.getAlternativeVersionId() !== g.gravada) {
        g.conflito = true;
        avisaConflito(0);
        continue;
      }
      aceitaDisco(g, a.texto, a.versao);
    } catch {
      /* apagado: a aba fica com o texto que tinha */
    }
  }
};
const aceitaDisco = (g: Guardado, texto: string, versao: string) => {
  g.modelo.pushEditOperations([], [{ range: g.modelo.getFullModelRange(), text: texto }], () => null);
  g.versao = versao;
  g.gravada = g.modelo.getAlternativeVersionId();
  g.conflito = false;
  avisaConflito(0);
  marcaSujo(chaveSujo(g.caminho, g.projeto), false);
};
export const usaDisco = async (g: Guardado) => {
  try {
    const a = await pj(g.projeto, 'ler', { caminho: g.caminho });
    if (a.texto !== null) aceitaDisco(g, a.texto, a.versao);
  } catch (e) {
    falha(e);
  }
};

/** Os outros arquivos do projeto entram calados, para "ir para a definicao" e o completar funcionarem entre arquivos. */
const lidos = new Set<string>();
const vizinhos = async (p: string, caminho: string) => {
  if (!/\.[cm]?[jt]sx?$/.test(caminho) || lidos.has(p) || projeto()?.maquina) return;
  lidos.add(p);
  try {
    const v = (await pj(p, 'todos', {}))
      .filter((c) => /\.[cm]?[jt]sx?$/.test(c) && !/\.min\.|(^|\/)(dist|build|vendor)\//.test(c))
      .slice(0, 400);
    let soma = 0;
    for (const c of v) {
      if (monaco.editor.getModel(uri(p, c))) continue;
      const a = await pj(p, 'ler', { caminho: c });
      if (a.texto === null || a.tamanho > 300_000) continue;
      soma += a.tamanho;
      if (soma > 4_000_000) break;
      if (!monaco.editor.getModel(uri(p, c))) monaco.editor.createModel(a.texto, undefined, uri(p, c));
    }
  } catch (e) {
    console.warn(acentua(String(e)));
  }
};
