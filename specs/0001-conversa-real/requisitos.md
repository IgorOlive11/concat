# Conversa real com um agente

Estado: rascunho

O protótipo mostra as telas, mas nenhum agente responde. Este trabalho faz uma thread funcionar de ponta a ponta no Windows e mede se o motor cabe num app leve. Se não couber, a arquitetura muda antes de existir mais código.

## 1. Conversar

Como quem abre o Concat, quero mandar uma mensagem e ver o agente trabalhar, para não precisar de outro programa.

- 1.1 QUANDO a pessoa manda uma mensagem, O SISTEMA DEVE mostrar a resposta conforme ela chega
- 1.2 QUANDO o agente pede permissão, O SISTEMA DEVE mostrar o pedido com aprovar e recusar, e esperar
- 1.3 QUANDO a pessoa fecha e abre o app, O SISTEMA DEVE voltar para a mesma conversa

## 2. Ver o estado

- 2.1 QUANDO o agente muda de estado, O SISTEMA DEVE trocar a cara do gato e o texto em até 1 segundo
- 2.2 SE o motor cair, ENTAO O SISTEMA DEVE avisar, religar e manter o que já estava na tela

## 3. Continuar quando o limite acaba

- 3.1 QUANDO a conta chega ao limite e existe outra conta da pessoa, O SISTEMA DEVE continuar a conversa nela e avisar
- 3.2 QUANDO todas as contas estão no limite, O SISTEMA DEVE mostrar a hora em que a primeira volta

## 4. Ser leve

- 4.1 QUANDO o app abre num notebook com 8 GB de memória, O SISTEMA DEVE aceitar texto em até 2 segundos, mesmo com o motor ainda ligando
- 4.2 ENQUANTO nada acontece, O SISTEMA DEVE ficar abaixo de 1% de processador e registrar a memória da janela e do motor em separado

## Fora

- Editores, GitHub, quadro e galeria de gatos.
- Mac e Linux.

## Para a pessoa decidir

- O limite de memória do motor. Sugestão: medir primeiro e fechar o número no desenho.
