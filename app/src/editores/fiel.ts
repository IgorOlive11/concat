// O Markdown volta para o disco igual a como veio. So o trecho que a pessoa mudou e escrito de novo.
import type { Editor, JSONContent } from '@tiptap/core';
import type { Node } from '@tiptap/pm/model';

type Trecho = { cru: string; nos: Node[]; fragil: boolean };
/** So as palavras: serve para saber se a ida e volta perdeu alguma coisa. */
const palavras = (t: string) =>
  (
    t
      .replace(/<!--[\s\S]*?-->/g, ' x-comentario ')
      .normalize('NFD')
      .match(/[\p{L}\p{N}]+/gu) ?? []
  )
    .sort()
    .join(' ');
const fimDe = (t: string) => t.match(/\n*$/)![0];
const filhos = (n: Node) => Array.from({ length: n.childCount }, (_, i) => n.child(i));

export class Fiel {
  private trechos: Trecho[] = [];
  private de = new Map<Node, number>();
  /** Le o texto trecho por trecho, poe na tela e guarda o que cada trecho virou. Falso: nao casou, so da para olhar. */
  liga(e: Editor, texto: string): boolean {
    const m = e.markdown!;
    this.trechos = [];
    this.de = new Map();
    const partes = m.instance.lexer(texto),
      // Os enderecos dos links por referencia moram no fim do arquivo: cada trecho precisa deles para ser lido sozinho.
      refs = partes.filter((t) => t.type === 'def').map((t) => t.raw),
      folhas: JSONContent[][] = [];
    for (const t of partes) {
      const c =
        t.type === 'space' || t.type === 'def'
          ? []
          : (m.parse(refs.length ? `${t.raw.trimEnd()}\n\n${refs.join('\n')}` : t.raw.trimEnd()).content ?? []).filter(
              (n) => n.type !== 'paragraph' || n.content?.length,
            );
      const ultimo = this.trechos.at(-1);
      if (!c.length && ultimo) ultimo.cru += t.raw;
      else {
        folhas.push(c);
        this.trechos.push({ cru: t.raw, nos: [], fragil: false });
      }
    }
    // Abrir nao e uma mudanca: desfazer nunca pode voltar para antes do arquivo, que e uma folha vazia.
    e.chain()
      .setMeta('addToHistory', false)
      .setContent({ type: 'doc', content: folhas.flat().length ? folhas.flat() : [{ type: 'paragraph' }] }, { emitUpdate: false })
      .setTextSelection(1)
      .run();
    if (this.trechos.map((t) => t.cru).join('') !== texto) return false;
    const todos = filhos(e.state.doc);
    let k = 0;
    this.trechos.forEach((t, i) => {
      t.nos = todos.slice(k, (k += folhas[i].length));
    });
    if (todos.slice(k).some((n) => n.textContent || n.childCount > 1)) return false;
    this.trechos.forEach((t, i) => {
      t.fragil = palavras(t.nos.map((n) => this.escreve(e, n)).join('\n')) !== palavras(t.cru);
      t.nos.forEach((n) => this.de.set(n, i));
    });
    return true;
  }
  private escreve(e: Editor, n: Node) {
    return e.markdown!.serialize({ type: 'doc', content: [n.toJSON()] }).replace(/^\n+|\n+$/g, '');
  }
  /** Falso quando a mudanca atinge um pedaco que o editor nao sabe escrever de volta, como HTML solto. */
  cabe(doc: Node) {
    const tem = new Set(filhos(doc));
    return this.trechos.every((t) => !t.fragil || t.nos.every((n) => tem.has(n)));
  }
  texto(e: Editor): string {
    const v = filhos(e.state.doc);
    let fora = this.trechos[0] && !this.trechos[0].nos.length ? this.trechos[0].cru : '';
    let antes = -1;
    for (let i = 0; i < v.length; i++) {
      const k = this.de.get(v[i]);
      const t = k === undefined ? undefined : this.trechos[k];
      const inteiro = !!t && t.nos.every((n, j) => v[i + j] === n);
      const segue = inteiro && k === antes + 1;
      const cru = inteiro ? t.cru : this.escreve(e, v[i]);
      if (!cru.trim() && !inteiro) continue;
      if (fora.trim() && !segue && fimDe(fora).length < 2) fora = `${fora.replace(/\n*$/, '')}\n\n`;
      if (inteiro) {
        fora += cru;
        antes = k!;
        i += t.nos.length - 1;
      } else {
        const era = this.trechos[antes + 1];
        fora += cru + (era ? fimDe(era.cru) || '\n' : '\n');
        if (era && !era.nos.some((n) => v.includes(n))) antes++;
      }
    }
    return fora;
  }
}
