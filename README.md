# Rack Master

PROMPT MESTRE — APK SISTEMA DE ENDEREÇAMENTO POR MAPA VISUAL



1. OBJETIVO



Desenvolver um aplicativo Android (APK) simples, rápido, profissional e funcional para endereçamento físico de produtos através de um mapa visual de racks/prateleiras.



O aplicativo será uma ferramenta auxiliar exclusivamente para:



- identificar produtos;

- identificar códigos/SKUs;

- identificar posições físicas;

- associar um código de produto a uma posição física;

- visualizar os produtos endereçados;

- editar os endereçamentos através do mapa;

- exportar uma nova versão da planilha original após as alterações.



O sistema NÃO é um WMS.



O aplicativo NÃO deve controlar:



- estoque operacional;

- inventário;

- picking;

- reposição operacional;

- recebimento;

- pedidos;

- notas fiscais;

- ERP;

- produtividade;

- validade;

- lotes;

- movimentações financeiras.



O objetivo principal é ENDEREÇAMENTO FÍSICO.



---



2. FUNCIONAMENTO OFFLINE



O aplicativo deve funcionar localmente/offline.



Não depender de servidor para as funções principais.



Os dados devem ser armazenados localmente no aparelho.



O usuário deve conseguir:



- abrir o aplicativo sem internet;

- consultar produtos;

- pesquisar produtos;

- visualizar o mapa;

- editar endereçamentos;

- salvar alterações;

- exportar a planilha;

- consultar histórico de versões.



---



3. PLANILHA BASE



O aplicativo deverá permitir selecionar uma planilha ".xlsx" através do armazenamento do Android.



A planilha original deve ser tratada como:



PLANILHA BASE / ORIGINAL



O aplicativo nunca deve sobrescrever a planilha original.



A planilha original deve permanecer intacta.



Ao editar endereçamentos, o aplicativo deverá criar uma cópia da planilha original.



---



4. PRESERVAÇÃO DA PLANILHA



Ao exportar:



- preservar estrutura;

- preservar abas;

- preservar cabeçalhos;

- preservar colunas;

- preservar largura das colunas;

- preservar altura das linhas;

- preservar fontes;

- preservar cores;

- preservar bordas;

- preservar preenchimentos;

- preservar alinhamentos;

- preservar filtros;

- preservar formatação de células;

- preservar fórmulas quando existirem;

- preservar o formato original do arquivo.



O aplicativo deve modificar somente as células correspondentes às alterações feitas pelo usuário.



Não recriar uma planilha do zero.



Fluxo:



PLANILHA ORIGINAL

↓

COPIAR ORIGINAL

↓

APLICAR SOMENTE ALTERAÇÕES

↓

GERAR NOVA VERSÃO

↓

SALVAR COMO NOVO ARQUIVO ".xlsx"



Exemplo:



"MaterialLinhaSeparacao.xlsx"



gera:



"MaterialLinhaSeparacao_ATUALIZADO_2026-08-24_19-30.xlsx"



---



5. DADOS DOS PRODUTOS



A base contém produtos e informações relacionadas ao endereçamento.



Os campos relevantes incluem:



- código;

- descrição;

- rack;

- linha;

- coluna;

- informações de quantidade disponíveis na planilha.



O código do produto possui EXATAMENTE 5 DÍGITOS.



Exemplo:



"12345"



O aplicativo deve tratar o código como texto/string para não perder zeros à esquerda.



Exemplo:



"01234"



deve continuar sendo:



"01234"



e não:



"1234".



---



6. INDICADORES



O aplicativo deverá possuir indicadores no painel principal.



Exibir:



PRODUTOS



Quantidade de produtos/códigos cadastrados na base.



PRODUTOS ENDEREÇADOS



Quantidade de produtos que possuem endereço físico.



PRODUTOS SEM ENDEREÇO



Quantidade de produtos que não possuem endereço.



ESTOQUE/DISPONÍVEL



ATENÇÃO:



Não somar indiscriminadamente colunas de quantidade física da planilha.



