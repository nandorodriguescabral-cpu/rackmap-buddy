# Correção definitiva de Caixas Fechadas

## Objetivo
Manter a planilha online original como fonte de verdade para caixas, códigos, descrições, status e responsáveis. O banco e o cache continuarão apenas como espelhos de leitura e suporte offline. O status físico das posições será persistido separadamente, pois não pertence à planilha das caixas.

## Implementação

### 1. Leitura fiel da planilha
- Ler Código, Descrição, Validade, Endereço, Status e Responsável diretamente das linhas originais, sem normalizar grafia, capitalização, espaços ou ordem.
- Corrigir os valores padrão para não inventar status quando a célula estiver vazia.
- Manter a linha original como identidade técnica e validar Código, Descrição e Endereço novamente antes de qualquer gravação.
- Após sincronizar, atualizar somente o espelho compartilhado e o cache local; nunca reconstruir, substituir ou reformatar a planilha.

### 2. Lista oficial de responsáveis
- Refazer a leitura da validação da coluna de responsável, incluindo listas diretas e intervalos de outras abas.
- Preservar exatamente valores, grafia e ordem da fonte, sem ordenar, completar, corrigir, combinar com nomes já usados ou criar fallback paralelo.
- Se a lista oficial não puder ser lida, bloquear a retirada e informar o erro, em vez de permitir dados aproximados.
- Usar somente dropdown; o usuário conectado nunca será usado como responsável.

### 3. Retirada e reposição na linha correta
- Tratar `DISPONÍVEL` e `RETIRADA` pelos valores oficiais permitidos pela validação da planilha.
- Na retirada, exigir um nome oficial selecionado e gravar somente Status e Responsável da linha confirmada.
- Na reposição, gravar somente o status oficial de disponível e limpar o responsável apenas se esse for o padrão da operação atual.
- Antes da gravação, reler a linha e confirmar linha, código, descrição e endereço; diante de divergência, cancelar e pedir nova sincronização.
- Remover do fluxo de Caixas Fechadas qualquer escrita de Código ou Descrição e impedir exclusão/duplicação de registros.
- Depois da gravação, reler a linha alterada da planilha e atualizar o sistema com o valor realmente persistido.

### 4. Sincronização nos dois sentidos
- O botão de sincronização sempre relerá a planilha online e refletirá alterações externas de status e responsável.
- Operações feitas no sistema serão confirmadas pela releitura da planilha, não apenas por estado local ou pelo espelho.
- Exibir estado de sincronização e falhas sem declarar sucesso antes da confirmação.

### 5. Status físico das posições de Caixas Fechadas
- Criar armazenamento compartilhado específico por endereço, separado do status das caixas, com estados `livre`, `ocupada` e `cheia`.
- Proteger o acesso para usuários aprovados e habilitar atualização entre dispositivos.
- Inicializar cada posição uma única vez; depois disso, nunca recalcular automaticamente o status após retirada ou reposição.
- Adicionar ao mapa controles para alternar o estado físico, identificação visual e indicadores de livres, ocupadas e cheias/bloqueadas.
- Mostrar Rack, Linha, Coluna, status físico, caixas, códigos e descrição ao abrir cada posição.

## Validação
- Comparar quantidade, ordem e conteúdo da lista oficial com o dropdown.
- Confirmar leitura de `DISPONÍVEL`, retirada com nome diferente da conta conectada e gravação real de `RETIRADA` + responsável.
- Confirmar alteração direta na planilha nos dois sentidos após sincronização.
- Confirmar que uma posição cheia não entra na contagem de livres e que seu estado persiste em nova sessão.
- Verificar que Código, Descrição, Endereço, fórmulas, validações e demais células permanecem inalterados.
- Testar a tela em celular e desktop, incluindo seleção da posição e operação de retirada.

## Detalhes técnicos
- A escrita na planilha será limitada às células E/F da linha validada; nenhuma atualização em lote tocará outras linhas ou colunas.
- O espelho de caixas continuará indexado pela linha original, mas não será aceito como prova de gravação.
- O status físico ficará em tabela própria, com chave pelo endereço, políticas de acesso, índices e atualização em tempo real.
