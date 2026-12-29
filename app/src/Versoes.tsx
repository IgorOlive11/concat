// O painel de versoes: o que mudou, o que entra, salvar, branches, sincronizar, historico e o caminho ate o GitHub.
import { createEffect, createMemo, createResource, createSignal, For, on, Show } from 'solid-js';
import { abre, abreArquivo, abreFerramenta } from './abas';
import { falha, loja, mexida, recarregaGit, tenta } from './loja';
import { noGithub, abreFora, paginaDePedido, pj, type Mudanca, type Versao } from './ponte';
import { Botao, BotaoIcone, Icone, Menu, pergunta, quanto } from './partes';

const TIPO: Record<string, string> = {
  M: 'Mudou',
  A: 'Novo',
  D: 'Apagado',
  R: 'Renomeado',
  '?': 'Novo',
  U: 'Em conflito',
  C: 'Copiado',
  T: 'Mudou de tipo',
};
const MEIO: Record<string, string> = {
  merge: 'Juntando branches',
  rebase: 'Rebase',
  'cherry-pick': 'Trazendo uma versão',
  revert: 'Desfazendo uma versão',
};
const [mensagens, poeMensagem] = createSignal<Record<string, string>>({});

/** Desenho das linhas do historico: cada branch numa coluna, como um mapa de metro. */
type No = { v: Versao; col: number; de: (string | null)[]; para: (string | null)[] };
export const mapa = (vs: Versao[]): No[] => {
  let trilhos: (string | null)[] = [];
  return vs.map((v) => {
    let col = trilhos.indexOf(v.id);
    if (col < 0) {
      col = trilhos.indexOf(null);
      if (col < 0) col = trilhos.length;
      trilhos[col] = v.id;
    }
    const de = [...trilhos];
    trilhos = trilhos.map((t, i) => (t === v.id && i !== col ? null : t));
    trilhos[col] = v.pais[0] && !trilhos.some((t, i) => i !== col && t === v.pais[0]) ? v.pais[0] : v.pais[0] ? v.pais[0] : null;
    for (const p of v.pais.slice(1))
      if (!trilhos.includes(p)) {
        const l = trilhos.indexOf(null);
        if (l < 0) trilhos.push(p);
        else trilhos[l] = p;
      }
    while (trilhos.length && trilhos.at(-1) === null) trilhos.pop();
    return { v, col, de, para: [...trilhos] };
  });
};
const L = 14,
  H = 46;
function Trilho(p: { n: No; largura: number }) {
  const x = (i: number) => 9 + i * L;
  const linhas = () => {
    const r: { d: string; c: number }[] = [];
    p.n.de.forEach((t, i) => {
      if (!t) return;
      if (t === p.n.v.id) {
        if (i !== p.n.col) r.push({ d: `M${x(i)} 0C${x(i)} ${H / 2} ${x(p.n.col)} 6 ${x(p.n.col)} ${H / 2}`, c: i });
        else r.push({ d: `M${x(i)} 0V${H / 2}`, c: i });
      } else {
        const j = p.n.para[i] === t ? i : p.n.para.indexOf(t);
        if (j >= 0) r.push({ d: j === i ? `M${x(i)} 0V${H}` : `M${x(i)} 0C${x(i)} ${H * 0.7} ${x(j)} ${H * 0.3} ${x(j)} ${H}`, c: i });
      }
    });
    for (const q of p.n.v.pais) {
      const j = p.n.para[p.n.col] === q ? p.n.col : p.n.para.indexOf(q);
      if (j >= 0)
        r.push({
          d: j === p.n.col ? `M${x(j)} ${H / 2}V${H}` : `M${x(p.n.col)} ${H / 2}C${x(p.n.col)} ${H * 0.85} ${x(j)} ${H * 0.6} ${x(j)} ${H}`,
          c: j,
        });
    }
    return r;
  };
  return (
    <svg class="trilho" width={p.largura} height={H} aria-hidden="true">
      <For each={linhas()}>{(l) => <path d={l.d} class={`t${l.c % 4}`} />}</For>
      <circle
        cx={x(p.n.col)}
        cy={H / 2}
        r={p.n.v.pais.length > 1 ? 3.2 : 4.4}
        class={`t${p.n.col % 4}`}
        classList={{ cheio: p.n.v.pais.length < 2 }}
      />
    </svg>
  );
}

