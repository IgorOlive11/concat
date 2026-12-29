// Atalhos e a lista de comandos. Cada tela registra o que sabe fazer; a lista mostra tudo. A pessoa troca as teclas em
// Configuracoes.
import { createSignal } from 'solid-js';

export const comandos: Record<string, () => void> = {};
export const LISTA: [string, string, string][] = [
  ['irParaArquivo', 'Ir para arquivo', 'Ctrl+P'],
  ['comandos', 'Todos os comandos', 'Ctrl+Shift+P'],
  ['buscar', 'Buscar no projeto', 'Ctrl+Shift+F'],
  ['versoes', 'Versões', 'Ctrl+Shift+G'],
  ['terminal', 'Mostrar terminal', 'Ctrl+`'],
  ['arvore', 'Mostrar arquivos', 'Ctrl+B'],
  ['conversa', 'Mostrar conversa', 'Ctrl+Alt+B'],
  ['salvar', 'Salvar arquivo', 'Ctrl+S'],
  ['salvarTudo', 'Salvar tudo', 'Ctrl+Alt+S'],
  ['fecharAba', 'Fechar aba', 'Ctrl+W'],
  ['proximaAba', 'Próxima aba', 'Ctrl+Tab'],
  ['abaAnterior', 'Aba anterior', 'Ctrl+Shift+Tab'],
  ['formatar', 'Formatar arquivo', 'Shift+Alt+F'],
  ['autoria', 'Mostrar quem escreveu cada linha', ''],
  ['quebra', 'Quebrar linhas longas', 'Alt+Z'],
  ['novoArquivo', 'Novo arquivo', 'Ctrl+N'],
  ['novo0', 'Novo documento', ''],
  ['novo1', 'Nova nota', ''],
  ['novo2', 'Nova planilha', ''],
  ['novo3', 'Nova apresentação', ''],
  ['novo4', 'Nova imagem', ''],
  ['novo5', 'Novo vídeo', ''],
  ['widget', 'Mostrar o widget', 'Ctrl+Alt+W'],
  ['quadro', 'Quadro de tarefas', 'Ctrl+Shift+K'],
  ['novaConversa', 'Nova conversa', 'Ctrl+Shift+N'],
  ['navegador', 'Navegador', ''],
  ['pedidos', 'Pull requests', ''],
  ['provas', 'Testes', ''],
  ['banco', 'Banco de dados', ''],
  ['publicar', 'Publicação', ''],
  ['mandarTrecho', 'Mandar o trecho escolhido para a conversa', 'Ctrl+L'],
  ['uso', 'Uso das contas', ''],
  ['configuracoes', 'Configurações', 'Ctrl+,'],
  ['contas', 'Contas', ''],
  ['rotinas', 'Agendados', ''],
  ['personalizar', 'Aparência', ''],
  ['maquinas', 'Máquinas e VPS', ''],
  ['atalhos', 'Atalhos do teclado', ''],
  ['memoria', 'O que os agentes lembram', ''],
  ['trazer', 'Trazer do Orca', ''],
];
const [minhas, poeMinhas] = createSignal<Record<string, string>>({});
/** As teclas que a pessoa trocou: comando e tecla nova. Vazio tira o atalho. */
export const poeTeclas = poeMinhas;
export const teclaDe = (c: string) => minhas()[c] ?? LISTA.find((x) => x[0] === c)?.[2] ?? '';
export const nomeDaTecla = (e: KeyboardEvent) =>
  ['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)
    ? ''
    : `${e.ctrlKey || e.metaKey ? 'Ctrl+' : ''}${e.shiftKey ? 'Shift+' : ''}${e.altKey ? 'Alt+' : ''}${e.code === 'Backquote' ? '`' : e.key.length === 1 ? e.key.toUpperCase() : e.key}`;
const arruma = (t: string) => t.split('+').sort().join('+');
export const donoDa = (t: string) => (t ? LISTA.find((c) => teclaDe(c[0]) && arruma(teclaDe(c[0])) === arruma(t))?.[0] : undefined);
/** Escuta antes do editor e do terminal, para o atalho valer em qualquer lugar. */
export const tecla = (e: KeyboardEvent) => {
  const t = nomeDaTecla(e);
  if (!t || (t.length === 1 && !e.ctrlKey) || /^Shift\+.$/.test(t)) return;
  const c = donoDa(t);
  if (!c || !comandos[c]) return;
  // No terminal, Ctrl+W e Ctrl+P sao do programa que roda la.
  if ((e.target as HTMLElement).closest?.('.xterm') && !e.shiftKey && !['terminal', 'proximaAba'].includes(c)) return;
  // Onde se formata texto, Ctrl+B e negrito.
  if (c === 'arvore' && (e.target as HTMLElement).closest?.('.editor-v')) return;
  e.preventDefault();
  e.stopPropagation();
  comandos[c]();
};
