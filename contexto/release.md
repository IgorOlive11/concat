# Lançar uma versão

1. Entre com um pull request `feat`, `fix` ou `perf`. Não há segundo passo.
2. O `release.yml` sobe a versão, cria a tag, monta e prova o instalador no Windows, assina e anexa na release.
3. Quem já usa o Concat vê o aviso "Concat x.y.z está pronto" e atualiza num clique. Quem chega agora baixa `Concat-setup.exe`.

`docs`, `ci` e `chore` não lançam versão. Se a proteção do `main` for religada, o `github-actions` precisa poder entrar com o pull request de versão.

## A chave das atualizações

Uma vez só, no PowerShell, dentro de `app/`, depois do `npm ci`:

```powershell
npx tauri signer generate -w "$HOME\.tauri\concat.key"
cmd /c "gh secret set TAURI_SIGNING_PRIVATE_KEY < %USERPROFILE%\.tauri\concat.key"
gh secret set TAURI_SIGNING_PRIVATE_KEY_PASSWORD
cmd /c "gh variable set TAURI_CHAVE_PUBLICA < %USERPROFILE%\.tauri\concat.key.pub"
```

Um de cada vez. A senha pedida no terceiro comando é a mesma do primeiro, e não aparece enquanto se digita. O `cmd` manda o arquivo como está: o PowerShell junta uma quebra de linha no fim, e com ela a assinatura falha.

Guarde a chave e a senha num gerenciador de senhas. Se elas se perderem, quem já instalou para de receber versões e precisa baixar de novo. Se vazarem, outra pessoa consegue assinar por você: troque as duas e avise.

## O que esta assinatura não faz

Ela protege a atualização. O aviso azul do Windows na primeira instalação só some com um certificado de assinatura de código, que é pago ou vem de um programa para projetos abertos, como o SignPath Foundation.

## Mexer no instalador

A tela é `app/src-tauri/instalador/tela.nsh`. As imagens saem de `gerar.mjs`; depois de mudar uma cor, o gato ou o fundo, rode `node app/src-tauri/instalador/gerar.mjs`.

O roteiro `instalador.nsi` é o do Tauri com poucas mudanças. Se o `@tauri-apps/cli` subir, o teste pede para comparar os dois antes.
