// O meio da tela: cada aba abre a ferramenta certa para o que ela mostra. Nada pesado carrega antes de ser aberto.
import { createMemo, createSignal, For, lazy, Match, Show, Suspense, Switch } from 'solid-js';
import { chaveSujo, mudaAba, sujos, type Aba } from './abas';
import { comoAbre, FERRAMENTA, jeitos, lembraComo, nomeVisivel, padraoDe, recarrega, tipo, tipoMime, Vaga, type Como } from './abrir';
import { comandos } from './comandos';
import { juntaNaMensagem, lugar, tenta } from './loja';
import { BotaoIcone, Icone, Menu, type ItemMenu } from './partes';
import { abreNoSistema, mostraNaPasta } from './ponte';

const Codigo = lazy(() => import('./codigo/Codigo')),
  Mudanca = lazy(() => import('./codigo/Mudanca')),
  Busca = lazy(() => import('./codigo/Busca')),
  Versoes = lazy(() => import('./Versoes')),
  Pedidos = lazy(() => import('./Pedidos')),
  Provas = lazy(() => import('./Provas')),
  Navegador = lazy(() => import('./Navegador')),
  Banco = lazy(() => import('./Banco')),
  Comparar = lazy(() => import('./Comparar')),
  Publicar = lazy(() => import('./Publicar'));
const Planilha = lazy(() => import('./editores/Planilha')),
  Documento = lazy(() => import('./editores/Documento')),
  Papel = lazy(() => import('./editores/Papel')),
  Slides = lazy(() => import('./editores/Slides')),
  Imagem = lazy(() => import('./editores/Imagem')),
  Video = lazy(() => import('./editores/Video')),
  Pdf = lazy(() => import('./editores/Pdf')),
  Ver = lazy(() => import('./editores/Ver'));

