// Dois lados de um arquivo: o que o agente propoe, o que mudou no disco, ou uma versao antiga. Conflito tambem se resolve aqui.
import { createEffect, createSignal, For, on, onCleanup, onMount, Show } from 'solid-js';
import { abreArquivo, fechaAba, type Aba } from '../abas';
import { falha, loja, mexida, recarregaGit, responde, tenta, vivo } from '../loja';
import { pj, type MudancaAgente } from '../ponte';
import { Botao, Escolha } from '../partes';
import { aplica, semCr } from './diferenca';
import { citavel } from './citar';
import { monaco, OPCOES } from './monaco';

/** Como o arquivo fica se a pessoa aceitar. */
const comoFica = (antes: string, m: MudancaAgente): string | null => {
  if (m.inteiro !== null) return m.inteiro;
  if (m.remendo) return aplica(antes, m.remendo);
  let t = semCr(antes);
  for (const [a, b] of m.trocas.map((x) => x.map(semCr))) {
    if (a === '') {
      t = b;
      continue;
    }
    const i = t.indexOf(a);
    if (i < 0) return null;
    t = t.slice(0, i) + b + t.slice(i + a.length);
  }
  return t;
};
type Bloco = { de: number; meio: number; ate: number };
const blocos = (t: string): Bloco[] => {
  const r: Bloco[] = [];
  let de = -1,
    meio = -1;
  t.split('\n').forEach((l, i) => {
    if (l.startsWith('<<<<<<< ')) de = i;
    else if (l.startsWith('=======') && de >= 0) meio = i;
    else if (l.startsWith('>>>>>>> ') && meio > de && de >= 0) {
      r.push({ de, meio, ate: i });
      de = meio = -1;
    }
  });
  return r;
};