O indicador de produtos disponíveis deve seguir a regra definida pelo projeto.



Na base atual, o número esperado para o indicador utilizado no sistema é:



1369



O cálculo deve ser implementado de forma configurável para não voltar a apresentar valores incorretos superiores a 1 milhão por simplesmente somar uma coluna de quantidade.



---



7. MAPA VISUAL



O mapa visual é o principal recurso do aplicativo.



Criar visualização de:



50 racks/prateleiras.



Racks:



"1 até 50"



Cada rack normalmente possui:



- 6 linhas;

- 3 colunas.



Linhas:



"1"

"2"

"3"

"4"

"5"

"6"



Colunas:



"A"

"B"

"C"



---



8. RACKS ESPECIAIS



Somente os racks:



30

e

32



possuem 4 colunas.



Portanto:



Rack 30:



- A

- B

- C

- D



Rack 32:



- A

- B

- C

- D



Todos os outros racks possuem:



- A

- B

- C



Todos os racks continuam possuindo 6 linhas.



---



9. IDENTIFICAÇÃO DAS POSIÇÕES



Cada posição deve possuir identificação única.



Exemplo:



"Rack 10 - Linha 4 - Coluna B"



Ou de forma curta:



"10-4-B"



Para rack 30:



"30-4-D"



Para rack 32:



"32-2-D"



---



10. MAPA PERSONALIZÁVEL



O mapa deve possuir arquitetura preparada para futuras alterações.



Permitir futuramente:



- alterar quantidade de racks;

- alterar linhas;

- alterar colunas;

- configurar racks especiais;

- adicionar/remover posições;

- alterar nomes dos racks.



Porém, a configuração inicial obrigatória é:



50 racks;

6 linhas;

3 colunas;

Rack 30 e 32 com 4 colunas.



---



11. DOIS MODOS



O aplicativo deverá possuir dois modos principais.



MODO 1 — VISUALIZAÇÃO



No modo visualização:



- usuário não edita endereços;

- mapa fica em modo consulta;

- cada posição ocupada mostra o código;

- mostra também descrição do produto;

- posição vazia deve aparecer claramente como vazia.



Exemplo:



RACK 10



┌──────────────┬──────────────┬──────────────┐

│ A            │ B            │ C            │

│ 12345        │ 67890        │ VAZIO        │

│ Produto X    │ Produto Y    │              │

├──────────────┼──────────────┼──────────────┤

│ ...          │ ...          │ ...          │

└──────────────┴──────────────┴──────────────┘



---



12. MODO 2 — EDIÇÃO



O modo edição deve ser extremamente rápido.



O mapa é a própria interface de endereçamento.



NÃO usar:



- popup;

- modal;

- balão;

- janela de confirmação;

- formulário separado;

- tela intermediária.



Ao tocar/clicar diretamente em uma posição:



a própria posição se transforma em campo de entrada.



Exemplo:



┌─────────────┐

│   12345     │

└─────────────┘



O usuário toca na posição e imediatamente pode digitar.



---



13. DIGITAÇÃO DO CÓDIGO



O código possui exatamente:



5 dígitos.



Ao tocar na posição:



- abrir teclado numérico;

- aceitar somente números;

- máximo de 5 caracteres;

- não permitir código com menos de 5 dígitos como código válido.



Ao digitar o quinto número:



salvar automaticamente o código naquela posição.



Não exigir botão "Salvar".



---



14. AVANÇO AUTOMÁTICO



Depois que os 5 dígitos forem digitados:



1. registrar o código;

2. atualizar o endereço;

3. fechar o campo daquela posição;

4. mover automaticamente o foco para a próxima posição;

5. abrir o campo da próxima posição;

6. permitir digitar imediatamente o próximo código.



O operador deve conseguir fazer:



"12345 → ENTER AUTOMÁTICO → próxima posição"



"67890 → ENTER AUTOMÁTICO → próxima posição"



"54321 → ENTER AUTOMÁTICO → próxima posição"



sem precisar tocar novamente no mapa.



---



15. ORDEM DE NAVEGAÇÃO



