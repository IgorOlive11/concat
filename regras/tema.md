# Tema

1. **Nenhuma cor literal fora do tema.** Use `var(--tx)`, `var(--cd)` e os outros. Precisa de uma cor que não existe? Ela entra no tema, com os dois modos.
2. **Nome pelo papel, não pela aparência:** "texto apagado", nunca "cinza claro".
3. **Contraste sai da conta, não do olho.** `paleta()` ajusta cada cor de texto até passar em todas as superfícies.
4. **Imagem de interface tem versão clara e escura.** SVG dentro de `<img>` não herda cor: ou vai direto no HTML, ou traz a cor escrita.
5. **Tela nova entra em `telas.json`** e passa nos seis temas antes do pull request.
6. **Fundo animado nunca fica direto atrás de texto corrido.** Painel ou véu no meio.

| Variável | Papel |
|---|---|
| `bg` `cd` `pn` `nv` `ed` `so` | Fundo, cartão, painel, lateral, editor, editor sólido |
| `tx` `t2` `mu` | Título, texto, texto apagado |
| `l1` `l2` `l3` | Linha fraca, média, forte |
| `ac` `ao` `a2` `lk` | Destaque, texto sobre ele, destaque em traço, destaque em texto |
| `wa` | Espera a pessoa |
