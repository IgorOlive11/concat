// Ver o que nao se edita aqui: pagina, imagem, som, PDF, fonte e modelo 3D. O arquivo vem do proprio projeto.
import { createEffect, createResource, createSignal, lazy, Match, on, onCleanup, Show, Suspense, Switch } from 'solid-js';
import type { Como } from '../abrir';
import { loja, mexida, projeto, tenta } from '../loja';
import { abreNoSistema, mostraNaPasta, urlDo } from '../ponte';
import { Botao, BotaoIcone } from '../partes';

const Pdf = lazy(() => import('./Pdf')),
  Modelo = lazy(() => import('./Modelo'));
const FRASE = 'Pangaré, voz, jiló e quixotesco: 0123456789';

function Fonte(p: { url: string; nome: string }) {
  const [pronta, poe] = createSignal(false);
  const familia = `ver-${Math.random().toString(36).slice(2)}`;
  const f = new FontFace(familia, `url("${p.url}")`);
  void f.load().then(
    () => {
      document.fonts.add(f);
      poe(true);
    },
    () => poe(false),
  );
  onCleanup(() => document.fonts.delete(f));
  return (
    <div class="ver-fonte" style={{ 'font-family': pronta() ? `'${familia}'` : undefined }}>
      <p style={{ 'font-size': '72px' }}>{p.nome.replace(/\.\w+$/, '')}</p>
      <p style={{ 'font-size': '34px' }}>{FRASE}</p>
      <p style={{ 'font-size': '34px' }}>ABCDEFGHIJKLMNOPQRSTUVWXYZ</p>
      <p style={{ 'font-size': '34px' }}>abcdefghijklmnopqrstuvwxyz áâãàçéêíóôõú</p>
      <p style={{ 'font-size': '18px' }}>{FRASE}</p>
    </div>
  );
}
export default function Ver(p: { caminho: string; como: Como }) {
  const pr = loja.projeto,
    nome = () => p.caminho.split('/').at(-1)!,
    inteiro = () => `${projeto()?.pasta}/${p.caminho}`,
    [vez, conta] = createSignal(0),
    [inteira, veInteira] = createSignal(false);
  const [url] = createResource(
    () => [p.caminho, vez()] as const,
    ([c]) => Promise.resolve(urlDo(pr, c)).then((u) => (/^(data|blob):/.test(u) ? u : `${u}?v=${vez()}`)),
  );
  // A pagina se refaz quando o agente mexe em qualquer arquivo dela.
  createEffect(
    on(
      mexida,
      (m) => {
        const dir = p.caminho.split('/').slice(0, -1).join('/');
        if (m.projeto === pr && m.caminhos.some((c) => (p.como === 'pagina' ? c.startsWith(dir) : c === p.caminho))) conta((n) => n + 1);
      },
      { defer: true },
    ),
  );
  return (
    <section class="ver" data-como={p.como}>
      <Show when={p.como === 'pagina'}>
        <div class="barra-ed">
          <span class="folga" />
          <BotaoIcone n="recarrega" nome="Recarregar" onClick={() => conta((n) => n + 1)} />
          <Botao compacto onClick={() => void tenta(abreNoSistema(inteiro()))}>
            Abrir no navegador
          </Botao>
        </div>
      </Show>
      <Show when={url()} keyed>
        {(u) => (
          <Suspense fallback={<div class="espera">Abrindo</div>}>
            <Switch>
              <Match when={p.como === 'pagina'}>
                <iframe class="ver-pagina" title={nome()} src={u} sandbox="allow-scripts allow-forms allow-popups allow-modals" />
              </Match>
              <Match when={p.como === 'foto'}>
                <button
                  type="button"
                  class="ver-foto"
                  classList={{ inteira: inteira() }}
                  aria-label="Ver em tamanho real"
                  onClick={() => veInteira(!inteira())}
                >
                  <img src={u} alt={nome()} />
                </button>
              </Match>
              <Match when={p.como === 'tocar'}>
                <div class="ver-foto">
                  <video src={u} controls />
                </div>
              </Match>
              <Match when={p.como === 'som'}>
                <div class="ver-som">
                  <p>{nome()}</p>
                  <audio controls src={u} />
                </div>
              </Match>
              <Match when={p.como === 'pdf'}>
                <Pdf url={u} nome={nome()} />
              </Match>
              <Match when={p.como === 'fonte'}>
                <Fonte url={u} nome={nome()} />
              </Match>
              <Match when={p.como === 'modelo'}>
                <Modelo url={u} nome={nome()} />
              </Match>
              <Match when={p.como === 'outro'}>
                <div class="espera">
                  <p>{nome()}</p>
                  <div class="acoes">
                    <Botao principal onClick={() => void tenta(abreNoSistema(inteiro()))}>
                      Abrir em outro programa
                    </Botao>
                    <Botao onClick={() => void tenta(mostraNaPasta(inteiro()))}>Mostrar na pasta</Botao>
                  </div>
                </div>
              </Match>
            </Switch>
          </Suspense>
        )}
      </Show>
    </section>
  );
}