const marcas = (v: string[]) => v.filter((m) => !m.endsWith('/HEAD'));
const nomeMarca = (m: string) => m.replace('HEAD -> ', '').replace('tag: ', '');
export default function Versoes() {
  const g = () => loja.git[loja.projeto],
    ch = () => `${loja.projeto}:${g()?.branch}`,
    msg = () => mensagens()[ch()] ?? '',
    [indo, vai] = createSignal(''),
    [emenda, poeEmenda] = createSignal(false),
    [tudo, veTudo] = createSignal(false),
    [quantas, mais] = createSignal(60),
    [vez, conta] = createSignal(0),
    [dentro, abreVersao] = createSignal('');
  const prontas = createMemo(() => (g()?.mudancas ?? []).filter((m) => m.escolhido)),
    soltas = createMemo(() => (g()?.mudancas ?? []).filter((m) => !m.escolhido && m.tipo !== 'U')),
    brigas = createMemo(() => (g()?.mudancas ?? []).filter((m) => m.tipo === 'U'));
  const [historico] = createResource(
      () => (g()?.tem ? ([loja.projeto, quantas(), tudo(), vez()] as const) : null),
      ([p, n, t]) =>
        pj(p, 'historico', { quantas: n, pula: 0, arquivo: null, tudo: t }).catch((e) => {
          falha(e);
          return [] as Versao[];
        }),
    ),
    [ramos] = createResource(
      () => (g()?.tem ? ([loja.projeto, vez(), g()?.branch] as const) : null),
      ([p]) => pj(p, 'ramos', {}).catch(() => []),
    ),
    [guardados] = createResource(
      () => (g()?.tem ? ([loja.projeto, vez()] as const) : null),
      ([p]) => pj(p, 'guardados', {}).catch(() => []),
    );
  const [arquivos] = createResource(dentro, (v) => (v ? pj(loja.projeto, 'arquivosDa', { versao: v }).catch(() => []) : [])),
    [meu] = createResource(
      () => (noGithub(g()?.origem) && g()?.branch ? ([loja.projeto, g()!.branch, vez()] as const) : null),
      ([p, r]) => pj(p, 'ghDaBranch', { ramo: r }).catch(() => null),
    );
  createEffect(
    on(
      mexida,
      (m) => {
        if (m.projeto === loja.projeto && m.git) conta((n) => n + 1);
      },
      { defer: true },
    ),
  );
  createEffect(
    on(
      () => loja.projeto,
      () => {
        void recarregaGit();
        abreVersao('');
      },
    ),
  );
  const faz = async (nome: string, f: () => Promise<unknown>) => {
    vai(nome);
    const ok = (await tenta(f().then(() => true))) ?? false;
    await recarregaGit();
    conta((n) => n + 1);
    vai('');
    return ok;
  };
  const salva = async (depois?: 'enviar') => {
    if (!prontas().length && !emenda() && soltas().length)
      if (!(await faz('salvar', () => pj(loja.projeto, 'escolher', { caminhos: soltas().map((m) => m.caminho) })))) return;
    const q = await pj(loja.projeto, 'quem', {});
    if (!q.nome || !q.email) {
      const n = await pergunta({ titulo: 'Seu nome nas versões', campo: 'Nome', valor: q.nome ?? '', sim: 'Seguir' });
      if (!n) return;
      const e = await pergunta({ titulo: 'Seu e-mail nas versões', campo: 'E-mail', valor: q.email ?? '', sim: 'Salvar' });
      if (!e || !(await faz('salvar', () => pj(loja.projeto, 'sou', { nome: n, email: e })))) return;
    }
    if (await faz('salvar', () => pj(loja.projeto, 'salvar', { mensagem: msg(), emendar: emenda() }))) {
      poeMensagem((m) => ({ ...m, [ch()]: '' }));
      poeEmenda(false);
      if (depois) await sincroniza();
    }
  };
  /** Bitbucket e GitLab: o pedido se abre na pagina deles, ja com a branch escolhida. */
  const pagina = () => paginaDePedido(g()?.origem, g()?.branch ?? '');
  const sincroniza = () => faz('sincronizar', () => pj(loja.projeto, 'sincronizar', {}));
  const descarta = async (v: Mudanca[]) => {
    if (
      (await pergunta({
        titulo: v.length === 1 ? `Descartar o que mudou em ${v[0].caminho.split('/').at(-1)}?` : `Descartar ${v.length} mudanças?`,
        texto: 'Não dá para desfazer. Arquivo novo vai para a lixeira.',
        sim: 'Descartar',
      })) !== null
    )
      await faz('descartar', () => pj(loja.projeto, 'descartar', { caminhos: v.map((m) => m.caminho) }));
  };
  const publica = async () => {
    const n = await pergunta({
      titulo: 'Nome no GitHub',
      texto: 'O repositório nasce privado.',
      campo: 'Nome',
      valor: loja.estado.projetos
        .find((p) => p.id === loja.projeto)!
        .nome.toLowerCase()
        .normalize('NFD')
        .replace(/[^a-z0-9._-]+/g, '-'),
      sim: 'Publicar',
    });
    if (n) await faz('publicar', () => pj(loja.projeto, 'ghPublicar', { nome: n, privado: true }));
  };
  const novaBranch = async (de: string | null = null) => {
    const n = await pergunta({
      titulo: 'Nova branch',
      texto: de ? `A partir de ${de.slice(0, 7)}` : undefined,
      campo: 'Nome',
      sim: 'Criar',
    });
    if (n) await faz('ir', () => pj(loja.projeto, 'ir', { ramo: n.replace(/\s+/g, '-'), novo: true, de }));
  };
  const vaiRamo = (r: string) => void faz('ir', () => pj(loja.projeto, 'ir', { ramo: r, novo: false, de: null }));
  const cadaRamo = createMemo(() => {
    const v = ramos.latest ?? [],
      locais = new Set(v.filter((r) => !r.remoto).map((r) => r.nome));
    return v.filter((r) => !r.atual && !(r.remoto && locais.has(r.nome.replace(/^[^/]+\//, ''))));
  });
  const Linha = (x: { m: Mudanca }) => {
    const m = () => x.m,
      n = () => m().caminho.split('/');
    return (
      <div class="mudanca" classList={{ briga: m().tipo === 'U' }}>
        <button
          type="button"
          class="mudanca-nome"
          title={`${TIPO[m().tipo] ?? m().tipo}: ${m().caminho}`}
          onClick={() =>
            abre({
              tipo: 'mudanca',
              nome: n().at(-1)!,
              caminho: m().caminho,
              de: m().de,
              lado: m().tipo === 'U' ? 'conflito' : m().escolhido ? 'escolhido' : 'mudou',
            })
          }
        >
          <span class="letra" data-tipo={m().tipo}>
            {m().tipo === '?' ? 'N' : m().tipo}
          </span>
          <span class="cheio">{n().at(-1)}</span>
          <span class="fraco sub cheio">{n().slice(0, -1).join('/')}</span>
        </button>
        <span class="mudanca-faz">
          <Show when={m().tipo !== 'U'}>
            <Show when={!m().escolhido}>
              <BotaoIcone n="volta" nome="Descartar" onClick={() => void descarta([m()])} />
              <BotaoIcone
                n="mais"
                nome="Escolher"
                onClick={() => void faz('', () => pj(loja.projeto, 'escolher', { caminhos: [m().caminho] }))}
              />
            </Show>
            <Show when={m().escolhido}>
              <BotaoIcone
                n="fecha"
                nome="Tirar da escolha"
                onClick={() => void faz('', () => pj(loja.projeto, 'soltar', { caminhos: [m().caminho] }))}
              />
            </Show>
          </Show>
          <BotaoIcone n="arquivo" nome="Abrir arquivo" onClick={() => abreArquivo(m().caminho)} />
        </span>
      </div>
    );
  };
  const nos = createMemo(() => mapa(historico.latest ?? [])),
    larg = createMemo(() => 12 + Math.max(1, ...nos().map((n) => Math.max(n.de.length, n.para.length))) * L);
  const acoes = (v: Versao) => [
    {
      nome: 'Ver no GitHub',
      desligado: !noGithub(g()?.origem),
      faz: () => void abreFora(`${noGithub(g()!.origem)}/commit/${v.id}`),
    },
    { nome: 'Nova branch daqui', faz: () => void novaBranch(v.id) },
    { nome: 'Trazer para esta branch', faz: () => void faz('trazer', () => pj(loja.projeto, 'trazer', { versao: v.id })) },
    { nome: 'Desfazer só esta', faz: () => void faz('reverter', () => pj(loja.projeto, 'reverter', { versao: v.id })) },
    {
      nome: 'Voltar o projeto para esta',
      faz: async () => {
        if (
          (await pergunta({
            titulo: 'Voltar o projeto para esta versão?',
            texto: 'Vira uma versão nova. Nada do histórico some.',
            sim: 'Voltar',
          })) !== null
        )
          await faz('voltar', () => pj(loja.projeto, 'voltar', { versao: v.id, arquivo: null }));
      },
    },
    { nome: 'Copiar código', faz: () => void navigator.clipboard.writeText(v.id) },
  ];
  return (
    <Show when={g()} fallback={<div class="espera">Lendo</div>}>
      <Show
        when={g()!.tem}
        fallback={
          <div class="espera">
            <p>Esta pasta ainda não guarda versões.</p>
            <Botao principal onClick={() => void faz('comecar', () => pj(loja.projeto, 'comecar', {}))}>
              Começar a guardar
            </Botao>
          </div>
        }
      >
        <section class="versoes">
          <div class="versoes-mudou">
            <div class="versoes-topo">
              <Menu
                nome="Trocar de branch"
                classe="ramo"
                itens={[
                  ...cadaRamo()
                    .slice(0, 14)
                    .map((r) => ({ nome: r.nome, faz: () => vaiRamo(r.nome) })),
                  { nome: 'Nova branch', faz: () => void novaBranch() },
                ]}
              >
                <Icone n="versoes" />
                <span class="cheio">{g()!.solta ? 'Fora de uma branch' : g()!.branch}</span>
                <Icone n="baixo" t={13} />
              </Menu>
              <Show
                when={g()!.origem}
                fallback={
                  <Botao compacto disabled={!!indo()} onClick={() => void publica()}>
                    Publicar no GitHub
                  </Botao>
                }
              >
                <button
                  type="button"
                  class="leve sincroniza"
                  disabled={!!indo()}
                  aria-label={`Sincronizar: ${g()!.atras} para puxar, ${g()!.naFrente} para enviar`}
                  title="Sincronizar"
                  onClick={() => void sincroniza()}
                >
                  <span class="icone" classList={{ girando: indo() === 'sincronizar' }}>
                    <Icone n="recarrega" />
                  </span>
                  <Show when={g()!.atras}>
                    <span class="num">{g()!.atras}↓</span>
                  </Show>
                  <Show when={g()!.naFrente}>
                    <span class="num">{g()!.naFrente}↑</span>
                  </Show>
                </button>
              </Show>
              <Show when={(g()!.remotos?.length ?? 0) > 1}>
                <Menu
                  nome="Para onde enviar"
                  classe="ramo"
                  itens={g()!.remotos.map((r) => ({
                    nome: `${r.nome}: ${r.url.replace(/^\w+:\/\/|^git@|\.git$/g, '')}`,
                    certo: r.nome === g()!.remoto,
                    faz: () => void faz('para', () => pj(loja.projeto, 'enviarPara', { remoto: r.nome })),
                  }))}
                >
                  <Icone n="envia" />
                  <span class="cheio">{g()!.remoto}</span>
                  <Icone n="baixo" t={13} />
                </Menu>
              </Show>
              <Menu
                nome="Mais ações do Git"
                itens={[
                  { nome: 'Buscar novidades', faz: () => void faz('buscar', () => pj(loja.projeto, 'buscarRemoto', {})) },
                  { nome: 'Só puxar', faz: () => void faz('puxar', () => pj(loja.projeto, 'puxar', {})) },
                  { nome: 'Só enviar', faz: () => void faz('enviar', () => pj(loja.projeto, 'enviar', {})) },
                  {
                    nome: 'Guardar mudanças para depois',
                    desligado: !g()!.mudancas.length,
                    faz: async () => {
                      const n = await pergunta({ titulo: 'Guardar para depois', campo: 'Nome', valor: g()!.branch, sim: 'Guardar' });
                      if (n) await faz('guardar', () => pj(loja.projeto, 'guardar', { nome: n }));
                    },
                  },
                  ...(guardados.latest ?? []).slice(0, 5).map((n, i) => ({
                    nome: `Recuperar “${n}”`,
                    faz: () => void faz('recuperar', () => pj(loja.projeto, 'recuperar', { qual: i })),
                  })),
                  {
                    nome: 'Desfazer a última versão',
                    faz: async () => {
                      if (
                        (await pergunta({
                          titulo: 'Desfazer a última versão?',
                          texto: 'O que ela mudou continua nos arquivos.',
                          sim: 'Desfazer',
                        })) !== null
                      )
                        await faz('desfazer', () => pj(loja.projeto, 'desfazerUltima', {}));
                    },
                  },
                  {
                    nome: 'Renomear branch',
                    faz: async () => {
                      const n = await pergunta({ titulo: 'Nome da branch', campo: 'Nome', valor: g()!.branch, sim: 'Renomear' });
                      if (n) await faz('ramo', () => pj(loja.projeto, 'renomearRamo', { nome: n }));
                    },
                  },
                  {
                    nome: 'Juntar outra branch nesta',
                    faz: async () => {
                      const n = await pergunta({ titulo: `Juntar em ${g()!.branch}`, campo: 'Branch', sim: 'Juntar' });
                      if (n) await faz('juntar', () => pj(loja.projeto, 'juntar', { ramo: n }));
                    },
                  },
                  {
                    nome: 'Apagar uma branch',
                    quente: true,
                    faz: async () => {
                      const n = await pergunta({ titulo: 'Apagar branch', campo: 'Branch', sim: 'Apagar' });
                      if (n) await faz('tirar', () => pj(loja.projeto, 'tirarRamo', { ramo: n, forcar: false }));
                    },
                  },
                ]}
              />
            </div>
            <Show when={g()!.noMeio}>
              <div class="faixa-aviso">
                <span>{MEIO[g()!.noMeio!]} pela metade</span>
                <Botao
                  compacto
                  disabled={!!brigas().length}
                  onClick={() => void faz('terminar', () => pj(loja.projeto, 'terminar', { desistir: false }))}
                >
                  Terminar
                </Botao>
                <button
                  type="button"
                  class="elo"
                  onClick={() => void faz('terminar', () => pj(loja.projeto, 'terminar', { desistir: true }))}
                >
                  Desistir
                </button>
              </div>
            </Show>
            <form
              class="salvar"
              onSubmit={(e) => {
                e.preventDefault();
                void salva();
              }}
            >
              <textarea
                rows="2"
                value={msg()}
                onInput={(e) => {
                  const v = e.currentTarget.value;
                  poeMensagem((m) => ({ ...m, [ch()]: v }));
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                    e.preventDefault();
                    void salva();
                  }
                }}
                aria-label="O que mudou"
                placeholder="O que mudou"
              />
              <div class="acoes">
                <button class="principal" disabled={!!indo() || (!emenda() && (!msg().trim() || !(prontas().length || soltas().length)))}>
                  {emenda()
                    ? 'Corrigir a última'
                    : prontas().length
                      ? `Salvar ${prontas().length} ${prontas().length === 1 ? 'arquivo' : 'arquivos'}`
                      : 'Salvar versão'}
                </button>
                <Show when={g()!.origem}>
                  <Botao disabled={!!indo() || !msg().trim()} onClick={() => void salva('enviar')}>
                    Salvar e enviar
                  </Botao>
                </Show>
                <Menu
                  nome="Mais jeitos de salvar"
                  itens={[{ nome: emenda() ? 'Versão nova' : 'Corrigir a última versão', faz: () => poeEmenda(!emenda()) }]}
                />
              </div>
            </form>
            <div class="mudancas">
              <Show when={brigas().length}>
                <h2>Em conflito</h2>
                <For each={brigas()}>{(m) => <Linha m={m} />}</For>
              </Show>
              <Show when={prontas().length}>
                <h2>
                  Entram na versão{' '}
                  <button
                    type="button"
                    class="elo sub"
                    onClick={() => void faz('', () => pj(loja.projeto, 'soltar', { caminhos: prontas().map((m) => m.caminho) }))}
                  >
                    Tirar todas
                  </button>
                </h2>
                <For each={prontas()}>{(m) => <Linha m={m} />}</For>
              </Show>
              <Show when={soltas().length}>
                <h2>
                  Mudou{' '}
                  <button
                    type="button"
                    class="elo sub"
                    onClick={() => void faz('', () => pj(loja.projeto, 'escolher', { caminhos: soltas().map((m) => m.caminho) }))}
                  >
                    Escolher todas
                  </button>
                  <button type="button" class="elo sub" onClick={() => void descarta(soltas())}>
                    Descartar
                  </button>
                </h2>
                <For each={soltas()}>{(m) => <Linha m={m} />}</For>
              </Show>
              <Show when={!g()!.mudancas.length}>
                <p class="fraco">Nada mudou desde a última versão.</p>
              </Show>
            </div>
            <Show
              when={meu()}
              fallback={
                <Show when={(noGithub(g()!.origem) || pagina()) && !['main', 'master'].includes(g()!.branch) && !g()!.solta}>
                  <button type="button" class="pr-branch" onClick={() => (pagina() ? void abreFora(pagina()!) : abreFerramenta('pedidos'))}>
                    <Icone n="pedido" />
                    Abrir pull request desta branch
                  </button>
                </Show>
              }
            >
              {(p) => (
                <button type="button" class="pr-branch" onClick={() => abreFerramenta('pedidos')}>
                  <Icone n="pedido" />
                  <span class="cheio">
                    #{p().number} {p().title}
                  </span>
                </button>
              )}
            </Show>
          </div>
          <div class="historico">
            <div class="historico-cab">
              <h2>Histórico</h2>
              <span class="folga" />
              <button type="button" class="leve" aria-pressed={tudo()} onClick={() => veTudo(!tudo())}>
                Todas as branches
              </button>
            </div>
            <div class="historico-lista">
              <For each={nos()} fallback={<p class="fraco">Nenhuma versão ainda.</p>}>
                {(n) => (
                  <>
                    <div class="versao" classList={{ aberta: dentro() === n.v.id }}>
                      <Trilho n={n} largura={larg()} />
                      <button
                        type="button"
                        class="versao-nome"
                        aria-expanded={dentro() === n.v.id}
                        onClick={() => abreVersao(dentro() === n.v.id ? '' : n.v.id)}
                      >
                        <span class="cheio">{n.v.titulo}</span>
                        <span class="fraco sub cheio">
                          {n.v.autor}, {quanto(n.v.quando)}
                        </span>
                      </button>
                      <For each={marcas(n.v.marcas).slice(0, 1)}>
                        {(m) => (
                          <span class="marca-ramo" classList={{ atual: m.startsWith('HEAD') }} title={nomeMarca(m)}>
                            {nomeMarca(m)}
                          </span>
                        )}
                      </For>
                      <Show when={marcas(n.v.marcas).length > 1}>
                        <span class="fraco sub num" title={marcas(n.v.marcas).slice(1).map(nomeMarca).join('\n')}>
                          +{marcas(n.v.marcas).length - 1}
                        </span>
                      </Show>
                      <Menu nome="Ações da versão" itens={acoes(n.v)} />
                    </div>
                    <Show when={dentro() === n.v.id}>
                      <div class="versao-dentro">
                        <Show when={n.v.corpo}>
                          <p>{n.v.corpo}</p>
                        </Show>
                        <For each={arquivos()}>
                          {(a) => (
                            <div class="mudanca">
                              <button
                                type="button"
                                class="mudanca-nome"
                                onClick={() =>
                                  abre({ tipo: 'mudanca', nome: a.caminho.split('/').at(-1)!, caminho: a.caminho, de: a.de, lado: n.v.id })
                                }
                              >
                                <span class="letra" data-tipo={a.tipo}>
                                  {a.tipo}
                                </span>
                                <span class="cheio">{a.caminho}</span>
                              </button>
                              <BotaoIcone
                                n="volta"
                                nome="Voltar só este arquivo"
                                onClick={() => void faz('voltar', () => pj(loja.projeto, 'voltar', { versao: n.v.id, arquivo: a.caminho }))}
                              />
                            </div>
                          )}
                        </For>
                      </div>
                    </Show>
                  </>
                )}
              </For>
              <Show when={(historico.latest?.length ?? 0) >= quantas()}>
                <button type="button" class="leve" onClick={() => mais((n) => n + 100)}>
                  Mais antigas
                </button>
              </Show>
            </div>
          </div>
        </section>
      </Show>
    </Show>
  );
}