A navegação automática deve seguir uma ordem lógica.



Exemplo:



Rack 1:



"1-A"

"1-B"

"1-C"



depois:



"2-A"

"2-B"

"2-C"



até:



"6-A"

"6-B"

"6-C"



Depois passar para o próximo rack.



Para Rack 30 e Rack 32:



"A → B → C → D"



---



16. CÓDIGO JÁ ENDEREÇADO



Se o usuário digitar um código que já esteja em outra posição:



O aplicativo deve identificar automaticamente.



Exemplo:



Produto "12345" está em:



"Rack 10 / Linha 2 / A"



Usuário digita "12345" em:



"Rack 15 / Linha 4 / C"



O sistema deve:



- remover o produto da posição antiga;

- colocar o produto na nova posição;

- registrar a alteração;

- atualizar o mapa;

- atualizar a pesquisa.



Não permitir dois endereços simultâneos para o mesmo código.



---



17. LIMPAR POSIÇÃO



No modo edição, deve existir uma forma simples de limpar uma posição.



Ao limpar:



- remover código da posição;

- marcar alteração pendente;

- atualizar mapa;

- atualizar indicadores.



---



18. LIMPAR RACK



Cada rack deverá possuir um botão:



🗑 LIMPAR RACK



Ao utilizar:



- limpar todos os códigos daquele rack;

- registrar todas as alterações;

- atualizar o mapa;

- atualizar os indicadores;

- NÃO apagar os produtos da base;

- somente remover seus endereçamentos.



Antes de executar, mostrar uma confirmação simples:



"Limpar todos os endereçamentos deste rack?"



Opções:



Cancelar



Limpar rack



---



19. PESQUISA



Criar uma barra de pesquisa global.



Pesquisar por:



- código;

- descrição;

- rack.



A pesquisa deve ser rápida.



Não exigir correspondência perfeita para descrição.



Permitir encontrar produtos mesmo quando houver pequenas diferenças de texto.



Exemplo:



Pesquisa:



"shampoo"



pode encontrar:



"SHAMPOO"



"Shampoo Feminino"



"Shampoo Hidratante"



etc.



---



20. RESULTADO DA PESQUISA



Mostrar:



- código;

- descrição;

- rack;

- linha;

- coluna;

- endereço completo;

- situação de endereço.



Exemplo:



12345

Shampoo Exemplo



RACK 12

Linha 4

Coluna B



Endereço: 12-4-B



Ao tocar no resultado:



levar o usuário diretamente para o rack/posição no mapa.



---



21. MAPA E PESQUISA INTEGRADOS



A pesquisa não deve funcionar separada do mapa.



Ao encontrar um produto:



Mostrar no mapa onde ele está.



Se o produto não tiver endereço:



mostrar:



SEM ENDEREÇO



E permitir que o usuário entre no modo edição para endereçá-lo.



---



22. PRODUTOS SEM ENDEREÇO



Criar filtro:



SEM ENDEREÇO



Mostrar somente produtos sem:



- rack;

- linha;

- coluna.



Também criar filtro:



ENDEREÇADOS



Mostrar somente produtos com endereço.



---



23. CONTROLE DE ALTERAÇÕES



Toda alteração realizada no mapa deve ser registrada em memória/localmente.



Exemplo:



Código: 12345

Endereço anterior: 10-2-A

Novo endereço: 15-4-C



Também registrar:



- data;

- hora;

- posição anterior;

- posição nova.



---



24. DESFAZER



Adicionar opção:



↩ DESFAZER



Permitir desfazer alterações realizadas antes da exportação.



O sistema deve manter uma pilha de alterações.



---



25. EXPORTAÇÃO



Criar botão claramente visível:



📤 EXPORTAR EXCEL



O botão deve ficar disponível quando houver alterações.



Ao clicar:



1. verificar se existe planilha original carregada;

2. duplicar a planilha original;

3. aplicar somente as alterações;

4. preservar a formatação;

5. gerar novo arquivo;

6. salvar no armazenamento do Android;

7. disponibilizar o arquivo para compartilhamento.



