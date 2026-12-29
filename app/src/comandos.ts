// Atalhos e a lista de comandos. Cada tela registra o que sabe fazer; a lista mostra tudo.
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
  ['novo1', 'Nova planilha', ''],
  ['novo2', 'Nova apresentação', ''],
  ['novo3', 'Nova imagem', ''],
  ['novo4', 'Novo vídeo', ''],
  ['quadro', 'Quadro de tarefas', 'Ctrl+Shift+K'],
  ['novaConversa', 'Nova conversa', 'Ctrl+Shift+N'],
  ['navegador', 'Navegador', ''],
  ['pedidos', 'Pull requests', ''],
  ['provas', 'Testes', ''],
  ['banco', 'Banco de dados', ''],
  ['publicar', 'Publicação', ''],
  ['mandarTrecho', 'Mandar o trecho escolhido para a conversa', 'Ctrl+L'],
  ['uso', 'Uso das contas', ''],
  ['contas', 'Contas', ''],
  ['rotinas', 'Agendados', ''],
  ['personalizar', 'Personalizar', ''],
  ['memoria', 'O que os agentes lembram', ''],
  ['trazer', 'Trazer do Orca', ''],
];
const nome = (e: KeyboardEvent) =>
  `${e.ctrlKey || e.metaKey ? 'Ctrl+' : ''}${e.shiftKey ? 'Shift+' : ''}${e.altKey ? 'Alt+' : ''}${e.code === 'Backquote' ? '`' : e.key.length === 1 ? e.key.toUpperCase() : e.key}`;
const DE = new Map(LISTA.filter((c) => c[2]).map((c) => [c[2].split('+').sort().join('+'), c[0]]));
/** Escuta antes do editor e do terminal, para o atalho valer em qualquer lugar. */
export const tecla = (e: KeyboardEvent) => {
  const c = DE.get(nome(e).split('+').sort().join('+'));
  if (!c || !comandos[c]) return;
  // No terminal, Ctrl+W e Ctrl+P sao do programa que roda la.
  if ((e.target as HTMLElement).closest?.('.xterm') && !e.shiftKey && !['terminal', 'proximaAba'].includes(c)) return;
  // Onde se formata texto, Ctrl+B e negrito.
  if (c === 'arvore' && (e.target as HTMLElement).closest?.('.editor-v')) return;
  e.preventDefault();
  e.stopPropagation();
  comandos[c]();
};
