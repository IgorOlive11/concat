import { createEffect, createResource, createSignal, For, Show } from 'solid-js';
import { coresFundo, CORES, paleta, PRONTOS } from '../../tema/nucleo.js';
import { FUNDOS, vesteAmostras } from '../../tema/fundo.js';
import { abreTela, acentua, gosto, loja, mudaGosto, tema, veste } from './loja';
import { modo, passo, procura } from './novidade';
import { abreFora, pede, type Tema } from './ponte';
import { Botao, calmo, Escolha, Interruptor, Menu, pergunta } from './partes';

declare module 'solid-js' {
  namespace JSX {
    interface IntrinsicElements {
      'fundo-amostra': { 'attr:nome': string; 'aria-hidden'?: 'true' };
    }
  }
}

export default function Personalizar() {
  const [versao] = createResource(() => pede<string>('versao_do_app').catch(() => ''));
  const [vendo, ve] = createSignal('');
  const meus = () => gosto().temas ?? [];
  const guarda = async () => {
    const name = await pergunta({ titulo: 'Nome do tema', campo: 'Nome', sim: 'Salvar' });
    if (!name) return;
    const novo = { ...tema(), name };
    veste(novo);
    await mudaGosto({ temas: [...meus().filter((t) => t.name !== name), novo] });
  };
  const atualiza = async () => {
    ve('Procurando');
    try {
      ve((await procura()) ? '' : 'Tudo em dia');
    } catch (e) {
      ve(acentua(String(e)));
    }
  };
  const muda = (o: Partial<Tema>) => veste({ ...tema(), name: '', ...o });
  createEffect(() => vesteAmostras(coresFundo(tema(), 0.9), !calmo));

  return (
    <section class="projeto">
      <div class="cabecalho-tela">
        <h1>Personalizar</h1>
        <div class="acoes">
          <Botao onClick={() => abreTela('gatos')}>Gatos</Botao>
          <Botao principal onClick={() => void guarda()}>
            Salvar tema
          </Botao>
        </div>
      </div>
      <div class="quadros" role="group" aria-label="Tema">
        <For each={[...(PRONTOS as Tema[]), ...meus()]}>
          {(m) => {
            const q = paleta(m);
            return (
              <button
                type="button"
                class="quadro"
                aria-pressed={tema().name === m.name}
                onClick={() => veste(meus().includes(m) ? { ...m } : { ...m, fundo: tema().fundo, letra: tema().letra })}
              >
                <svg data-amostra-tema viewBox="0 0 160 96" aria-hidden="true">
                  <path d="M0 0H160V96H0Z" fill={q.bg} />
                  <path d="M0 50C40 36 62 60 92 52S140 28 160 34V96H0Z" fill={m.cor} opacity=".36" />
                  <path d="M60 96C92 86 112 58 160 56V96Z" fill={m.c2} opacity=".62" />
                  <path d="M0 0H42V96H0Z" fill={q.cd} />
                  <path d="M9 16H32V21H9Z" fill={q.t2} />
                  <path d="M9 29H32V41H9Z" fill={m.cor} />
                </svg>
                <span>{m.name}</span>
              </button>
            );
          }}
        </For>
      </div>

      <div class="painel">
        <h2>Fundo</h2>
        <div class="quadros" role="group" aria-label="Fundo">
          <For each={[...Object.keys(FUNDOS), 'Liso']}>
            {(n) => (
              <button type="button" class="quadro" aria-pressed={tema().fundo === n} onClick={() => muda({ fundo: n })}>
                <fundo-amostra attr:nome={n} aria-hidden="true" />
                <span>{n}</span>
              </button>
            )}
          </For>
        </div>
      </div>

      <div class="painel linhas">
        <div class="linha">
          <span>Modo</span>
          <Escolha
            nome="Modo"
            opcoes={
              [
                ['Escuro', 'Escuro'],
                ['Claro', 'Claro'],
              ] as const
            }
            valor={tema().modo}
            muda={(modo) => muda({ modo })}
          />
        </div>
        <div class="linha">
          <span>Cor</span>
          <span class="cores" role="group" aria-label="Cor">
            <For each={CORES}>
              {([n, c]) => (
                <button type="button" aria-label={n} title={n} aria-pressed={tema().cor === c} onClick={() => muda({ cor: c })}>
                  <span style={{ background: c }} />
                </button>
              )}
            </For>
          </span>
        </div>
        <div class="linha">
          <span>Letra</span>
          <Escolha
            nome="Letra"
            opcoes={
              [
                ['Archivo', 'Archivo'],
                ['Geist', 'Geist'],
                ['IBM Plex Sans', 'Plex'],
              ] as const
            }
            valor={(tema().letra ?? 'Archivo') as 'Archivo'}
            muda={(letra) => muda({ letra })}
          />
        </div>
        <div class="linha">
          <span>Gatos</span>
          <Escolha
            nome="Gatos"
            opcoes={
              [
                ['Cor', 'Em cor'],
                ['Cinza', 'Em cinza'],
              ] as const
            }
            valor={tema().gatos as 'Cor' | 'Cinza'}
            muda={(gatos) => muda({ gatos })}
          />
        </div>
        <label class="linha">
          <span>Transparência</span>
          <span class="faixa-wrap">
            <input
              type="range"
              min="0"
              max="100"
              step="5"
              value={tema().transp}
              onChange={(e) => muda({ transp: +e.currentTarget.value })}
            />
            <span class="num">{tema().transp} %</span>
          </span>
        </label>
      </div>

      <div class="painel linhas">
        <Show when={meus().length}>
          <div class="linha">
            <span>Meus temas</span>
            <Menu
              nome="Apagar tema"
              classe="comum compacto"
              itens={meus().map((t) => ({ nome: t.name, faz: () => void mudaGosto({ temas: meus().filter((x) => x.name !== t.name) }) }))}
            >
              Apagar
            </Menu>
          </div>
        </Show>
        <Interruptor
          texto="Avisar quando um agente terminar ou precisar de você"
          ligado={!gosto().semAviso}
          muda={(v) => void mudaGosto({ semAviso: !v })}
        />
        <label class="linha">
          <span>Atalho para anotar</span>
          <input
            class="atalho"
            readonly
            value={gosto().atalho ?? 'Ctrl+Alt+Space'}
            onKeyDown={(e) => {
              if (e.key === 'Tab') return;
              e.preventDefault();
              if (['Control', 'Alt', 'Shift', 'Meta'].includes(e.key)) return;
              if (e.key === 'Backspace') return void mudaGosto({ atalho: '' });
              if (!(e.ctrlKey || e.altKey || e.metaKey)) return;
              const nome = e.code.replace(/^Key|^Digit/, '');
              void mudaGosto({
                atalho: [e.ctrlKey && 'Ctrl', e.metaKey && 'Super', e.altKey && 'Alt', e.shiftKey && 'Shift', nome]
                  .filter(Boolean)
                  .join('+'),
              });
            }}
          />
        </label>
        <div class="linha">
          <span>Atualizações</span>
          <Escolha
            nome="Atualizações"
            opcoes={
              [
                ['sozinho', 'Automáticas'],
                ['avisa', 'Só avisar'],
                ['nunca', 'Desligadas'],
              ] as const
            }
            valor={modo()}
            muda={(m) => void mudaGosto({ atualiza: m })}
          />
        </div>
        <div class="linha">
          <span>Concat {versao()}</span>
          <span class="acoes">
            <span class="fraco sub" role="status">
              {vendo()}
            </span>
            <Show when={loja.nova}>
              {(n) => (
                <button
                  type="button"
                  class="leve"
                  onClick={() => void abreFora(`https://github.com/IgorOlive11/concat/releases/tag/v${n().versao}`)}
                >
                  O que mudou na {n().versao}
                </button>
              )}
            </Show>
            <Show
              when={passo()}
              fallback={
                <Botao compacto disabled={vendo() === 'Procurando'} onClick={() => void atualiza()}>
                  Procurar atualização
                </Botao>
              }
            >
              {(p) => (
                <Botao compacto disabled={!p().faz} onClick={() => p().faz?.()}>
                  {p().nome}
                </Botao>
              )}
            </Show>
          </span>
        </div>
      </div>
    </section>
  );
}
