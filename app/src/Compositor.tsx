// A caixa de escrever: rascunho guardado a cada letra, anexos, modo do agente, conta e enviar.
import { createEffect, createMemo, createSignal, on, Show } from 'solid-js';
import { abaAtual } from './abas';
import { comandos } from './comandos';
import { Anexos } from './Falas';
import {
  abreThread,
  atual,
  chaveRascunho,
  contaAtiva,
  contaLimitada,
  diz,
  falha,
  focoNaCaixa,
  juntaNaMensagem,
  mudaFila,
  para,
  loja,
  lugar,
  mandaAgora,
  mudaModoNovo,
  mudaRascunho,
  nasceConversa,
  noGeral,
  oficioDe,
  orquestrador,
  rascunho,
  recarrega,
  rotuloCurtoConta,
  tenta,
  vivo,
} from './loja';
import { NOME_AGENTE, nucleo, type Modo } from './ponte';
import { tipoMime } from './abrir';
import { BotaoIcone, Icone, IconeAgente, Menu } from './partes';
import { comparaCom } from './Comparar';
import { Fila } from './Fila';
import { OndeRoda } from './Levar';
import { usaSugere } from './Sugere';
import { UsoPopover } from './UsoPopover';

export const MODOS: [Modo, string][] = [
  ['perguntar', 'Perguntar sempre'],
  ['edicoes', 'Aceitar edições'],
  ['planejar', 'Só planejar'],
  ['automatico', 'Automático'],
];
const MAXIMO = 30 * 1024 * 1024;
const base64 = (b: Blob) =>
  new Promise<string>((ok, ruim) => {
    const l = new FileReader();
    l.onload = () => ok(String(l.result).split(',')[1] ?? '');
    l.onerror = () => ruim(new Error('Não consegui ler o arquivo'));
    l.readAsDataURL(b);
  });
/** Foto grande gasta contexto a toa: reduz antes de mandar e faz a miniatura da tela. */
export const prepara = async (f: File) => {
  if (!/^image\/(png|jpeg|webp|gif|bmp)$/.test(f.type)) return { dados: await base64(f), nome: f.name, tipo: f.type };
  const i = await createImageBitmap(f),
    desenha = async (lado: number, tipo: string) => {
      const k = Math.min(1, lado / Math.max(i.width, i.height)),
        t = document.createElement('canvas');
      t.width = Math.max(1, Math.round(i.width * k));
      t.height = Math.max(1, Math.round(i.height * k));
      t.getContext('2d')!.drawImage(i, 0, 0, t.width, t.height);
      return t.toDataURL(tipo, 0.72);
    };
  const miniatura = await desenha(96, 'image/webp'),
    grande = Math.max(i.width, i.height) > 2000 || f.type === 'image/bmp',
    tipo = f.type === 'image/jpeg' ? 'image/jpeg' : 'image/png';
  const nome = f.name && f.name !== 'image.png' ? f.name : `print-${new Date().toLocaleTimeString('pt-BR').replaceAll(':', '-')}.png`;
  return grande && f.type !== 'image/gif'
    ? { dados: (await desenha(2000, tipo)).split(',')[1], nome, tipo, miniatura }
    : { dados: await base64(f), nome, tipo: f.type, miniatura };
};

