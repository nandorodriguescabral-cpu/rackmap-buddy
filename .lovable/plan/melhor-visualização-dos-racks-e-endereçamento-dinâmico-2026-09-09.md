# Melhor visualização dos racks e Endereçamento Dinâmico

## Objetivo
Melhorar a leitura dos racks existentes em celular, tablet e computador sem alterar sua lógica oficial, e adicionar uma área independente para criar e operar racks-guia configuráveis. Aplicar Inter como fonte padrão do sistema.

## Implementação

### 1. Racks oficiais legíveis
- Manter todos os dados, ações, bipagem, realocação, layout interno e sincronização atuais.
- Trocar o encaixe forçado por uma grade com células de largura e altura mínimas, permitindo rolagem horizontal e vertical quando necessário.
- Manter cabeçalhos de coluna e identificadores de linha visíveis durante a rolagem.
- Reorganizar somente o conteúdo interno da célula para destacar posição, SKU, descrição e estado, sem fontes excessivamente pequenas.
- Ajustar os mínimos por faixa de tela para aproveitar mais espaço em tablet e computador sem perder leitura.

### 2. Endereçamento Dinâmico isolado
- Adicionar uma nova opção de menu e uma página “Endereçamento Dinâmico”, identificada como modo guia.
- Armazenar racks e posições somente no cache local próprio do módulo, sem chamadas ao banco central, planilhas, sincronização ou mapa oficial.
- Permitir criar racks com nome livre, quantidade dinâmica de linhas e colunas e ordem Horizontal ou Vertical.
- Gerar identificadores de coluna em sequência alfabética, inclusive após Z, e posições em qualquer dimensão válida.
- Listar, abrir, editar e excluir racks salvos, sempre com confirmação antes de exclusão.
- Ao reduzir uma estrutura, informar quantas posições preenchidas seriam removidas e exigir confirmação antes de aplicar.

### 3. Operação e bipagem do guia
- Exibir a grade com o mesmo padrão legível e rolável, incluindo cabeçalhos fixos e destaque da posição atual e da anterior.
- Permitir selecionar uma posição, bipar ou digitar um código, extrair o SKU pela regra já existente e mostrar a descrição da Base Geral quando disponível.
- Salvar apenas no rack local, emitir retorno sonoro/visual e avançar automaticamente pela sequência Horizontal ou Vertical configurada.
- Permitir limpar uma posição e continuar a operação sem afetar qualquer dado oficial.

### 4. Tipografia Inter
- Substituir a fonte principal global por Inter nos pesos 400, 500, 600 e 700, com fallback de sistema.
- Manter uma única família no sistema, inclusive códigos e SKUs, usando peso e tamanho para hierarquia em vez de outra fonte.
- Preservar layout, cores e identidade visual atuais.

## Validação
- Verificar criação, reabertura, edição estrutural com confirmação, exclusão e persistência local dos racks dinâmicos.
- Testar sequências 3×3 e dimensões maiores nos modos Horizontal e Vertical, incluindo avanço após bipagem.
- Confirmar que nenhuma operação dinâmica altera posições oficiais.
- Conferir racks oficiais e dinâmicos em celular e desktop, incluindo rolagem nas duas direções e cabeçalhos fixos.
- Validar as rotas principais e ausência de erros de execução.
