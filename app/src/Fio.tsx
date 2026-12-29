// Uma conversa numa lista: abre, renomeia no lugar, fixa, arquiva e mostra se trabalha ou espera a pessoa.
import { createSignal, Show } from 'solid-js';
import { abreThread, loja, oficioDe, recarrega, tenta, vivo } from './loja';
import { nucleo, type Thread } from './ponte';
import { estadoTexto, Gato, Icone, Itens, Menu, pergunta, type ItemMenu } from './partes';

export function Fio(p: { t: Thread; semGato?: boolean; trecho?: string; abriu?: () => void }) {
  const [renomeando, renomeia] = createSignal(false),
    [menu, abreMenu] = createSignal<{ x: number; y: number } | null>(null),
    vida = () => vivo(p.t.id).vida;
  const muda = (m: Parameters<typeof nucleo.mudarThread>[1]) => tenta(nucleo.mudarThread(p.t.id, m)).then(recarrega);
  const grava = (n: string) => {
    if (!renomeando()) return;
    renomeia(false);
    if (n.trim() && n.trim() !== p.t.nome) void muda({ nome: n.trim() });
  };
  const apaga = async () => {
    const { id, nome } = p.t;
    if (
      (await pergunta({
        titulo: `Apagar “${nome}”?`,
        texto: p.t.copia ? 'A conversa e a cópia dela somem, com o que não voltou.' : 'A conversa some do Concat. Os arquivos ficam.',
        sim: 'Apagar',
      })) === null
    )
      return;
    if (loja.thread === id) await abreThread('');
    await tenta(nucleo.tirarThread(id));
    await recarrega();
  };
  const itens = (): ItemMenu[] => [
    { nome: 'Renomear', icone: 'lapis', faz: () => renomeia(true) },
    !p.t.arquivada && { nome: p.t.fixada ? 'Desafixar' : 'Fixar', icone: 'alfinete', faz: () => void muda({ fixada: !p.t.fixada }) },
    { nome: p.t.arquivada ? 'Desarquivar' : 'Arquivar', icone: 'caixa', faz: () => void muda({ arquivada: !p.t.arquivada }) },
    { nome: 'Apagar', icone: 'lixo', quente: true, faz: () => void apaga() },
  ];
  return (
    <div
      class="fio-c"
      classList={{ ligado: p.t.id === loja.thread }}
      onContextMenu={(e) => {
        e.preventDefault();
        abreMenu({ x: e.clientX, y: e.clientY });
      }}
    >
      <Show
        when={!renomeando()}
        fallback={
          <input
            value={p.t.nome}
            aria-label="Nome da conversa"
            maxLength={80}
            ref={(e) => queueMicrotask(() => e.select())}
            onKeyDown={(e) => {
              if (e.key === 'Enter') grava(e.currentTarget.value);
              if (e.key === 'Escape') {
                e.stopPropagation();
                renomeia(false);
              }
            }}
            onBlur={(e) => grava(e.currentTarget.value)}
          />
        }
      >
        <button
          type="button"
          title={p.t.nome}
          aria-current={p.t.id === loja.thread || undefined}
          onClick={() => {
            void abreThread(p.t.id);
            p.abriu?.();
          }}
        >
          <Show when={!p.semGato}>
            <Gato gato={oficioDe(p.t)?.gato ?? 0} vida={vida()} lado={24} />
          </Show>
          <span class="cheio">
            {p.t.nome}
            <Show when={p.trecho}>
              <small>{p.trecho}</small>
            </Show>
          </span>
          <Show when={p.t.copia} keyed>
            {(c) => (
              <span class="fio-lugar" title={c.maquina ? `Roda em ${c.maquina}` : `Cópia separada, ramo ${c.ramo}`}>
                <Icone n={c.maquina ? 'nuvem' : 'versoes'} t={14} />
              </span>
            )}
          </Show>
          <Show
            when={vida()}
            fallback={
              <Show when={loja.novas.includes(p.t.id)}>
                <i class="nova-resposta" role="img" aria-label="Resposta nova" />
              </Show>
            }
          >
            <span class="sub" classList={{ quente: vida() === 'espera', fraco: vida() !== 'espera' }}>
              {estadoTexto(vida())}
            </span>
          </Show>
        </button>
        <Menu nome={`Ações de ${p.t.nome}`} itens={itens()} />
      </Show>
      <Show when={menu()} keyed>
        {(m) => <Itens em={() => ({ left: m.x, right: m.x, top: m.y, bottom: m.y })} itens={itens()} fecha={() => abreMenu(null)} />}
      </Show>
    </div>
  );
}
