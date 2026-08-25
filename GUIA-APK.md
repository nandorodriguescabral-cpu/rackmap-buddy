# Como instalar o app no Android (e gerar o APK)

O app agora é instalável: tem ícone, nome, tela cheia (sem barra do navegador) e cache offline no site publicado.

## 1. Publique o app

Clique em **Publish** no Lovable. Você recebe um endereço tipo `https://seu-app.lovable.app`.
Offline e instalação só funcionam no endereço publicado (não no preview do editor).

## 2. Instalar direto do Chrome (mais rápido, sem APK)

No celular Android:

1. Abra o endereço publicado no Chrome.
2. Menu (⋮) → **Adicionar à tela inicial** / **Instalar app**.
3. O app abre em tela cheia, com ícone próprio, e continua funcionando sem internet.

Isso já é suficiente para uso em armazém: a planilha carregada fica salva no aparelho.

## 3. Gerar um arquivo .apk / .aab

Se a empresa exige um instalador (MDM, Play Store, aparelho sem Chrome atualizado):

### Opção A — PWABuilder (sem instalar nada)

1. Acesse https://www.pwabuilder.com
2. Cole o endereço publicado do app.
3. Escolha **Android** → **Generate Package**.
4. Baixe o pacote: ele contém o `app-release-signed.apk` (instalação direta) e o `.aab` (Play Store).
5. No celular, ative "Instalar apps de fontes desconhecidas" e abra o APK.

Guarde o arquivo `signing-key-info.txt` do pacote: ele é necessário para publicar atualizações na Play Store.

### Opção B — Bubblewrap (linha de comando)

Requer Node.js e Java (JDK 17):

```bash
npm i -g @bubblewrap/cli
bubblewrap init --manifest https://seu-app.lovable.app/manifest.webmanifest
bubblewrap build      # gera app-release-signed.apk
```

## Atualizações

O app atualiza sozinho: ao abrir com internet, ele baixa a versão nova do site publicado.
Não é preciso gerar um APK novo a cada mudança — só se você alterar nome ou ícone do app.
