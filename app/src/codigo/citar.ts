// Mandar um pedaco do codigo para a conversa: o trecho escolhido, ou a linha em que a pessoa clicou o +.
import { comandos } from '../comandos';
import { juntaNaMensagem } from '../loja';
import { monaco } from './monaco';

export const citavel = (ed: monaco.editor.IStandaloneCodeEditor, caminho: () => string, comMais = false) => {
  const manda = (de: number, ate: number) => {
    const m = ed.getModel();
    if (!m) return;
    const texto = m.getValueInRange(new monaco.Range(de, 1, ate, m.getLineMaxColumn(ate)));
    if (texto.trim())
      juntaNaMensagem({ nome: `${caminho().split('/').at(-1)}:${de}${ate > de ? `-${ate}` : ''}`, texto: `${caminho()}:${de}\n${texto}` });
  };
  const escolhido = () => {
    const s = ed.getSelection();
    if (!s) return;
    // Escolha que termina no comeco da linha de baixo nao inclui essa linha.
    manda(s.startLineNumber, s.endLineNumber > s.startLineNumber && s.endColumn === 1 ? s.endLineNumber - 1 : s.endLineNumber);
  };
  const v: monaco.IDisposable[] = [
    ed.onDidFocusEditorText(() => {
      comandos.mandarTrecho = escolhido;
    }),
    ed.addAction({
      id: 'concat.citar',
      label: 'Mandar para a conversa',
      contextMenuGroupId: 'navigation',
      contextMenuOrder: 0,
      run: escolhido,
    }),
  ];
  if (comMais) {
    const marca = ed.createDecorationsCollection();
    let linha = 0;
    v.push(
      ed.onMouseMove((e) => {
        const n = e.target.position?.lineNumber ?? 0;
        if (n === linha) return;
        linha = n;
        marca.set(
          n
            ? [
                {
                  range: new monaco.Range(n, 1, n, 1),
                  options: { lineNumberClassName: 'comenta-linha', lineNumberHoverMessage: { value: 'Comentar esta linha' } },
                },
              ]
            : [],
        );
      }),
      ed.onMouseLeave(() => {
        linha = 0;
        marca.clear();
      }),
      ed.onMouseDown((e) => {
        if (e.target.type === monaco.editor.MouseTargetType.GUTTER_LINE_NUMBERS && e.target.position)
          manda(e.target.position.lineNumber, e.target.position.lineNumber);
      }),
    );
  }
  return () => v.forEach((x) => x.dispose());
};
