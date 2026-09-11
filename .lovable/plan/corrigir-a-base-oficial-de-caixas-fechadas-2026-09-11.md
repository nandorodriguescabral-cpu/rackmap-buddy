# Corrigir a base oficial de Caixas Fechadas

## Objetivo
Fazer com que cada nova importação substitua integralmente a base operacional anterior. A última planilha importada será o único arquivo operacional e continuará sendo preservada para uma exportação fiel.

## Implementação

### 1. Importação como substituição integral
- Ler cabeçalhos e linhas físicas da planilha atual sem perder linhas vazias, zeros à esquerda ou referências às células originais.
- Usar exatamente código, descrição, validade, status, responsável e endereço do novo arquivo, sem reaproveitar valores da importação anterior.
- Substituir todos os registros anteriores, inclusive removendo linhas que não existem mais na nova planilha.
- Trocar o arquivo-modelo operacional somente quando a nova importação for concluída; em falha, preservar a base anterior.

### 2. Cache e estado coerentes
- Limpar fila e cache antigos após a substituição e preencher o cache com a nova base.
- Reinicializar o índice de estados físicos por espaço para não associar dados da planilha anterior às mesmas linhas da nova.
- Atualizar contagem e data da importação usando a nova base.

### 3. Endereçamento preservado
- Manter mapa, seleção de posição, seis espaços, estado livre/ocupada/cheia, retirada, reposição e validade.
- Restaurar a edição de SKU por espaço no modo de edição, atualizando somente o registro escolhido e mantendo a descrição correspondente quando ela existir na planilha atual.
- Registrar a alteração no histórico e mantê-la disponível na exportação operacional.

### 4. Duas exportações sem mistura
- Planilha operacional: partir dos bytes da última planilha importada e alterar somente as células operacionais necessárias.
- Planilha de endereçamento: manter o botão e o modelo atuais dentro de Caixas Fechadas, sem usá-la como fonte da operação.

## Validação
- Importar uma Planilha A e depois uma Planilha B com valores e quantidade de linhas diferentes; confirmar que somente B aparece.
- Confirmar que status, responsável e validade manuais de B prevalecem sobre A e que linhas exclusivas de A desaparecem.
- Exportar a planilha operacional e comparar abas, fórmulas, validações, estilos, dimensões, filtros e células não alteradas com B.
- Alterar um SKU em um espaço, salvar, atualizar a tela e confirmar a alteração na exportação operacional.
- Confirmar que a exportação de endereçamento continua separada e funcional.

## Detalhes técnicos
- A substituição será protegida por restauração da base anterior se alguma etapa falhar.
- O arquivo XLSX original continuará guardado integralmente; não será reconstruído pelo sistema.