export default function Compositor() {
  let campo!: HTMLTextAreaElement, pega!: HTMLInputElement;
  const [contas, abreContas] = createSignal(false),
    [subindo, sobe] = createSignal(0),
    [solta, poeSolta] = createSignal(false);
  const t = atual,
    id = () => t()?.id ?? '',
    v = () => vivo(id()),
    r = rascunho,
    ocupado = () => ['trabalha', 'fala', 'espera'].includes(v().vida),
    agente = () => t()?.agente ?? orquestrador()?.agente ?? 'claude',
    contaAtual = () => loja.estado.contas.find((c) => c.id === t()?.conta) ?? contaAtiva(agente()),
    ruim = () => !lugar().maquina && (contaLimitada(contaAtual()) || !!contaAtual()?.sem_plano),
    /** Com uma conta so, o nome do agente diz mais que o e-mail. */
    varias = () => loja.estado.contas.filter((c) => c.agente === agente()).length > 1,
    podeMandar = () => !!(r().texto.trim() || r().anexos.length) && !subindo();
  const modos = createMemo(() => MODOS.filter(([m]) => m !== 'automatico' || ['claude', 'codex'].includes(agente())));
  const cresce = () => {
    campo.style.height = 'auto';
    campo.style.height = `${Math.min(campo.scrollHeight, 260)}px`;
  };
  createEffect(on([() => r().texto, chaveRascunho], () => queueMicrotask(cresce)));
  createEffect(on(focoNaCaixa, () => campo.focus(), { defer: true }));
  createEffect(on(id, () => abreContas(false)));
  /** A conversa nasce quando a pessoa fala ou junta algo pela primeira vez. */
  const garante = async () => {
    if (id()) return id();
    const de = chaveRascunho(),
      n = await nasceConversa();
    if (!n) return '';
    mudaRascunho(loja.rascunhos[de] ?? {}, n);
    mudaRascunho({ texto: '', anexos: [] }, de);
    await abreThread(n);
    return n;
  };
  /** Com o agente ocupado, a mensagem espera na fila; `agora` passa na frente dela. */
  const manda = async (agora = false) => {
    const m = { texto: r().texto.trim(), anexos: [...r().anexos] };
    if ((!m.texto && !m.anexos.length) || subindo()) return;
    const alvo = await garante();
    if (!alvo) return;
    mudaRascunho({ texto: '', anexos: [] }, alvo);
    if (ocupado()) {
      mudaFila(alvo, (v) => (agora ? [m, ...v] : [...v, m]));
      return agora ? mandaAgora(alvo, 0) : undefined;
    }
    // Nao saiu: tudo volta para a caixa.
    if (!(await diz(alvo, m.texto, m.anexos)) && !loja.rascunhos[alvo]) mudaRascunho(m, alvo);
  };
  const recebe = async (fs: File[]) => {
    if (!fs.length) return;
    sobe((n) => n + fs.length);
    const alvo = await garante();
    for (const f of fs) {
      try {
        if (!alvo) break;
        if (f.size > MAXIMO) throw new Error(`${f.name} é grande demais para juntar`);
        const x = await prepara(f);
        const caminho = await nucleo.juntar(alvo, x.nome, x.dados);
        mudaRascunho(
          { anexos: [...(loja.rascunhos[alvo]?.anexos ?? []), { nome: x.nome, caminho, tipo: x.tipo, miniatura: x.miniatura }] },
          alvo,
        );
      } catch (e) {
        falha(e);
      }
    }
    sobe((n) => n - fs.length);
    campo.focus();
  };
  const juntaDoProjeto = (c: string) => {
    if (lugar().maquina) juntaNaMensagem({ nome: c.split('/').at(-1)!, caminho: `${lugar().pasta}/${c}`, tipo: '' });
    else juntaNaMensagem({ nome: c.split('/').at(-1)!, caminho: `${lugar().pasta}/${c}`, tipo: tipoMime(c) });
  };
  const sugere = usaSugere(() => campo, agente);
  comandos.juntarArquivo = () => pega.click();
  let dentro = 0;
  return (
    <div
      class="pe"
      onDragEnter={(e) => {
        e.preventDefault();
        dentro++;
        poeSolta(true);
      }}
      onDragOver={(e) => e.preventDefault()}
      onDragLeave={() => {
        if (--dentro <= 0) {
          dentro = 0;
          poeSolta(false);
        }
      }}
      onDrop={(e) => {
        e.preventDefault();
        dentro = 0;
        poeSolta(false);
        const c = e.dataTransfer?.getData('text/x-concat');
        if (c) juntaDoProjeto(c);
        else void recebe([...(e.dataTransfer?.files ?? [])]);
      }}
    >
      <Show when={contas()}>
        <div class="pe-pop">
          <UsoPopover fecha={() => abreContas(false)} emConversa={t() ? { threadId: id(), agenteAtual: agente() } : undefined} />
        </div>
      </Show>
      <Fila id={id()} volta={() => campo.focus()} />
      <sugere.Lista />
      <form
        class="caixa"
        classList={{ sobre: solta() }}
        onSubmit={(e) => {
          e.preventDefault();
          void manda();
        }}
      >
        <Show when={r().anexos.length || subindo()}>
          <Anexos v={r().anexos} tira={(i) => mudaRascunho({ anexos: r().anexos.filter((_, j) => j !== i) })} />
        </Show>
        <textarea
          ref={campo}
          rows="2"
          value={r().texto}
          onInput={(e) => {
            mudaRascunho({ texto: e.currentTarget.value });
            sugere.olha();
          }}
          onBlur={sugere.fecha}
          onPaste={(e) => {
            const f = [...(e.clipboardData?.files ?? [])];
            if (f.length) {
              e.preventDefault();
              void recebe(f);
            }
          }}
          onKeyDown={(e) => {
            if (sugere.tecla(e)) return;
            if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
              e.preventDefault();
              sugere.fecha();
              void manda(e.ctrlKey || e.metaKey);
            }
          }}
          aria-label={`Mensagem para ${oficioDe(t())?.nome ?? orquestrador()?.nome ?? 'o agente'}`}
          placeholder="Mensagem"
        />
        <input
          ref={pega}
          type="file"
          multiple
          hidden
          onChange={(e) => {
            void recebe([...(e.currentTarget.files ?? [])]);
            e.currentTarget.value = '';
          }}
        />
        <div class="barra">
          <Menu
            nome="Juntar"
            n="mais"
            itens={[
              { nome: 'Arquivo ou imagem', icone: 'imagem', faz: () => pega.click() },
              { nome: 'Arquivo do projeto', icone: 'pasta', faz: () => comandos.escolherArquivo?.() },
              abaAtual()?.caminho && {
                nome: abaAtual()!.caminho!.split('/').at(-1)!,
                icone: 'arquivo',
                faz: () => juntaDoProjeto(abaAtual()!.caminho!),
              },
              !lugar().maquina &&
                !atual()?.copia &&
                !noGeral() && { nome: 'Comparar agentes', icone: 'encosta', faz: () => comparaCom(r()) },
              {
                nome: 'Ditar',
                icone: 'som',
                faz: () => {
                  campo.focus();
                  void tenta(nucleo.ditar());
                },
              },
            ]}
          />
          <OndeRoda />
          <Menu
            nome="Quanto o agente decide sozinho"
            classe="leve seletor-modo"
            itens={modos().map(([m, nome]) => ({
              nome,
              certo: (t()?.modo ?? loja.modoNovo) === m,
              faz: () => {
                if (!t()) return mudaModoNovo(m);
                void tenta(nucleo.mudarThread(id(), { modo: m })).then(recarrega);
              },
            }))}
          >
            <span class="cheio">{MODOS.find(([m]) => m === (t()?.modo ?? loja.modoNovo))?.[1]}</span>
            <Icone n="baixo" t={14} />
          </Menu>
          <button
            type="button"
            class="seletor-conta"
            aria-expanded={contas()}
            aria-label={`Agente e conta: ${NOME_AGENTE[agente()]}, ${rotuloCurtoConta(contaAtual())}`}
            title={rotuloCurtoConta(contaAtual())}
            onClick={() => abreContas(!contas())}
          >
            <IconeAgente agente={agente()} tamanho={15} />
            <span class="cheio" classList={{ quente: ruim(), fraco: !ruim() }}>
              {lugar().maquina ?? (varias() ? rotuloCurtoConta(contaAtual()).split('@')[0] : NOME_AGENTE[agente()])}
            </span>
          </button>
          <Show when={ocupado()}>
            <BotaoIcone n="para" nome="Parar" onClick={() => para(id())} />
          </Show>
          <button
            type="submit"
            class="enviar-btn"
            aria-label={ocupado() ? 'Pôr na fila' : 'Enviar'}
            title={ocupado() ? 'Pôr na fila (Ctrl+Enter envia agora)' : 'Enviar'}
            disabled={!podeMandar()}
          >
            <Icone n="envia" t={18} />
          </button>
        </div>
      </form>
    </div>
  );
}
