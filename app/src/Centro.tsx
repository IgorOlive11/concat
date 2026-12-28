// O meio da tela: cada aba abre o editor certo para o que ela mostra. Nada pesado carrega antes de ser aberto.
import { createMemo, lazy, Match, Show, Suspense, Switch } from 'solid-js';
import { abaAtual } from './abas';
import Projeto from './Projeto';

const Codigo = lazy(() => import('./codigo/Codigo')),
  Mudanca = lazy(() => import('./codigo/Mudanca')),
  Busca = lazy(() => import('./codigo/Busca')),
  Versoes = lazy(() => import('./Versoes')),
  Pedidos = lazy(() => import('./Pedidos')),
  Specs = lazy(() => import('./Specs')),
  Provas = lazy(() => import('./Provas')),
  Navegador = lazy(() => import('./Navegador')),
  Banco = lazy(() => import('./Banco')),
  Publicar = lazy(() => import('./Publicar')),
  Atende = lazy(() => import('./Atende')),
  Painel = lazy(() => import('./Painel'));
const Planilha = lazy(() => import('./editores/Planilha')),
  Documento = lazy(() => import('./editores/Documento')),
  Slides = lazy(() => import('./editores/Slides')),
  Imagem = lazy(() => import('./editores/Imagem')),
  Video = lazy(() => import('./editores/Video'));
export const tipoDe = (c: string) =>
  /\.slides\.json$/i.test(c)
    ? 'slides'
    : /\.video\.json$|\.(mp4|webm|mov)$/i.test(c)
      ? 'video'
      : /\.imagem\.json$|\.(png|jpe?g|webp|gif|bmp)$/i.test(c)
        ? 'imagem'
        : /\.(csv|tsv|xlsx)$/i.test(c)
          ? 'planilha'
          : /\.(docx|md)$/i.test(c)
            ? 'documento'
            : 'codigo';
export default function Centro() {
  const a = abaAtual,
    t = createMemo(() => {
      const x = a();
      return !x ? '' : x.tipo === 'arquivo' ? (x.lado === 'texto' ? 'codigo' : tipoDe(x.caminho!)) : x.tipo;
    }),
    c = createMemo(() => a()?.caminho ?? '');
  return (
    <Show when={a()} fallback={<Projeto />}>
      <Suspense
        fallback={
          <div class="espera" role="status">
            Abrindo
          </div>
        }
      >
        <Switch>
          <Match when={t() === 'codigo'}>
            <Codigo caminho={c()} linha={a()!.linha} />
          </Match>
          <Match when={t() === 'mudanca'}>
            <Mudanca aba={a()!} />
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
          <Match when={t() === 'specs'}>
            <Specs />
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
          <Match when={t() === 'publicar'}>
            <Publicar />
          </Match>
          <Match when={t() === 'atende'}>
            <Atende />
          </Match>
          <Match when={t() === 'painel'}>
            <Painel />
          </Match>
          <Match when={t() === 'planilha' && c()} keyed>
            {(x) => <Planilha caminho={x} />}
          </Match>
          <Match when={t() === 'documento' && c()} keyed>
            {(x) => <Documento caminho={x} />}
          </Match>
          <Match when={t() === 'slides' && c()} keyed>
            {(x) => <Slides caminho={x} />}
          </Match>
          <Match when={t() === 'imagem' && c()} keyed>
            {(x) => <Imagem caminho={x} />}
          </Match>
          <Match when={t() === 'video' && c()} keyed>
            {(x) => <Video caminho={x} />}
          </Match>
        </Switch>
      </Suspense>
    </Show>
  );
}
