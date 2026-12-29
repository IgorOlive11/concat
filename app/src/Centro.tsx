// O meio da tela: cada aba abre a ferramenta certa para o que ela mostra. Nada pesado carrega antes de ser aberto.
import { createMemo, lazy, onCleanup, Match, Show, Suspense, Switch } from 'solid-js';
import { mudaAba, sujos, chaveSujo, type Aba } from './abas';
import { comoAbre, FERRAMENTA, jeitos, lembraComo, poeVaga, recarrega, type Como } from './abrir';
import { comandos } from './comandos';
import { lugar, tenta } from './loja';
import { BotaoIcone, Escolha } from './partes';
import { abreNoSistema } from './ponte';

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

/** Troca a ferramenta do arquivo aberto. O que ainda nao foi gravado e gravado antes, para as duas verem o mesmo. */
export const abreCom = async (a: Aba, como: Como) => {
  if (como === 'outro') return abreNoSistema(`${lugar().pasta}/${a.caminho}`);
  if (sujos[chaveSujo(a.caminho!)]) comandos.salvar?.();
  lembraComo(a.caminho!, como);
  mudaAba(a.id, { como, lado: undefined });
};
export default function Centro(p: { aba: Aba }) {
  const t = createMemo(() => (p.aba.tipo === 'arquivo' ? comoAbre(p.aba) : p.aba.tipo)),
    c = createMemo(() => p.aba.caminho ?? ''),
    v = createMemo(() => (p.aba.tipo === 'arquivo' ? jeitos(c()) : [])),
    // O editor que troca de arquivo sozinho (foto que vira PSD) nao pode remontar no meio do trabalho.
    e = (n: string) => t() === n && (p.aba.nasceu ?? c());
  return (
    <>
      <Show when={p.aba.tipo === 'arquivo' && v().length > 1}>
        <div class="abre-com">
          <span class="mono fraco cheio">{c()}</span>
          <Escolha
            nome="Abrir com"
            opcoes={v().map((x) => [x, FERRAMENTA[x][0]] as const)}
            valor={t() as Como}
            muda={(x) => void abreCom(p.aba, x)}
          />
          <span class="abre-vaga" ref={(x) => (poeVaga(x), onCleanup(() => poeVaga((v) => (v === x ? null : v))))} />
          <Show when={t() === 'pagina'}>
            <BotaoIcone n="recarrega" nome="Recarregar" onClick={() => recarrega((n) => n + 1)} />
            <BotaoIcone n="externo" nome="Abrir no navegador" onClick={() => void tenta(abreNoSistema(`${lugar().pasta}/${c()}`))} />
          </Show>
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
    </>
  );
}
