// O editor do VS Code (Monaco), com as cores do tema do Concat.
import * as monaco from 'monaco-editor';
import Editor from 'monaco-editor/editor/editor.worker.js?worker';
import Css from 'monaco-editor/language/css/css.worker.js?worker';
import Html from 'monaco-editor/language/html/html.worker.js?worker';
import Json from 'monaco-editor/language/json/json.worker.js?worker';
import Ts from 'monaco-editor/language/typescript/ts.worker.js?worker';
import { createEffect, createRoot } from 'solid-js';
import { mix, paleta } from '../../../tema/nucleo.js';
import { tema } from '../loja';

self.MonacoEnvironment = {
  getWorker: (_, l) =>
    l === 'json'
      ? new Json()
      : ['css', 'scss', 'less'].includes(l)
        ? new Css()
        : ['html', 'handlebars', 'razor'].includes(l)
          ? new Html()
          : ['typescript', 'javascript'].includes(l)
            ? new Ts()
            : new Editor(),
};

type Ajuste = { setCompilerOptions(o: object): void; setDiagnosticsOptions(o: object): void; setEagerModelSync(v: boolean): void };
const ts = ((monaco as unknown as Record<string, unknown>).typescript ??
  (monaco.languages as unknown as Record<string, unknown>).typescript) as { typescriptDefaults: Ajuste; javascriptDefaults: Ajuste };
for (const d of [ts.typescriptDefaults, ts.javascriptDefaults]) {
  d.setCompilerOptions({
    target: 99,
    module: 99,
    moduleResolution: 2,
    jsx: 4,
    allowJs: true,
    checkJs: false,
    strict: true,
    noEmit: true,
    esModuleInterop: true,
    allowImportingTsExtensions: true,
    allowNonTsExtensions: true,
    resolveJsonModule: true,
    skipLibCheck: true,
  });
  // Sem os tipos de node_modules, quase todo erro de tipo aqui seria falso: so o de escrita aparece.
  d.setDiagnosticsOptions({ noSemanticValidation: true, noSuggestionDiagnostics: true });
  d.setEagerModelSync(true);
}
const idiomas = monaco as unknown as Record<
  string,
  Record<string, { setDiagnosticsOptions(o: object): void; setOptions(o: object): void }> | undefined
>;
const outros = monaco.languages as unknown as typeof idiomas;
// Configuracao com comentario e virgula sobrando e comum, e regra nova de CSS tambem.
(idiomas.json ?? outros.json)?.jsonDefaults?.setDiagnosticsOptions({
  validate: true,
  allowComments: true,
  trailingCommas: 'ignore',
  schemaValidation: 'ignore',
});
for (const d of ['cssDefaults', 'scssDefaults', 'lessDefaults'])
  (idiomas.css ?? outros.css)?.[d]?.setOptions({
    validate: true,
    lint: { unknownAtRules: 'ignore', unknownProperties: 'ignore', vendorPrefix: 'ignore' },
  });
createRoot(() =>
  createEffect(() => {
    const t = tema(),
      p = paleta(t) as unknown as Record<string, string>,
      e = t.modo === 'Escuro',
      h = (c: string) => c.replace('#', ''),
      sobre = p.tx,
      corT = (c: string, f: number) => h(mix(c, sobre, f)),
      solido = p.bg;
    monaco.editor.defineTheme('concat', {
      base: e ? 'vs-dark' : 'vs',
      inherit: true,
      rules: [
        { token: '', foreground: h(p.tx) },
        { token: 'comment', foreground: h(p.mu) },
        { token: 'keyword', foreground: corT(p.lk, 0.1) },
        { token: 'string', foreground: h(p.wa) },
        { token: 'number', foreground: h(p.wa) },
        { token: 'regexp', foreground: h(p.wa) },
        { token: 'type', foreground: corT(p.lk, 0.45) },
        { token: 'tag', foreground: h(p.lk) },
        { token: 'attribute.name', foreground: h(p.t2) },
        { token: 'delimiter', foreground: h(p.t2) },
        { token: 'variable', foreground: h(p.tx) },
      ],
      colors: {
        'editor.background': solido,
        'editor.foreground': p.tx,
        'editorGutter.background': solido,
        'editorLineNumber.foreground': p.mu,
        'editorLineNumber.activeForeground': p.tx,
        'editor.lineHighlightBackground': mix(solido, t.cor, 0.1),
        'editor.lineHighlightBorder': mix(solido, t.cor, 0.1),
        'editor.selectionBackground': mix(solido, t.cor, 0.5),
        'editor.inactiveSelectionBackground': mix(solido, t.cor, 0.3),
        'editor.wordHighlightBackground': mix(solido, t.cor, 0.3),
        'editor.findMatchBackground': mix(solido, t.c2, 0.55),
        'editor.findMatchHighlightBackground': mix(solido, t.c2, 0.3),
        'editorCursor.foreground': p.lk,
        'editorWidget.background': p.cd,
        'editorWidget.border': p.l2,
        'editorSuggestWidget.background': p.cd,
        'editorSuggestWidget.selectedBackground': mix(p.cd, t.cor, 0.35),
        'editorHoverWidget.background': p.cd,
        'editorHoverWidget.border': p.l2,
        'input.background': solido,
        'input.border': p.l2,
        focusBorder: p.lk,
        'editorIndentGuide.background1': p.l1,
        'editorIndentGuide.activeBackground1': p.l3,
        'scrollbarSlider.background': `${p.l2}aa`,
        'scrollbarSlider.hoverBackground': p.l3,
        'minimap.background': solido,
        ...Object.fromEntries([1, 2, 3, 4, 5, 6].map((n) => [`editorBracketHighlight.foreground${n}`, p.t2])),
        'diffEditor.insertedLineBackground': `${mix(solido, t.cor, 0.5)}66`,
        'diffEditor.removedLineBackground': `${mix(solido, t.c2, 0.5)}55`,
        'diffEditor.insertedTextBackground': `${t.cor}55`,
        'diffEditor.removedTextBackground': `${t.c2}44`,
        'menu.background': p.cd,
        'menu.foreground': p.tx,
        'menu.selectionBackground': mix(p.cd, t.cor, 0.35),
        'quickInput.background': p.cd,
      },
    });
    monaco.editor.setTheme('concat');
  }),
);
export const OPCOES: monaco.editor.IStandaloneEditorConstructionOptions = {
  theme: 'concat',
  automaticLayout: true,
  fontFamily: "'JetBrains Mono Variable', monospace",
  fontSize: 13.5,
  lineHeight: 21,
  fontLigatures: false,
  minimap: { enabled: true, renderCharacters: false, maxColumn: 80 },
  scrollBeyondLastLine: false,
  smoothScrolling: true,
  bracketPairColorization: { enabled: false },
  stickyScroll: { enabled: true },
  padding: { top: 10, bottom: 10 },
  tabSize: 2,
  linkedEditing: true,
  mouseWheelZoom: true,
  fixedOverflowWidgets: true,
  overviewRulerBorder: false,
  renderLineHighlight: 'all',
  inlayHints: { enabled: 'offUnlessPressed' },
};
export { monaco };
