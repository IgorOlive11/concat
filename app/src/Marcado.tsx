// Markdown so para ler: resposta do agente, pull request, issue. O texto nunca vira HTML; cada trecho vira uma peca.
import { createMemo, For, Match, Show, Switch, type JSX } from 'solid-js';
import { lexer, type Token, type Tokens } from 'marked';
import { abreArquivo } from './abas';
import { abreFora } from './ponte';
import { BotaoIcone } from './partes';

const DESFAZ: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&nbsp;': ' ' };
const claro = (t: string) => t.replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (x) => DESFAZ[x]);
/** Caminho de arquivo escrito no meio do texto, com linha ou sem. */
const ARQUIVO = /^((?:\.{0,2}\/)?(?:[\w@.-]+\/)*[\w@.-]+\.[a-z]\w{0,7})(?::(\d+))?$/i;
const vaiArquivo = (c: string, linha?: string) => abreArquivo(c.replace(/^\.\//, ''), linha ? +linha : undefined);

function Elo(p: { href: string; children: JSX.Element }) {
  const m = () => p.href.match(ARQUIVO);
  return (
    <Show when={/^https?:\/\//.test(p.href) || m()} fallback={<span>{p.children}</span>}>
      <button
        type="button"
        class="elo"
        title={p.href}
        onClick={() => (/^https?:/.test(p.href) ? void abreFora(p.href) : vaiArquivo(m()![1], m()![2]))}
      >
        {p.children}
      </button>
    </Show>
  );
}
function Dentro(p: { t?: Token[] }) {
  return (
    <For each={p.t}>
      {(t) => (
        <Switch
          fallback={
            <Show when={'tokens' in t && t.tokens} fallback={claro(t.type === 'html' ? '' : ((t as Tokens.Text).text ?? t.raw))}>
              {(x) => <Dentro t={x()} />}
            </Show>
          }
        >
          <Match when={t.type === 'strong'}>
            <strong>
              <Dentro t={(t as Tokens.Strong).tokens} />
            </strong>
          </Match>
          <Match when={t.type === 'em'}>
            <em>
              <Dentro t={(t as Tokens.Em).tokens} />
            </em>
          </Match>
          <Match when={t.type === 'del'}>
            <del>
              <Dentro t={(t as Tokens.Del).tokens} />
            </del>
          </Match>
          <Match when={t.type === 'codespan'}>
            <Show when={claro((t as Tokens.Codespan).text).match(ARQUIVO)} fallback={<code>{claro((t as Tokens.Codespan).text)}</code>}>
              {(m) => (
                <button type="button" class="elo mono" onClick={() => vaiArquivo(m()[1], m()[2])}>
                  {m()[0]}
                </button>
              )}
            </Show>
          </Match>
          <Match when={t.type === 'link'}>
            <Elo href={(t as Tokens.Link).href}>
              <Dentro t={(t as Tokens.Link).tokens} />
            </Elo>
          </Match>
          <Match when={t.type === 'image'}>
            <Elo href={(t as Tokens.Image).href}>{claro((t as Tokens.Image).text || 'Imagem')}</Elo>
          </Match>
          <Match when={t.type === 'br'}>
            <br />
          </Match>
        </Switch>
      )}
    </For>
  );
}
/** O texto de um pedaco de HTML. Quem le e o navegador, numa pagina solta que nao roda nem carrega nada. */
const soTexto = (h: string) => {
  const d = new DOMParser().parseFromString(h, 'text/html');
  for (const x of d.querySelectorAll('script, style')) x.remove();
  return d.body.textContent ?? '';
};
function Blocos(p: { t: Token[] }) {
  return (
    <For each={p.t.filter((t) => t.type !== 'space' && t.type !== 'def')}>
      {(t) => (
        <Switch
          fallback={
            <Show when={t.type !== 'html' || soTexto(t.raw).trim()}>
              <p>
                <Show when={(t as Tokens.Paragraph).tokens} fallback={claro(soTexto(t.raw))}>
                  <Dentro t={(t as Tokens.Paragraph).tokens} />
                </Show>
              </p>
            </Show>
          }
        >
          <Match when={t.type === 'heading'}>
            <h3>
              <Dentro t={(t as Tokens.Heading).tokens} />
            </h3>
          </Match>
          <Match when={t.type === 'code'}>
            <div class="bloco-cod">
              <pre tabindex="0">{(t as Tokens.Code).text}</pre>
              <BotaoIcone n="frente" nome="Copiar" onClick={() => void navigator.clipboard.writeText((t as Tokens.Code).text)} />
            </div>
          </Match>
          <Match when={t.type === 'blockquote'}>
            <blockquote>
              <Blocos t={(t as Tokens.Blockquote).tokens} />
            </blockquote>
          </Match>
          <Match when={t.type === 'hr'}>
            <hr />
          </Match>
          <Match when={t.type === 'list'}>
            <Lista l={t as Tokens.List} />
          </Match>
          <Match when={t.type === 'table'}>
            <div class="tabela-md">
              <table>
                <thead>
                  <tr>
                    <For each={(t as Tokens.Table).header}>
                      {(c) => (
                        <th style={{ 'text-align': c.align ?? 'left' }}>
                          <Dentro t={c.tokens} />
                        </th>
                      )}
                    </For>
                  </tr>
                </thead>
                <tbody>
                  <For each={(t as Tokens.Table).rows}>
                    {(r) => (
                      <tr>
                        <For each={r}>
                          {(c) => (
                            <td style={{ 'text-align': c.align ?? 'left' }}>
                              <Dentro t={c.tokens} />
                            </td>
                          )}
                        </For>
                      </tr>
                    )}
                  </For>
                </tbody>
              </table>
            </div>
          </Match>
        </Switch>
      )}
    </For>
  );
}
function Lista(p: { l: Tokens.List }) {
  const itens = () => (
    <For each={p.l.items}>
      {(i) => (
        <li classList={{ marcavel: i.task }}>
          <Show when={i.task}>
            <span class="marquinha" classList={{ feita: !!i.checked }} role="img" aria-label={i.checked ? 'Feita' : 'Por fazer'} />
          </Show>
          <Show
            when={p.l.loose}
            fallback={
              <For each={i.tokens}>{(t) => (t.type === 'text' ? <Dentro t={(t as Tokens.Text).tokens ?? [t]} /> : <Blocos t={[t]} />)}</For>
            }
          >
            <Blocos t={i.tokens} />
          </Show>
        </li>
      )}
    </For>
  );
  return (
    <Show when={p.l.ordered} fallback={<ul>{itens()}</ul>}>
      <ol start={+(p.l.start || 1)}>{itens()}</ol>
    </Show>
  );
}
export function Marcado(p: { t: string }) {
  const blocos = createMemo(() => lexer(p.t, { gfm: true, breaks: true }));
  return (
    <div class="marcado">
      <Blocos t={blocos()} />
    </div>
  );
}