export default function Mudanca(p: { aba: Aba }) {
  let alvo!: HTMLDivElement, ed: monaco.editor.IStandaloneDiffEditor;
  const [jeito, poeJeito] = createSignal<'lado' | 'junto'>('lado'),
    [nao, poeNao] = createSignal(''),
    [faltam, poeFaltam] = createSignal<Bloco[]>([]);
  const perm = () => {
      const [t, id] = p.aba.permissao?.split('|') ?? [];
      const e = t ? vivo(t).permissoes.find((x) => x.id === id) : undefined;
      return e ? { t, e } : null;
    },
    emConflito = () => p.aba.lado === 'conflito',
    le = async () => {
      const c = p.aba.caminho!;
      poeNao('');
      let antes: string | null = '',
        depois: string | null = '';
      try {
        if (p.aba.permissao) {
          const x = perm();
          if (!x) return poeNao('Você já decidiu esta mudança.');
          const m = x.e.mudancas![0];
          try {
            antes = (await pj(loja.projeto, 'ler', { caminho: c })).texto ?? '';
          } catch {
            antes = '';
          }
          depois = comoFica(antes, m);
          if (depois === null) {
            antes = m.trocas.map((t) => t[0]).join('\n\n');
            depois = m.trocas.length ? m.trocas.map((t) => t[1]).join('\n\n') : (m.remendo ?? '');
          }
        } else if (emConflito()) {
          const [, meu] = await pj(loja.projeto, 'conflito', { caminho: c });
          antes = meu;
          depois = (await pj(loja.projeto, 'ler', { caminho: c })).texto;
          poeFaltam(blocos(depois ?? ''));
        } else ({ antes, depois } = await pj(loja.projeto, 'lados', { caminho: c, de: p.aba.de ?? null, lado: p.aba.lado ?? 'mudou' }));
      } catch (e) {
        return falha(e);
      }
      if (antes === null && depois === null) return poeNao('Este arquivo não é texto.');
      const velho = ed.getModel(),
        u = monaco.Uri.file(c),
        l = monaco.editor
          .createModel('', undefined, monaco.Uri.from({ scheme: 'lado', path: u.path, query: String(Math.random()) }))
          .getLanguageId();
      const [a, b] = [antes ?? '', depois ?? ''].map((t) => monaco.editor.createModel(t, l));
      ed.setModel({ original: a, modified: b });
      velho?.original.dispose();
      velho?.modified.dispose();
      if (emConflito()) b.onDidChangeContent(() => poeFaltam(blocos(b.getValue())));
    };
  onMount(() => {
    ed = monaco.editor.createDiffEditor(alvo, {
      ...OPCOES,
      readOnly: !emConflito(),
      originalEditable: false,
      minimap: { enabled: false },
      hideUnchangedRegions: { enabled: true },
      renderOverviewRuler: false,
    });
    const larga = citavel(ed.getModifiedEditor(), () => p.aba.caminho!, true);
    onCleanup(() => {
      larga();
      const m = ed.getModel();
      ed.dispose();
      m?.original.dispose();
      m?.modified.dispose();
    });
  });
  createEffect(
    on(
      () => [p.aba.id, p.aba.caminho, p.aba.lado] as const,
      () => void le(),
    ),
  );
  createEffect(() => ed.updateOptions({ renderSideBySide: jeito() === 'lado', readOnly: !emConflito() }));
  createEffect(
    on(
      mexida,
      (m) => {
        if (m.projeto === loja.projeto && !p.aba.permissao && !emConflito()) void le();
      },
      { defer: true },
    ),
  );
  const fica = (b: Bloco, quais: 'meu' | 'dele' | 'dois') => {
    const m = ed.getModel()!.modified,
      l = m.getValue().split('\n');
    const meu = l.slice(b.de + 1, b.meio).filter((_, i, v) => !v.slice(0, i + 1).some((x) => x.startsWith('||||||| '))),
      dele = l.slice(b.meio + 1, b.ate);
    l.splice(b.de, b.ate - b.de + 1, ...(quais === 'meu' ? meu : quais === 'dele' ? dele : [...meu, ...dele]));
    m.pushEditOperations([], [{ range: m.getFullModelRange(), text: l.join('\n') }], () => null);
  };
  const resolve = async () => {
    const c = p.aba.caminho!;
    if ((await tenta(pj(loja.projeto, 'gravar', { caminho: c, texto: ed.getModel()!.modified.getValue(), antes: null }))) === undefined)
      return;
    await tenta(pj(loja.projeto, 'escolher', { caminhos: [c] }));
    await recarregaGit();
    fechaAba(p.aba.id);
  };
  const decide = (sim: boolean) => {
    const x = perm();
    if (x) {
      fechaAba(p.aba.id);
      responde(x.t, x.e, sim);
    }
  };
  return (
    <div class="codigo">
      <div class="codigo-meio">
        <div class="barra-ed">
          <span class="mono cheio">{p.aba.caminho}</span>
          <span class="folga" />
          <Escolha
            nome="Como mostrar"
            opcoes={
              [
                ['lado', 'Lado a lado'],
                ['junto', 'Junto'],
              ] as const
            }
            valor={jeito()}
            muda={poeJeito}
          />
          <Show when={!p.aba.permissao && !emConflito()}>
            <Botao compacto onClick={() => abreArquivo(p.aba.caminho!)}>
              Editar
            </Botao>
          </Show>
          <Show when={perm()}>
            <Botao compacto onClick={() => decide(false)}>
              Recusar
            </Botao>
            <Botao compacto principal onClick={() => decide(true)}>
              Aceitar
            </Botao>
          </Show>
          <Show when={emConflito()}>
            <Botao compacto principal disabled={!!faltam().length} onClick={() => void resolve()}>
              Marcar como resolvido
            </Botao>
          </Show>
        </div>
        <Show when={emConflito()}>
          <div class="conflitos">
            <For each={faltam()} fallback={<span class="fraco">Sem conflitos. Confira o lado direito e marque como resolvido.</span>}>
              {(b, i) => (
                <div>
                  <span>
                    Conflito {i() + 1}, linha {b.de + 1}
                  </span>
                  <button type="button" class="elo" onClick={() => fica(b, 'meu')}>
                    Ficar com o meu
                  </button>
                  <button type="button" class="elo" onClick={() => fica(b, 'dele')}>
                    Ficar com o que chegou
                  </button>
                  <button type="button" class="elo" onClick={() => fica(b, 'dois')}>
                    Os dois
                  </button>
                </div>
              )}
            </For>
          </div>
        </Show>
        <Show when={nao()}>
          <div class="espera">{nao()}</div>
        </Show>
        <div class="monaco" ref={alvo} classList={{ some: !!nao() }} />
      </div>
    </div>
  );
}
