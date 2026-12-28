# Desempenho

Medido com o processador 4 vezes mais lento. Computador rápido esconde o problema de quem programa.

| O quê | Limite |
|---|---|
| Maior travada ao abrir uma tela | 250 ms |
| Quadros com a tela parada | 2 em 2 s |
| Trocas no HTML, parado ou com o mouse | 0 |
| Trabalho por tecla digitada | 16 ms |
| Arquivo no repositório | 700 KB |

1. **Quem estoura o limite conserta ou pede à pessoa.** Não se muda o limite no mesmo pull request.
2. **Meça antes de culpar.** Abra o perfil e siga o que ele mostra. Já erramos por palpite.
3. **Valor calculado se guarda.** Conta feita a cada leitura foi a pior lentidão que já tivemos: 11 s.
4. **Pesado entra depois, e só onde aparece.** Editor, fundo e gráfico carregam depois que a tela apareceu.
5. **Abriu, fecha.** Ouvinte, temporizador, canvas e assinatura morrem junto com a tela.
6. **Lista de mais de 200 linhas desenha só o que aparece.**
7. **Arquivo guardado no navegador tem versão no nome.** E nada sorteado na geração, senão o mesmo desenho muda de nome toda vez.
8. **Dependência nova diz quanto pesa** no pull request.