---



26. NOME DO ARQUIVO



Gerar nomes automaticamente.



Exemplo:



"MaterialLinhaSeparacao_ATUALIZADO_24-08-2026_19-30.xlsx"



Nunca sobrescrever:



"MaterialLinhaSeparacao.xlsx"



---



27. COMPARTILHAMENTO



Depois de exportar, mostrar:



Planilha exportada com sucesso.



Botões:



Abrir arquivo



Compartilhar



Fechar



Permitir compartilhar através do sistema Android:



- WhatsApp;

- e-mail;

- Google Drive;

- Bluetooth;

- outros aplicativos compatíveis.



---



28. HISTÓRICO



Criar tela:



📋 HISTÓRICO



Registrar todas as versões exportadas.



Exemplo:



Versão 001

24/08/2026 19:30

12 alterações



[Baixar] [Detalhes]



Versão 002

24/08/2026 20:15

4 alterações



[Baixar] [Detalhes]



Cada versão deve ser independente.



Nunca sobrescrever versões anteriores.



---



29. DETALHES DA VERSÃO



Ao abrir uma versão:



mostrar:



- data;

- hora;

- quantidade de alterações;

- códigos alterados;

- endereço anterior;

- endereço novo.



Exemplo:



12345

10-2-A → 15-4-C



67890

20-1-B → 20-3-A



---



30. ARMAZENAMENTO LOCAL



Usar armazenamento local robusto.



Não utilizar "localStorage" para armazenar arquivos Excel completos.



Usar:



- SQLite;

- Room;

- IndexedDB se for uma aplicação híbrida;

- ou armazenamento de arquivos nativo do Android.



Para o APK Android, preferencialmente:



Room/SQLite para dados



e



Storage Access Framework / armazenamento de arquivos para ".xlsx".



---



31. TECNOLOGIA



O aplicativo pode ser desenvolvido usando uma destas arquiteturas:



Opção preferencial



Android nativo:



- Kotlin;

- Jetpack Compose;

- Room;

- Storage Access Framework.



OU



Aplicação híbrida:



- Capacitor;

- HTML/CSS/JavaScript;

- plugin nativo para arquivos.



A prioridade é:



funcionar corretamente no Android, não apenas parecer um site dentro de um APK.



---



32. INTERFACE



Interface:



- moderna;

- limpa;

- profissional;

- rápida;

- fácil de utilizar;

- adequada para celular;

- botões grandes;

- textos legíveis;

- mapa fácil de tocar;

- pouco espaço desperdiçado.



Tela inicial:



┌──────────────────────────────┐

│      ENDEREÇAMENTO           │

│                              │

│  🔎 Pesquisar produto        │

│                              │

│  ┌────────┐ ┌────────┐       │

│  │ 1369   │ │  XXXX  │       │

│  │Estoque │ │Endereç.│       │

│  └────────┘ └────────┘       │

│                              │

│  🗺 MAPA                     │

│  🔎 PESQUISA                 │

│  ✏️ EDIÇÃO                   │

│  📋 HISTÓRICO                │

│  📤 EXPORTAR EXCEL           │

└──────────────────────────────┘



---



33. MAPA NO CELULAR



O mapa deve ser responsivo.



Permitir:



- zoom;

- rolagem;

- navegação rápida;

- acesso direto a determinado rack;

- destacar posição selecionada.



Não tentar colocar os 50 racks simultaneamente em tamanho ilegível.



Organizar os racks em uma lista/grid vertical eficiente.



---



34. SELEÇÃO DE RACK



Adicionar acesso rápido:



RACK 01

RACK 02

RACK 03

...

RACK 50



Ao selecionar:



mostrar somente o rack escolhido ou posicionar automaticamente o mapa nele.



---



35. STATUS DAS POSIÇÕES



As posições devem possuir indicação visual de:



- vazia;

- ocupada;

- selecionada;

- alterada;

- erro/código inválido.



Não depender somente de cores.



Também utilizar:



- texto;

- ícones;

- bordas;

- estados visuais.



---



36. VALIDAÇÃO



