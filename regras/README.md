# Regras

Texto sozinho não segura bug: projetos anteriores tinham instruções boas e os mesmos erros voltaram. Aqui, regra boa é a que reprova o pull request. Quando não dá para conferir por máquina, está escrito "olho".

| Regra | O que confere |
|---|---|
| [Tema](tema.md) | `codigo`, `tema.test`, `telas` |
| [Componentes](componentes.md) | `codigo`, `telas`, olho |
| [Movimento](movimento.md) | `codigo`, `desempenho` |
| [Desempenho](desempenho.md) | `desempenho`, `codigo` |
| [Layout](layout.md) | `telas`, `codigo` |
| [Acessibilidade](acessibilidade.md) | `telas`, `codigo`, olho |
| [Repositório aberto](repositorio-aberto.md) | `codigo`, olho |

**Dívida:** o protótipo nasceu antes das regras. O que já existia está contado em `ferramentas/divida.json`. O número pode cair e não pode subir. O app novo começa em zero.
