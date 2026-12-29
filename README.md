<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="marca/letreiro.svg"><img src="marca/letreiro-claro.svg" alt="Concat" width="300"></picture></p>

<p align="center"><img src="https://img.shields.io/badge/licen%C3%A7a-MIT-5c5ce6?style=flat" alt="Licença MIT"> <img src="https://img.shields.io/badge/estado-em%20teste-5c5ce6?style=flat" alt="Estado: em teste"></p>

<h2 align="center">Agentes, arquivos e tarefas no mesmo lugar</h2>

<h3 align="center"><a href="https://claude.ai/artifact/5MJLCGeiY8x1kQjQhmvxEG">Abrir o protótipo</a></h3>

<p align="center"><img src="docs/imagens/abertura.jpg" alt="Tela de projeto do Concat, com os agentes, os arquivos e a conversa" width="960"></p>

## Recursos

<table>
<tr>
<td width="50%" valign="middle">

### Especificação primeiro

O pedido vira critérios, desenho e tarefas. Você aprova cada fase, e a tarefa só fecha quando o teste passa.

</td>
<td width="50%"><img src="docs/imagens/especificacao.jpg" alt="Tela do Concat: especificação primeiro" width="100%" /></td>
</tr>
<tr>
<td width="50%" valign="middle">

### Você aceita a linha

O agente mostra a mudança antes de aplicar, com o terminal aberto embaixo.

</td>
<td width="50%"><img src="docs/imagens/codigo.jpg" alt="Tela do Concat: você aceita a linha" width="100%" /></td>
</tr>
<tr>
<td width="50%" valign="middle">

### O limite acaba, o trabalho continua

A conversa passa para a sua próxima conta e avisa.

</td>
<td width="50%"><img src="docs/imagens/limite.jpg" alt="Tela do Concat: o limite acaba, o trabalho continua" width="100%" /></td>
</tr>
<tr>
<td width="50%" valign="middle">

### Editores dentro do app

Excel, Word, PowerPoint, PDF, Photoshop, vídeo e código. Você e o agente no mesmo arquivo aberto.

</td>
<td width="50%"><img src="docs/imagens/editores.jpg" alt="Tela do Concat: editores dentro do app" width="100%" /></td>
</tr>
<tr>
<td width="50%" valign="middle">

### Versões e GitHub

Compare com os olhos, revise e junte sem trocar de janela.

</td>
<td width="50%"><img src="docs/imagens/versoes.jpg" alt="Tela do Concat: versões e github" width="100%" /></td>
</tr>
<tr>
<td width="50%" valign="middle">

### Quadro que obedece

Arraste ou escreva o que quer. Uma tarefa pode ir direto para um agente.

</td>
<td width="50%"><img src="docs/imagens/quadro.jpg" alt="Tela do Concat: quadro que obedece" width="100%" /></td>
</tr>
<tr>
<td width="50%" valign="middle">

### Todo agente é um gato

A cara dele mostra se trabalha, espera você ou está sem limite.

</td>
<td width="50%"><img src="docs/imagens/gatos.jpg" alt="Tela do Concat: todo agente é um gato" width="100%" /></td>
</tr>
<tr>
<td width="50%" valign="middle">

### Temas

Cores, fundos animados e letras, no claro e no escuro.

</td>
<td width="50%"><img src="docs/imagens/temas.jpg" alt="Tela do Concat: temas" width="100%" /></td>
</tr>
</table>

## Desenvolver

Com Node e Rust instalados:

```sh
cd app
npm install
npx tauri dev
```

### Ver uma branch ao vivo, sem Rust

Num clone só para isso, com Node e o [gh](https://cli.github.com) com a sua conta aberta:

```sh
node ferramentas/ao-vivo.mjs feat/nome-da-branch
```

Abre um Concat separado do instalado, com uma cópia dos seus projetos. A tela troca sozinha a cada envio.

[Como ajudar](CONTRIBUTING.md) · [Regras](regras/README.md) · [Código de outros](TERCEIROS.md)

## Licença

[MIT](LICENSE)
