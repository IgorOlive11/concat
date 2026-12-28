import { createEffect, createSignal, on, onCleanup, onMount, Show } from 'solid-js';
import { abre, abreArquivo, lembra, lembrado } from '../abas';
import { comandos } from '../comandos';
import { falha, loja, mexida, recarregaGit, tenta } from '../loja';
import { pj } from '../ponte';
import { Botao, quanto } from '../partes';
import Arvore from './Arvore';
import { remendo, trechos, type Trecho } from './diferenca';
import { abreModelo, acompanha, caminhoDe, conflitos, guardado, salva, salvaTudo, usaDisco } from './modelos';
import { monaco, OPCOES } from './monaco';

const [arvore, mostraArvore] = createSignal(lembrado('concat.arvore', true)),
  [quem, mostraQuem] = createSignal(lembrado('concat.quem', false)),
  [quebra, poeQuebra] = createSignal(lembrado('concat.quebra', false));
comandos.arvore = () => {
  mostraArvore(!arvore());
  lembra('concat.arvore', arvore());
};
comandos.autoria = () => {
  mostraQuem(!quem());
  lembra('concat.quem', quem());
};
comandos.quebra = () => {
  poeQuebra(!quebra());
  lembra('concat.quebra', quebra());
};

export default function Codigo(p: { caminho: string; linha?: number }) {
  let alvo!: HTMLDivElement,
    ed: monaco.editor.IStandaloneCodeEditor | undefined,
    marcas: monaco.editor.IEditorDecorationsCollection,
    dito: monaco.editor.IEditorDecorationsCollection;
  const [nao, poeNao] = createSignal(''),
    [lugar, poeLugar] = createSignal({ linha: 1, coluna: 1, escolhidas: 0 }),
    [idioma, poeIdioma] = createSignal(''),
    [erros, poeErros] = createSignal(0),
    [aberto, poeAberto] = createSignal<Trecho | null>(null);
  let base: string | null = null,
    partes: Trecho[] = [],
    autoria: { linha: number; autor: string; quando: number; titulo: string; id: string }[] = [],
    espera = 0;
  const pintaMargem = () => {
    const m = ed?.getModel();
    if (!m || base === null) {
      marcas?.clear();
      partes = [];
      return;
    }
    partes = trechos(base, m.getValue());
    marcas.set(
      partes.map((t) => ({
        range: new monaco.Range(
          Math.max(1, t.b + (t.entra.length ? 1 : 0)),
          1,
          Math.max(1, t.b + Math.max(t.entra.length, t.entra.length ? 0 : 1)),
          1,
        ),
        options: {
          isWholeLine: true,
          linesDecorationsClassName: `margem ${t.entra.length && t.sai.length ? 'mudou' : t.entra.length ? 'entrou' : 'saiu'}`,
          overviewRuler: { color: { id: 'editorLineNumber.activeForeground' }, position: monaco.editor.OverviewRulerLane.Left },
        },
      })),
    );
  };
  const leBase = async () => {
    const c = p.caminho;
    try {
      const l = loja.git[loja.projeto]?.tem ? await pj(loja.projeto, 'lados', { caminho: c, de: null, lado: 'mudou' }) : null;
      if (c !== p.caminho) return;
      base = l?.antes ?? null;
      pintaMargem();
    } catch {
      base = null;
    }
    if (quem())
      try {
        autoria = await pj(loja.projeto, 'autoria', { caminho: c });
      } catch {
        autoria = [];
      }
    dizAutor();
  };
  const dizAutor = () => {
    const l = ed?.getPosition()?.lineNumber,
      m = ed?.getModel();
    if (!quem() || !l || !m) {
      dito?.clear();
      return;
    }
    const a = autoria.find((x) => x.linha === l),
      sujo = guardado(p.caminho) && m.getAlternativeVersionId() !== guardado(p.caminho)!.gravada;
    const t = !a || sujo ? '' : /^0+$/.test(a.id) ? 'Ainda não salvo numa versão' : `${a.autor}, ${quanto(a.quando)}  ${a.titulo}`;
    dito.set(
      t
        ? [
            {
              range: new monaco.Range(l, m.getLineMaxColumn(l), l, m.getLineMaxColumn(l)),
              options: { after: { content: `    ${t}`, inlineClassName: 'autoria' }, showIfCollapsed: true },
            },
          ]
        : [],
    );
  };
  const poe = async (caminho: string) => {
    const g0 = ed?.getModel() && guardado(caminhoDe(ed.getModel()!.uri).caminho, caminhoDe(ed.getModel()!.uri).projeto);
    if (g0) g0.vista = ed!.saveViewState();
    poeNao('');
    poeAberto(null);
    try {
      const g = await abreModelo(caminho);
      if (caminho !== p.caminho) return;
      if (!g) {
        ed?.setModel(null);
        poeNao('Este arquivo não é texto.');
        return;
      }
      ed!.setModel(g.modelo);
      poeIdioma(monaco.languages.getLanguages().find((l) => l.id === g.modelo.getLanguageId())?.aliases?.[0] ?? g.modelo.getLanguageId());
      if (g.vista) ed!.restoreViewState(g.vista);
      if (p.linha) {
        ed!.revealLineInCenter(p.linha);
        ed!.setPosition({ lineNumber: p.linha, column: 1 });
      }
      base = null;
      autoria = [];
      void leBase();
      ed!.focus();
    } catch (e) {
      ed?.setModel(null);
      poeNao('');
      falha(e);
    }
  };
  onMount(() => {
    ed = monaco.editor.create(alvo, { ...OPCOES, model: null, wordWrap: quebra() ? 'on' : 'off' });
    marcas = ed.createDecorationsCollection();
    dito = ed.createDecorationsCollection();
    ed.onDidChangeCursorSelection(() => {
      const s = ed!.getSelection(),
        m = ed!.getModel();
      if (s)
        poeLugar({ linha: s.positionLineNumber, coluna: s.positionColumn, escolhidas: m && !s.isEmpty() ? m.getValueLengthInRange(s) : 0 });
      dizAutor();
    });
    ed.onDidChangeModelContent(() => {
      clearTimeout(espera);
      espera = window.setTimeout(pintaMargem, 200);
      dizAutor();
    });
    ed.onMouseDown((e) => {
      if (e.target.type === monaco.editor.MouseTargetType.GUTTER_LINE_DECORATIONS) {
        const l = e.target.position!.lineNumber;
        poeAberto(partes.find((t) => l >= t.b + (t.entra.length ? 1 : 0) && l <= t.b + Math.max(1, t.entra.length)) ?? null);
      }
    });
    ed.addAction({
      id: 'concat.perguntar',
      label: 'Perguntar ao agente sobre isto',
      contextMenuGroupId: '0',
      run: (x) => {
        const s = x.getSelection()!,
          t = x.getModel()!.getValueInRange(s.isEmpty() ? new monaco.Range(s.startLineNumber, 1, s.startLineNumber, 999) : s);
        const c = document.querySelector<HTMLTextAreaElement>('.conversa textarea');
        if (c) {
          c.value = `${p.caminho}:${s.startLineNumber}\n\`\`\`\n${t}\n\`\`\`\n${c.value}`;
          c.dispatchEvent(new Event('input', { bubbles: true }));
          c.focus();
        }
      },
    });
    // Ir para a definicao em outro arquivo abre a aba dele.
    const abridor = monaco.editor.registerEditorOpener({
      openCodeEditor: (_, u, s) => {
        const c = caminhoDe(u);
        if (c.projeto !== loja.projeto) return false;
        abreArquivo(c.caminho, s ? ('startLineNumber' in s ? s.startLineNumber : s.lineNumber) : undefined);
        return true;
      },
    });
    const m = monaco.editor.onDidChangeMarkers(() => {
      const u = ed?.getModel()?.uri;
      if (u) poeErros(monaco.editor.getModelMarkers({ resource: u }).filter((x) => x.severity === monaco.MarkerSeverity.Error).length);
    });
    comandos.salvar = () =>
      void salva(p.caminho).then((ok) => {
        if (ok) {
          void recarregaGit();
          void leBase();
        }
      });
    comandos.salvarTudo = () => void salvaTudo();
    comandos.formatar = () => void ed?.getAction('editor.action.formatDocument')?.run();
    onCleanup(() => {
      abridor.dispose();
      m.dispose();
      const c = ed!.getModel() && caminhoDe(ed!.getModel()!.uri);
      const g = c && guardado(c.caminho, c.projeto);
      if (g) g.vista = ed!.saveViewState();
      ed!.setModel(null);
      ed!.dispose();
      for (const k of ['salvar', 'salvarTudo', 'formatar']) delete comandos[k];
    });
  });
  createEffect(
    on(
      () => [p.caminho, loja.projeto] as const,
      ([c]) => void poe(c),
    ),
  );
  createEffect(
    on(
      () => p.linha,
      (l) => {
        if (l && ed?.getModel()) {
          ed.revealLineInCenter(l);
          ed.setPosition({ lineNumber: l, column: 1 });
          ed.focus();
        }
      },
      { defer: true },
    ),
  );
  createEffect(
    on(
      mexida,
      (m) => {
        if (m.projeto === loja.projeto) void acompanha(m.projeto, m.caminhos).then(leBase);
      },
      { defer: true },
    ),
  );
  createEffect(on(quem, () => void leBase(), { defer: true }));
  createEffect(() => ed?.updateOptions({ wordWrap: quebra() ? 'on' : 'off' }));
  const volta = (t: Trecho) => {
    const m = ed!.getModel()!;
    const de = t.b + 1,
      ate = t.b + t.entra.length;
    const r = t.entra.length
      ? ate < m.getLineCount()
        ? new monaco.Range(de, 1, ate + 1, 1)
        : new monaco.Range(
            Math.max(1, de - (t.sai.length ? 0 : 1)),
            t.sai.length ? 1 : m.getLineMaxColumn(Math.max(1, de - 1)),
            ate,
            m.getLineMaxColumn(ate),
          )
      : new monaco.Range(de, 1, de, 1);
    const quebraFim = t.entra.length ? ate < m.getLineCount() : true;
    ed!.executeEdits('volta', [{ range: r, text: t.sai.join('\n') + (t.sai.length && quebraFim ? '\n' : '') }]);
    poeAberto(null);
  };
  const escolhe = async (t: Trecho) => {
    const m = ed!.getModel()!;
    if (m.getAlternativeVersionId() !== guardado(p.caminho)!.gravada && !(await salva(p.caminho))) return;
    await tenta(pj(loja.projeto, 'trecho', { remendo: remendo(p.caminho, t, base!, m.getValue()), indice: true, contrario: false }));
    poeAberto(null);
    await recarregaGit();
    await leBase();
  };
  const conflito = () => {
    conflitos();
    return guardado(p.caminho)?.conflito;
  };
  return (
    <div class="codigo">
      <Show when={arvore()}>
        <Arvore />
      </Show>
      <div class="codigo-meio">
        <Show when={conflito()}>
          <div class="faixa-aviso" role="alert">
            O arquivo mudou no disco e você tem mudanças não gravadas.
            <Botao compacto onClick={() => void usaDisco(guardado(p.caminho)!)}>
              Usar o do disco
            </Botao>
          </div>
        </Show>
        <Show when={nao()}>
          <div class="espera">{nao()}</div>
        </Show>
        <div class="monaco" ref={alvo} classList={{ some: !!nao() }} />
        <Show when={aberto()}>
          {(t) => (
            <div class="trecho" role="dialog" aria-label="Trecho mudado">
              <pre>
                <Show when={t().sai.length}>
                  <span class="tira">
                    {t()
                      .sai.map((l) => `- ${l}`)
                      .join('\n')}
                    {t().entra.length ? '\n' : ''}
                  </span>
                </Show>
                <span class="soma">
                  {t()
                    .entra.map((l) => `+ ${l}`)
                    .join('\n')}
                </span>
              </pre>
              <div class="acoes">
                <Botao compacto onClick={() => void escolhe(t())}>
                  Escolher trecho
                </Botao>
                <Botao compacto onClick={() => volta(t())}>
                  Voltar como era
                </Botao>
                <button type="button" class="leve" onClick={() => poeAberto(null)}>
                  Fechar
                </button>
              </div>
            </div>
          )}
        </Show>
        <footer class="rodape-ed">
          <button type="button" class="elo" onClick={() => comandos.versoes?.()}>
            {loja.git[loja.projeto]?.branch ?? ''}
          </button>
          <span>{idioma()}</span>
          <Show when={loja.git[loja.projeto]?.mudancas.some((m) => m.caminho === p.caminho)}>
            <button
              type="button"
              class="elo"
              onClick={() => abre({ tipo: 'mudanca', nome: p.caminho.split('/').at(-1)!, caminho: p.caminho, lado: 'mudou' })}
            >
              Ver o que mudou
            </button>
          </Show>
          <span class="folga" />
          <Show when={erros()}>
            <button type="button" class="elo quente" onClick={() => void ed?.getAction('editor.action.marker.next')?.run()}>
              {erros()} {erros() === 1 ? 'erro' : 'erros'}
            </button>
          </Show>
          <Show when={lugar().escolhidas}>
            <span>{lugar().escolhidas} caracteres</span>
          </Show>
          <span class="num">
            Linha {lugar().linha}, coluna {lugar().coluna}
          </span>
        </footer>
      </div>
    </div>
  );
}