/** Reabre so este arquivo com outra ferramenta. O que ainda nao foi gravado e gravado antes, para as duas verem o mesmo. */
export const abreCom = async (a: Aba, como: Como) => {
  if (como === 'outro') return abreNoSistema(`${lugar().pasta}/${a.caminho}`);
  if (sujos[chaveSujo(a.caminho!)]) comandos.salvar?.();
  mudaAba(a.id, { como, lado: undefined });
};
/** O arquivo abre sozinho no editor certo; trocar e excecao, e mora no menu. */
export const reabreCom = (a: Aba): ItemMenu[] => {
  const t = comoAbre(a),
    j = jeitos(a.caminho!),
    v = [...new Set<Como>([...j, ...(lugar().maquina ? [] : (['outro'] as const))])].filter((x) => x !== 'outro' || !lugar().maquina);
  return [
    { nome: 'Reabrir com', titulo: true, faz: () => {} },
    ...v.map((x) => ({
      nome: FERRAMENTA[x][0],
      icone: FERRAMENTA[x][1],
      certo: x === 'outro' ? undefined : x === t,
      faz: () => void abreCom(a, x),
    })),
    t !== padraoDe(a.caminho!) && {
      nome: `Abrir ${tipo(a.caminho!)} sempre assim`,
      icone: 'alfinete' as const,
      faz: () => lembraComo(a.caminho!, t),
    },
  ];
};
export default function Centro(p: { aba: Aba }) {
  const t = createMemo(() => (p.aba.tipo === 'arquivo' ? comoAbre(p.aba) : p.aba.tipo)),
    c = createMemo(() => p.aba.caminho ?? ''),
    partes = createMemo(() => nomeVisivel(c()).split('/')),
    [vaga, poeVaga] = createSignal<HTMLElement | null>(null),
    [mais, poeMais] = createSignal<(() => ItemMenu[]) | null>(null),
    /** Texto que tambem tem cara: um clique vai de um para o outro. */
    outra = createMemo<Como | undefined>(() => {
      const j = p.aba.tipo === 'arquivo' ? jeitos(c()) : [];
      if (!j.includes('codigo') || j.length < 2 || /\.json$/i.test(c())) return;
      return t() === 'codigo' ? j[0] : 'codigo';
    }),
    // O editor que troca de arquivo sozinho (foto que vira PSD) nao pode remontar no meio do trabalho.
    e = (n: string) => t() === n && (p.aba.nasceu ?? c());
  return (
    <Vaga.Provider value={{ onde: vaga, mais: (f) => poeMais(() => f) }}>
      <Show when={p.aba.tipo === 'arquivo'}>
        <div class="abre-com">
          <span class="trilha" title={c()}>
            <For each={partes().slice(0, -1)}>
              {(x) => (
                <>
                  <span class="cheio">{x}</span>
                  <Icone n="lado" t={12} />
                </>
              )}
            </For>
            <strong class="cheio">{partes().at(-1)}</strong>
          </span>
          <span class="abre-vaga" ref={poeVaga} />
          <Show when={t() === 'pagina'}>
            <BotaoIcone n="recarrega" nome="Recarregar" onClick={() => recarrega((n) => n + 1)} />
          </Show>
          <Show when={outra()} keyed>
            {(x) => (
              <BotaoIcone
                n={FERRAMENTA[x][1]}
                nome={x === 'codigo' ? 'Ver o código' : `Ver como ${FERRAMENTA[x][0].toLowerCase()}`}
                onClick={() => void abreCom(p.aba, x)}
              />
            )}
          </Show>
          <Menu
            nome="Mais deste arquivo"
            itens={[
              ...(mais()?.() ?? []),
              ...reabreCom(p.aba),
              { nome: 'Arquivo', titulo: true, faz: () => {} },
              {
                nome: 'Juntar à mensagem',
                icone: 'conversa',
                faz: () => juntaNaMensagem({ nome: c().split('/').at(-1)!, caminho: `${lugar().pasta}/${c()}`, tipo: tipoMime(c()) }),
              },
              { nome: 'Copiar caminho', icone: 'frente', faz: () => void navigator.clipboard.writeText(c()) },
              !lugar().maquina && {
                nome: 'Mostrar na pasta',
                icone: 'externo',
                faz: () => void tenta(mostraNaPasta(`${lugar().pasta}/${c()}`)),
              },
            ]}
          />
        </div>
      </Show>
      <Suspense
        fallback={
          <div class="espera" role="status">
            Abrindo
          </div>
        }
      >
        <Switch>
          <Match when={t() === 'codigo'}>
            <Codigo caminho={c()} linha={p.aba.linha} />
          </Match>
          <Match when={t() === 'mudanca'}>
            <Mudanca aba={p.aba} />
          </Match>
          <Match when={t() === 'busca'}>
            <Busca />
          </Match>
          <Match when={t() === 'versoes'}>
            <Versoes />
          </Match>
          <Match when={t() === 'pedidos'}>
            <Pedidos />
          </Match>
          <Match when={t() === 'provas'}>
            <Provas />
          </Match>
          <Match when={t() === 'navegador'}>
            <Navegador />
          </Match>
          <Match when={t() === 'banco'}>
            <Banco />
          </Match>
          <Match when={t() === 'comparar'}>
            <Comparar id={p.aba.de!} />
          </Match>
          <Match when={t() === 'publicar'}>
            <Publicar />
          </Match>
          <Match when={e('planilha')} keyed>
            {(x) => <Planilha caminho={x} />}
          </Match>
          <Match when={e('documento')} keyed>
            {(x) => (/\.(md|markdown)$/i.test(x) ? <Documento caminho={x} /> : <Papel caminho={c()} />)}
          </Match>
          <Match when={e('slides')} keyed>
            {(_) => <Slides caminho={c()} />}
          </Match>
          <Match when={e('imagem')} keyed>
            {(_) => <Imagem caminho={c()} />}
          </Match>
          <Match when={e('video')} keyed>
            {(x) => <Video caminho={x} />}
          </Match>
          <Match when={e('pdf')} keyed>
            {(_) => <Pdf caminho={c()} />}
          </Match>
          <Match when={['pagina', 'foto', 'tocar', 'som', 'fonte', 'modelo', 'outro'].includes(t()) && c()} keyed>
            {(x) => <Ver caminho={x} como={t() as Como} />}
          </Match>
        </Switch>
      </Suspense>
    </Vaga.Provider>
  );
}