Validar código antes de registrar.



O código deve:



- existir na base;

- possuir 5 dígitos;

- não ser duplicado em dois endereços.



Se o código não existir:



mostrar uma mensagem curta:



"Código não encontrado na base."



O campo deve continuar pronto para digitação.



---



37. DESEMPENHO



O aplicativo deve suportar tranquilamente:



- aproximadamente 1.400 produtos;

- 50 racks;

- centenas de posições;

- histórico de várias versões.



Pesquisa deve ser instantânea.



O mapa não deve travar ao navegar.



---



38. BANCO DE DADOS



IMPORTANTE:



Usar como base somente a última planilha fornecida pelo usuário para este projeto.



Não importar dados de bancos anteriores.



Não misturar bases antigas.



A aplicação deve permitir substituir a base por uma nova planilha quando necessário.



---



39. IMPORTAÇÃO DE NOVA PLANILHA



Adicionar opção:



📥 CARREGAR NOVA PLANILHA



Ao selecionar:



- ler a nova base;

- validar colunas;

- carregar produtos;

- atualizar mapa;

- manter histórico das versões anteriores;

- não alterar arquivos anteriores.



Antes de substituir a base atual:



mostrar confirmação.



---



40. SEGURANÇA DOS DADOS



Nunca apagar automaticamente:



- planilha original;

- versões exportadas;

- histórico.



Toda operação destrutiva deve exigir confirmação.



---



41. ARQUITETURA RECOMENDADA



Separar internamente:



Produto

 ├── codigo

 ├── descricao

 ├── estoque

 ├── rack

 ├── linha

 └── coluna



Posicao

 ├── rack

 ├── linha

 └── coluna



Alteracao

 ├── codigo

 ├── rackAnterior

 ├── linhaAnterior

 ├── colunaAnterior

 ├── rackNovo

 ├── linhaNova

 ├── colunaNova

 └── dataHora



Versao

 ├── id

 ├── dataHora

 ├── nomeArquivo

 ├── quantidadeAlteracoes

 └── caminhoArquivo



---



42. REGRA MAIS IMPORTANTE DO SISTEMA



O operador deve conseguir endereçar produtos praticamente sem sair do mapa.



Fluxo ideal:



Entrar em EDIÇÃO



↓



Tocar na posição



↓



Digitar 5 dígitos



↓



Código é registrado



↓



Sistema avança automaticamente



↓



Digitar próximo código



↓



Repetir



↓



EXPORTAR EXCEL



Esse deve ser o fluxo principal do aplicativo.



---



43. RESULTADO ESPERADO



Entregar um APK Android instalável e funcional.



O aplicativo deve ser capaz de:



- importar ".xlsx";

- ler os produtos;

- mostrar indicadores;

- mostrar mapa de 50 racks;

- permitir edição diretamente pelo mapa;

- aceitar códigos de 5 dígitos;

- avançar automaticamente;

- mover produtos já endereçados;

- limpar posições;

- limpar racks completos;

- pesquisar código;

- pesquisar descrição;

- pesquisar rack;

- localizar produto no mapa;

- mostrar produtos sem endereço;

- registrar alterações;

- desfazer alterações;

- gerar cópia da planilha;

- preservar formatação original;

- modificar somente células editadas;

- exportar ".xlsx";

- compartilhar o arquivo;

- manter histórico das versões;

- funcionar offline.



PRINCÍPIO FINAL



O sistema deve ser simples para o operador e poderoso nos bastidores.



O operador não deve precisar entender banco de dados, Excel ou configurações técnicas.



A principal experiência deve ser:



MAPA → TOCAR → DIGITAR 5 DÍGITOS → PRÓXIMA POSIÇÃO → EXPORTAR.



Não transformar o aplicativo em um WMS.



Manter o foco exclusivamente no endereçamento físico e identificação dos produtos.

This project was built with [Lovable](https://lovable.dev).

**Live app**: https://rackmap-buddy.lovable.app

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/5cd38be8-2d5a-48f8-9ea0-1b1574eef1d9).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
