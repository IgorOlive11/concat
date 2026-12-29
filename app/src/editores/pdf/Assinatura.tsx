// A assinatura que vai na folha: escrita, desenhada com a mao ou uma foto dela.
import { createSignal, Match, onMount, Show, Switch } from 'solid-js';
import { Botao, Escolha, Janela } from '../../partes';
import { escolheArquivos } from '../../ponte';

export type Assinatura = { text: string } | { data: string } | { path: string; scan: true };
type Jeito = 'desenha' | 'escreve' | 'foto';
const [pedido, poePedido] = createSignal<((x: Assinatura | null) => void) | null>(null);
export const pedeAssinatura = () => new Promise<Assinatura | null>((fim) => poePedido(() => fim));

function Tinta(p: { poe: (c: HTMLCanvasElement) => void; mexeu: (tem: boolean) => void }) {
  let tela!: HTMLCanvasElement,
    antes: [number, number] | null = null;
  onMount(() => p.poe(tela));
  const onde = (e: PointerEvent): [number, number] => {
    const r = tela.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * tela.width, ((e.clientY - r.top) / r.height) * tela.height];
  };
  const risca = (e: PointerEvent) => {
    if (!antes) return;
    const g = tela.getContext('2d')!,
      b = onde(e);
    g.lineWidth = 5;
    g.lineCap = 'round';
    g.strokeStyle = 'midnightblue';
    g.beginPath();
    g.moveTo(...antes);
    g.lineTo(...b);
    g.stroke();
    antes = b;
    p.mexeu(true);
  };
  return (
    <canvas
      ref={tela}
      class="pd-tinta"
      width={920}
      height={340}
      aria-label="Desenhe a assinatura"
      onPointerDown={(e) => {
        tela.setPointerCapture(e.pointerId);
        antes = onde(e);
        risca(e);
      }}
      onPointerMove={risca}
      onPointerUp={() => (antes = null)}
    />
  );
}
/** So a parte riscada, sem o papel em volta. */
const recorta = (c: HTMLCanvasElement) => {
  const { data } = c.getContext('2d')!.getImageData(0, 0, c.width, c.height);
  let [a, b, d, f] = [c.width, c.height, 0, 0];
  for (let i = 3; i < data.length; i += 4)
    if (data[i]) {
      const x = ((i - 3) / 4) % c.width,
        y = Math.floor((i - 3) / 4 / c.width);
      [a, b, d, f] = [Math.min(a, x), Math.min(b, y), Math.max(d, x), Math.max(f, y)];
    }
  const t = document.createElement('canvas');
  t.width = d - a + 1;
  t.height = f - b + 1;
  t.getContext('2d')!.drawImage(c, -a, -b);
  return t.toDataURL('image/png').split(',')[1];
};
function Caixa(p: { fim: (x: Assinatura | null) => void }) {
  let tela!: HTMLCanvasElement;
  const [jeito, poeJeito] = createSignal<Jeito>('desenha'),
    [nome, poeNome] = createSignal(''),
    [tem, poeTem] = createSignal(false);
  const limpa = () => (tela.getContext('2d')!.clearRect(0, 0, tela.width, tela.height), poeTem(false));
  const pronta = () => (jeito() === 'desenha' ? tem() : !!nome().trim());
  return (
    <Janela nome="Assinatura" classe="pd-assina" fecha={() => p.fim(null)}>
      <Escolha
        nome="Como assinar"
        valor={jeito()}
        opcoes={[
          ['desenha', 'Desenhar'],
          ['escreve', 'Escrever'],
          ['foto', 'Foto'],
        ]}
        muda={(j) => (poeTem(false), poeJeito(j))}
      />
      <Switch>
        <Match when={jeito() === 'desenha'}>
          <Tinta poe={(c) => (tela = c)} mexeu={poeTem} />
        </Match>
        <Match when={jeito() === 'escreve'}>
          <input aria-label="Seu nome" placeholder="Seu nome" value={nome()} onInput={(e) => poeNome(e.currentTarget.value)} autofocus />
        </Match>
        <Match when={jeito() === 'foto'}>
          <Botao
            onClick={async () => {
              const [path] = await escolheArquivos([{ nome: 'Imagem', fins: ['png', 'jpg', 'jpeg'] }], false);
              if (path) p.fim({ path, scan: true });
            }}
          >
            Escolher a foto
          </Botao>
        </Match>
      </Switch>
      <Show when={jeito() !== 'foto'}>
        <div class="acoes fim">
          <Show when={jeito() === 'desenha'}>
            <Botao disabled={!tem()} onClick={limpa}>
              Limpar
            </Botao>
          </Show>
          <Botao
            principal
            disabled={!pronta()}
            onClick={() => p.fim(jeito() === 'desenha' ? { data: recorta(tela) } : { text: nome().trim() })}
          >
            Assinar
          </Botao>
        </div>
      </Show>
    </Janela>
  );
}
export const Assinaturas = () => (
  <Show when={pedido()} keyed>
    {(fim) => (
      <Caixa
        fim={(x) => {
          poePedido(null);
          fim(x);
        }}
      />
    )}
  </Show>
);
