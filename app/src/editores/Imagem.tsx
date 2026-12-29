// Imagem em camadas: foto, texto, forma, pincel, recorte, ajuste e efeito, em PSD. O motor desenha e grava.
import { createEffect, createMemo, createSignal, For, on, Show } from 'solid-js';
import { Botao, BotaoIcone, Escolha, Icone, Janela, Menu } from '../partes';
import { Abrindo } from './Abrindo';
import { usaLargura } from './medida';
import { Cabeca } from './Cabeca';
import { Camadas } from './imagem/Camadas';
import { Folha } from './imagem/Folha';
import { FERRAMENTAS, FORMAS, passo, PROPORCOES, todas, type Caixa, type Estado, type Opcoes } from './imagem/nomes';
import { Painel, type Filtrando } from './imagem/Painel';
import { Gaveta } from './Gaveta';
import { Numero } from './Lateral';
import { Pilula, Seta, Zoom } from './Pilula';
import { usaOficina } from './oficina';
import { Regua } from './regua';
import { focaTeclado } from './Teclado';
import './slides/slides.css';
import './imagem/imagem.css';

const TAMANHOS: [string, number, number][] = [
  ['Post em pé', 1080, 1350],
  ['Post quadrado', 1080, 1080],
  ['Story', 1080, 1920],
  ['Capa de vídeo', 1920, 1080],
  ['A4', 2480, 3508],
];
export default function Imagem(p: { caminho: string }) {
  const o = usaOficina<Estado>(p.caminho);
  const e = () => o.e()!;
  const [zoom, poeZoom] = createSignal<number | null>(null),
    [escala, poeEscala] = createSignal(1),
    [corte, poeCorte] = createSignal<Caixa | null>(null),
    [mascara, poeMascara] = createSignal(false),
    [filtrando, poeFiltro] = createSignal<Filtrando>(null),
    [tamanho, poeTamanho] = createSignal(false),
    [op, poeOp] = createSignal<Opcoes>({
      ferramenta: 'mover',
      tamanho: 40,
      dureza: 80,
      opacidade: 100,
      area: 'rect',
      modo: 'replace',
      suave: 0,
      tolerancia: 32,
      junto: true,
      degrade: '',
      forma: 'rect',
      proporcao: 0,
      origem: null,
    });
  const muda = (m: Partial<Opcoes>) => poeOp((x) => ({ ...x, ...m }));
  const { mede, menorQue } = usaLargura(),
    estreito = createMemo(() => menorQue(760));
  // Numa janela estreita os ajustes comecam fechados, mas a um clique.
  const [quer, poePainel] = createSignal<boolean | null>(null),
    painel = () => quer() ?? !menorQue(620);
  const f = () => op().ferramenta;
  const ativa = createMemo(() => o.e() && todas(e().camadas).find((c) => c.id === e().ativa));
  createEffect(
    on(f, (x) => {
      poeCorte(x === 'cortar' && o.e() ? [0, 0, e().w, e().h] : null);
      if (o.e()?.escreve && x !== 'texto') o.gesto({ g: 'sai' });
    }),
  );
  createEffect(() => !ativa()?.hasMask && poeMascara(false));
  const naProporcao = (r: number) => {
    muda({ proporcao: r });
    if (!r) return;
    const { w, h } = e(),
      [cw, ch] = w / h > r ? [h * r, h] : [w, w / r];
    poeCorte([(w - cw) / 2, (h - ch) / 2, cw, ch]);
  };
  const corta = async () => {
    const [x, y, width, height] = corte()!.map(Math.round);
    muda({ ferramenta: 'mover' });
    await o.manda('image.crop', { x, y, width: Math.max(1, width), height: Math.max(1, height) });
  };
  const poeFoto = async () => {
    for (const path of await o.escolheArquivos(
      [{ nome: 'Imagem', fins: ['png', 'jpg', 'jpeg', 'webp', 'avif', 'svg', 'psd', 'tif', 'tiff'] }],
      true,
    ))
      await o.manda('insert.picture', { path });
    muda({ ferramenta: 'mover' });
  };
  const pinta = () => ['pincel', 'borracha', 'carimbo', 'remover'].includes(f());
  return (
    <Show when={o.e()} fallback={<Abrindo caminho={p.caminho} erro={o.falhou()} deNovo={() => void o.abre()} />}>
      <section class="editor-v sl" classList={{ estreito: estreito() }} ref={mede}>
        <Cabeca
          o={o}
          exporta={[
            { nome: 'PNG', faz: () => void o.exporta('png') },
            { nome: 'JPG', faz: () => void o.exporta('jpg', { qualidade: 92 }) },
            { nome: 'JPG leve', faz: () => void o.exporta('jpg', { qualidade: 70 }) },
            { nome: 'WebP', faz: () => void o.exporta('webp', { qualidade: 88 }) },
            { nome: 'PDF', faz: () => void o.exporta('pdf') },
            { nome: 'PSD', faz: () => void o.exporta('psd') },
          ]}
          mais={() => [
            { nome: 'Imagem', titulo: true, faz: () => {} },
            { nome: 'Mudar o tamanho', icone: 'inteira', faz: () => poeTamanho(true) },
            { nome: 'Girar para a direita', icone: 'gira', faz: () => void o.manda('image.imageRotation.90cw') },
            { nome: 'Girar para a esquerda', faz: () => void o.manda('image.imageRotation.90ccw') },
            { nome: 'Espelhar', icone: 'troca', faz: () => void o.manda('image.imageRotation.flipCanvasHorizontal') },
            { nome: 'Cortar as sobras', faz: () => void o.manda('image.trim') },
          ]}
        >
          <BotaoIcone n="ajustes" nome="Ajustes e camadas" aria-pressed={painel()} onClick={() => poePainel(!painel())} />
        </Cabeca>
        <div class="sl-area">
          <div class="im-ferramentas" role="radiogroup" aria-label="Ferramentas">
            <For each={FERRAMENTAS}>
              {([id, nome, icone, t]) => (
                <button
                  type="button"
                  role="radio"
                  aria-checked={f() === id}
                  aria-label={nome}
                  title={`${nome} (${t.toUpperCase()})`}
                  onClick={() => (muda({ ferramenta: id }), focaTeclado())}
                >
                  <Icone n={icone} t={18} />
                </button>
              )}
            </For>
            <div class="im-cores">
              <input
                type="color"
                aria-label="Cor da frente"
                title="Cor da frente"
                value={e().cores.frente.toLowerCase()}
                onInput={(ev) => o.desliza('frente', [passo('tools.setColors', { foreground: ev.currentTarget.value })])}
              />
              <input
                type="color"
                aria-label="Cor do fundo"
                title="Cor do fundo"
                value={e().cores.fundo.toLowerCase()}
                onInput={(ev) => o.desliza('fundo', [passo('tools.setColors', { background: ev.currentTarget.value })])}
              />
              <BotaoIcone n="troca" nome="Trocar as cores (X)" onClick={() => void o.manda('tools.swapColors')} />
            </div>
          </div>
          <div class="sl-miolo">
            <Folha
              o={o}
              op={op()}
              muda={muda}
              zoom={zoom()}
              poeZoom={poeZoom}
              poeEscala={poeEscala}
              corte={corte()}
              poeCorte={poeCorte}
              corta={() => void corta()}
              mascara={mascara()}
              menu={() => [
                { nome: 'Colar', faz: () => void o.manda('edit.paste') },
                { nome: 'Duplicar a camada', icone: 'frente', faz: () => void o.manda('layer.duplicate'), desligado: !ativa() },
                { nome: 'Trazer para a frente', faz: () => void o.manda('layer.arrange.bringToFront'), desligado: !ativa() },
                { nome: 'Mandar para trás', icone: 'tras', faz: () => void o.manda('layer.arrange.sendToBack'), desligado: !ativa() },
                { nome: 'Pôr foto', icone: 'imagem', faz: () => void poeFoto() },
                { nome: 'Apagar a camada', icone: 'lixo', quente: true, faz: () => void o.manda('layer.delete'), desligado: !ativa() },
              ]}
            />
            <Pilula nome="Opções da ferramenta" caminho={p.caminho} curta={f() !== 'mover'}>
              <Show when={pinta()}>
                <Regua nome="Tamanho" de={1} ate={500} valor={op().tamanho} muda={(t) => muda({ tamanho: Math.max(1, Math.round(t)) })} />
                <Show when={f() !== 'remover'}>
                  <Gaveta nome="Dureza e opacidade" classe="pil" icone={<Icone n="ajustes" t={17} />}>
                    {() => (
                      <div class="pil-letra">
                        <Regua nome="Dureza" un="%" de={0} ate={100} valor={op().dureza} muda={(dureza) => muda({ dureza })} />
                        <Regua nome="Opacidade" un="%" de={1} ate={100} valor={op().opacidade} muda={(opacidade) => muda({ opacidade })} />
                      </div>
                    )}
                  </Gaveta>
                </Show>
                <Show when={ativa()?.hasMask && (f() === 'pincel' || f() === 'borracha')}>
                  <button type="button" class="pil" aria-pressed={mascara()} onClick={() => poeMascara((m) => !m)}>
                    Na máscara
                  </button>
                </Show>
                <Show when={f() === 'carimbo'}>
                  <span class="fraco">{op().origem ? 'Alt e clique troca a origem' : 'Alt e clique escolhe de onde copiar'}</span>
                </Show>
              </Show>
              <Show when={f() === 'area'}>
                <Escolha
                  nome="Forma"
                  valor={op().area}
                  opcoes={[
                    ['rect', 'Retângulo'],
                    ['ellipse', 'Elipse'],
                  ]}
                  muda={(area) => muda({ area })}
                />
              </Show>
              <Show when={['area', 'laco', 'varinha'].includes(f())}>
                <Escolha
                  nome="Modo"
                  valor={op().modo}
                  opcoes={[
                    ['replace', 'Nova'],
                    ['add', 'Somar'],
                    ['subtract', 'Tirar'],
                    ['intersect', 'Cruzar'],
                  ]}
                  muda={(modo) => muda({ modo })}
                />
                <Show when={f() !== 'varinha'}>
                  <Regua nome="Suavizar" de={0} ate={100} valor={op().suave} muda={(suave) => muda({ suave })} />
                </Show>
                <button type="button" class="pil" title="Escolher o assunto da foto" onClick={() => void o.manda('select.subject')}>
                  Assunto
                </button>
                <Show when={e().selecao}>
                  <Menu
                    nome="Área"
                    classe="pil"
                    itens={[
                      { nome: 'Inverter', faz: () => void o.manda('select.inverse') },
                      { nome: 'Aumentar', faz: () => void o.manda('select.modify.expand', { radius: 4 }) },
                      { nome: 'Diminuir', faz: () => void o.manda('select.modify.contract', { radius: 4 }) },
                      { nome: 'Suavizar a borda', faz: () => void o.manda('select.modify.feather', { radius: 6 }) },
                      { nome: 'Copiar para outra camada', icone: 'frente', faz: () => void o.manda('layer.new.layerViaCopy') },
                      { nome: 'Preencher pelo que está em volta', faz: () => void o.manda('edit.fill', { contents: 'contentAware' }) },
                      { nome: 'Preencher com a cor', icone: 'balde', faz: () => void o.manda('edit.fill', { contents: 'foreground' }) },
                      { nome: 'Virar máscara da camada', faz: () => void o.manda('layer.layerMask.revealSelection') },
                      { nome: 'Cortar a imagem na área', icone: 'enquadra', faz: () => void o.manda('image.crop') },
                      { nome: 'Tirar a seleção', icone: 'fecha', faz: () => void o.manda('select.deselect') },
                    ]}
                  >
                    Área
                    <Seta />
                  </Menu>
                </Show>
              </Show>
              <Show when={f() === 'balde'}>
                <Escolha
                  nome="Tipo"
                  valor={op().degrade}
                  opcoes={[
                    ['', 'Cor'],
                    ['linear', 'Degradê'],
                    ['radial', 'Degradê redondo'],
                  ]}
                  muda={(degrade) => muda({ degrade })}
                />
              </Show>
              <Show when={f() === 'varinha' || (f() === 'balde' && !op().degrade)}>
                <Regua nome="Tolerância" de={0} ate={255} valor={op().tolerancia} muda={(tolerancia) => muda({ tolerancia })} />
                <button type="button" class="pil" aria-pressed={op().junto} onClick={() => muda({ junto: !op().junto })}>
                  Só o que encosta
                </button>
              </Show>
              <Show when={f() === 'forma'}>
                <Escolha nome="Forma" valor={op().forma} opcoes={FORMAS} muda={(forma) => muda({ forma })} />
              </Show>
              <Show when={f() === 'cortar' && corte()}>
                {(c) => (
                  <>
                    <Escolha
                      nome="Proporção"
                      valor={String(op().proporcao)}
                      opcoes={PROPORCOES.map(([n, t]) => [String(n), t] as const)}
                      muda={(n) => naProporcao(+n)}
                    />
                    <span class="num fraco">
                      {Math.round(c()[2])} x {Math.round(c()[3])}
                    </span>
                    <Botao compacto principal onClick={() => void corta()}>
                      Cortar
                    </Botao>
                    <BotaoIcone n="fecha" nome="Cancelar" onClick={() => muda({ ferramenta: 'mover' })} />
                  </>
                )}
              </Show>
            </Pilula>
            <Show when={!menorQue(860)}>
              <button type="button" class="canto num" title="Mudar o tamanho" onClick={() => poeTamanho(true)}>
                {e().w} x {e().h}
              </button>
              <Zoom escala={escala()} fixo={zoom()} poe={poeZoom} cheio={1} caber="Caber na tela" />
            </Show>
          </div>
          <Show when={painel()}>
            <aside class="sl-painel im-lado" aria-label="Ajustes">
              <Painel o={o} filtrando={filtrando()} poeFiltro={poeFiltro} tamanho={() => poeTamanho(true)} />
              <Camadas o={o} poeFoto={() => void poeFoto()} />
            </aside>
          </Show>
        </div>
        <Show when={tamanho()}>
          <Tamanho w={e().w} h={e().h} fecha={() => poeTamanho(false)} faz={(c, q) => (poeTamanho(false), void o.manda(c, q))} />
        </Show>
      </section>
    </Show>
  );
}
function Tamanho(p: { w: number; h: number; fecha: () => void; faz: (c: string, q: Record<string, unknown>) => void }) {
  const [w, poeW] = createSignal(p.w),
    [h, poeH] = createSignal(p.h),
    [como, poeComo] = createSignal<'estica' | 'folha'>('folha');
  const muda = (nw: number, nh: number) => (poeW(Math.round(nw)), poeH(Math.round(nh)));
  return (
    <Janela nome="Tamanho da imagem" classe="im-tamanho" fecha={p.fecha}>
      <Escolha
        nome="O que muda"
        valor={como()}
        opcoes={[
          ['folha', 'Só a folha'],
          ['estica', 'A imagem inteira'],
        ]}
        muda={(c) => {
          poeComo(c);
          if (c === 'estica') muda(p.w, p.h);
        }}
      />
      <Show when={como() === 'folha'}>
        <div class="sl-opcoes">
          <For each={TAMANHOS}>
            {([nome, a, b]) => (
              <button type="button" aria-pressed={w() === a && h() === b} onClick={() => muda(a, b)}>
                {nome}{' '}
                <span class="fraco num">
                  {a} x {b}
                </span>
              </button>
            )}
          </For>
        </div>
      </Show>
      <div class="par">
        <Numero nome="Largura" valor={w()} min={1} max={30000} muda={(n) => muda(n, como() === 'estica' ? (n * p.h) / p.w : h())} />
        <Numero nome="Altura" valor={h()} min={1} max={30000} muda={(n) => muda(como() === 'estica' ? (n * p.w) / p.h : w(), n)} />
      </div>
      <div class="acoes">
        <Botao onClick={p.fecha}>Cancelar</Botao>
        <Botao
          principal
          onClick={() =>
            p.faz(como() === 'estica' ? 'image.imageSize' : 'image.canvasSize', {
              width: w(),
              height: h(),
              ...(como() === 'folha' ? { extensionColor: 'white' } : { resample: 'automatic' }),
            })
          }
        >
          Mudar
        </Botao>
      </div>
    </Janela>
  );
}
