// Fila de atendimento: vem das issues do GitHub ou de um CSV do projeto. O agente rascunha; a pessoa envia.
import { createMemo, createResource, createSignal, For, Show } from 'solid-js';
import { falha, loja, pedeTexto, tenta } from './loja';
import { pj } from './ponte';
import { Botao, BotaoIcone, Escolha, pergunta, quanto, Texto } from './partes';
import { escolheGato } from './Conversa';
import { comoCsv } from './Tabela';
import { leCsv } from './csv';

type Caso = {
  id: string;
  quem: string;
  assunto: string;
  texto: string;
  quando?: number;
  antes: { quem: string; t: string }[];
  numero?: number;
};
const [rascunhos, poeRascunho] = createSignal<Record<string, string>>({}),
  [prontos, marca] = createSignal<Record<string, boolean>>({});
const ARQ = 'atendimento.csv',
  SAI = 'respostas.csv';
export default function Atende() {
  const github = () => loja.git[loja.projeto]?.origem?.includes('github.com'),
    [fonte, poeFonte] = createSignal<'csv' | 'github'>(github() ? 'github' : 'csv'),
    [vez, conta] = createSignal(0),
    [qual, vai] = createSignal(''),
    [escolhidos, escolhe] = createSignal<string[]>([]),
    [indo, anda] = createSignal<string[]>([]),
    k = (c: Caso) => `${loja.projeto}:${c.id}`;
  const [casos] = createResource(
    () => [loja.projeto, fonte(), vez()] as const,
    async ([p, f]): Promise<Caso[] | null> => {
      try {
        if (f === 'github')
          return (await pj(p, 'ghQuestoes', {})).map((q) => ({
            id: `#${q.number}`,
            numero: q.number,
            quem: q.author.login,
            assunto: q.title,
            texto: q.body,
            quando: +new Date(q.updatedAt) / 1000,
            antes: q.comments.map((c) => ({ quem: c.author.login, t: c.body })),
          }));
        const l = leCsv((await pj(p, 'ler', { caminho: ARQ })).texto ?? ''),
          c = l[0].map((x) => x.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')),
          i = (...n: string[]) => c.findIndex((x) => n.includes(x));
        const [a, b, d, e] = [
          i('id', 'numero', 'protocolo'),
          i('nome', 'cliente', 'quem'),
          i('assunto', 'titulo'),
          i('mensagem', 'texto', 'descricao'),
        ];
        return l
          .slice(1)
          .filter((r) => r.some(Boolean))
          .map((r, n) => ({ id: r[a] || String(n + 1), quem: r[b] ?? '', assunto: r[d] ?? '', texto: r[e] ?? '', antes: [] }));
      } catch (x) {
        if (f === 'github') falha(x);
        return null;
      }
    },
  );
  const fila = createMemo(() => (casos.latest ?? []).filter((c) => !prontos()[k(c)])),
    c = () => fila().find((x) => x.id === qual()) ?? fila()[0],
    texto = () => (c() ? (rascunhos()[k(c()!)] ?? '') : ''),
    escreve = (x: Caso, t: string) => poeRascunho((v) => ({ ...v, [k(x)]: t }));
  const pede = async (v: Caso[]) => {
    anda((x) => [...x, ...v.map((c) => c.id)]);
    try {
      const t = await pedeTexto(
        'Atendimento',
        'Responde pessoas com clareza e gentileza',
        escolheGato('triagem atendimento cliente'),
        v.length === 1 ? v[0].assunto.slice(0, 50) : `${v.length} respostas`,
        `Escreva a resposta de cada caso abaixo, no idioma de quem escreveu. Procure a resposta na documentacao e no codigo deste projeto antes. Nao invente prazo, valor ou promessa: se faltar algo, a resposta pede a informacao. Curta, gentil, sem assinatura.\n\nDevolva so as respostas, cada uma depois de uma linha "=== <id>".\n\n${v.map((c) => `=== ${c.id}\nDe: ${c.quem}\nAssunto: ${c.assunto}\n${c.texto}${c.antes.map((a) => `\n[${a.quem}] ${a.t}`).join('')}`).join('\n\n')}`,
      );
      const p = new Map<string, string>(
        (t as string)
          .split(/^=== /m)
          .slice(1)
          .map((b: string) => {
            const i = b.indexOf('\n');
            return [b.slice(0, i).trim(), b.slice(i + 1).trim()] as const;
          }),
      );
      if (!p.size && v.length === 1) p.set(v[0].id, t.trim());
      for (const c of v) if (p.get(c.id)) escreve(c, p.get(c.id)!);
    } catch (e) {
      falha(e);
    }
    anda((x) => x.filter((i) => !v.some((c) => c.id === i)));
  };
  const envia = async (v: Caso[], fecha: boolean) => {
    const vao = v.filter((x) => rascunhos()[k(x)]?.trim());
    if (!vao.length) return;
    if (
      fonte() === 'github' &&
      (await pergunta({
        titulo: vao.length === 1 ? `Responder ${vao[0].id} no GitHub?` : `Responder ${vao.length} casos no GitHub?`,
        texto: 'As respostas ficam públicas no repositório.',
        sim: 'Responder',
      })) === null
    )
      return;
    if (fonte() === 'github') {
      for (const x of vao)
        if (await tenta(pj(loja.projeto, 'ghResponder', { numero: x.numero!, texto: rascunhos()[k(x)], fechar: fecha }).then(() => true)))
          marca((m) => ({ ...m, [k(x)]: true }));
    } else {
      let velho: string[][] = [['id', 'nome', 'assunto', 'resposta']];
      try {
        velho = leCsv((await pj(loja.projeto, 'ler', { caminho: SAI })).texto ?? '');
      } catch {
        /* primeiro */
      }
      if (
        await tenta(
          pj(loja.projeto, 'gravar', {
            caminho: SAI,
            texto: comoCsv(velho[0], [...velho.slice(1), ...vao.map((x) => [x.id, x.quem, x.assunto, rascunhos()[k(x)]])]),
            antes: null,
          }),
        )
      )
        marca((m) => ({ ...m, ...Object.fromEntries(vao.map((x) => [k(x), true])) }));
    }
    escolhe([]);
  };
  const varios = () => fila().filter((x) => escolhidos().includes(x.id));
  return (
    <Show
      when={casos.latest !== null}
      fallback={
        <div class="espera">
          <p>Ponha um arquivo {ARQ} no projeto, com as colunas id, nome, assunto e mensagem.</p>
          <div class="acoes">
            <Botao
              principal
              onClick={() =>
                void tenta(pj(loja.projeto, 'gravar', { caminho: ARQ, texto: 'id,nome,assunto,mensagem\r\n', antes: null })).then(
                  async () => {
                    conta((n) => n + 1);
                    (await import('./abas')).abreArquivo(ARQ);
                  },
                )
              }
            >
              Criar o arquivo
            </Botao>
            <Show when={github()}>
              <Botao onClick={() => poeFonte('github')}>Usar issues do GitHub</Botao>
            </Show>
          </div>
        </div>
      }
    >
      <section class="pedidos">
        <div class="pedidos-lista">
          <div class="acoes">
            <Show when={github()} fallback={<h2>{fila().length} na fila</h2>}>
              <Escolha
                nome="De onde vem"
                opcoes={
                  [
                    ['github', 'Issues'],
                    ['csv', 'Arquivo'],
                  ] as const
                }
                valor={fonte()}
                muda={poeFonte}
              />
            </Show>
            <span class="folga" />
            <BotaoIcone n="recarrega" nome="Ler de novo" onClick={() => conta((n) => n + 1)} />
          </div>
          <Show when={varios().length > 1}>
            <div class="acoes">
              <Botao compacto disabled={!!indo().length} onClick={() => void pede(varios())}>
                Rascunhar {varios().length}
              </Botao>
              <Botao compacto principal disabled={!varios().some((x) => rascunhos()[k(x)])} onClick={() => void envia(varios(), false)}>
                Enviar prontas
              </Botao>
            </div>
          </Show>
          <For each={fila()} fallback={<p class="fraco">{casos.loading ? 'Lendo' : 'Fila vazia.'}</p>}>
            {(x) => (
              <div class="caso" classList={{ ligado: c()?.id === x.id }}>
                <input
                  type="checkbox"
                  aria-label={`Escolher ${x.assunto}`}
                  checked={escolhidos().includes(x.id)}
                  onChange={(e) => escolhe((v) => (e.currentTarget.checked ? [...v, x.id] : v.filter((i) => i !== x.id)))}
                />
                <button type="button" onClick={() => vai(x.id)}>
                  <span class="duas">{x.assunto}</span>
                  <span class="fraco sub">
                    {x.quem}
                    {x.quando ? `, ${quanto(x.quando)}` : ''}
                  </span>
                  <Show when={indo().includes(x.id) || rascunhos()[k(x)]}>
                    <span class="sub">{indo().includes(x.id) ? 'Escrevendo' : 'Resposta pronta'}</span>
                  </Show>
                </button>
              </div>
            )}
          </For>
        </div>
        <div class="pedidos-um">
          <Show when={c()}>
            {(x) => (
              <article class="pr">
                <header>
                  <h1>{x().assunto}</h1>
                  <p class="fraco sub">
                    {x().quem} {x().id}
                  </p>
                </header>
                <div class="pr-falas">
                  <div class="pr-fala">
                    <Texto t={x().texto} />
                  </div>
                  <For each={x().antes}>
                    {(a) => (
                      <div class="pr-fala">
                        <b class="sub">{a.quem}</b>
                        <Texto t={a.t} />
                      </div>
                    )}
                  </For>
                </div>
                <textarea
                  rows="9"
                  value={texto()}
                  onInput={(e) => escreve(x(), e.currentTarget.value)}
                  aria-label="Resposta"
                  placeholder="Resposta"
                />
                <div class="acoes">
                  <Botao principal disabled={!texto().trim()} onClick={() => void envia([x()], false)}>
                    {fonte() === 'github' ? 'Responder' : 'Marcar como respondido'}
                  </Botao>
                  <Botao disabled={indo().includes(x().id)} onClick={() => void pede([x()])}>
                    {indo().includes(x().id) ? 'Escrevendo' : texto() ? 'Escrever de novo' : 'Escrever com o agente'}
                  </Botao>
                  <Show when={fonte() === 'github'}>
                    <button type="button" class="leve" disabled={!texto().trim()} onClick={() => void envia([x()], true)}>
                      Responder e fechar
                    </button>
                  </Show>
                </div>
              </article>
            )}
          </Show>
        </div>
      </section>
    </Show>
  );
}
