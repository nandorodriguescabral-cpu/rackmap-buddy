# Separar as duas planilhas de Caixas Fechadas

## Situação atual
Hoje as duas exportações geram o mesmo arquivo: o modelo de endereçamento. A planilha operacional importada não tem exportação própria.

## O que muda

### 1. Guardar o arquivo importado
Na importação (aba Importação de Dados), o arquivo original passa a ser guardado no aparelho junto com o nome, a aba usada e as colunas reconhecidas. Ele vira o molde da exportação operacional.

### 2. Exportações → "Exportar planilha de Caixas Fechadas" (Planilha 1)
O botão da aba Exportações passa a gerar a planilha operacional: o mesmo arquivo importado, com abas, cabeçalhos, colunas e demais dados preservados, atualizando apenas, linha a linha:
- código
- validade (mês/ano)
- status/disponibilidade
- responsável pela retirada

Se ainda não houver planilha importada, o botão avisa para importar primeiro.

### 3. Caixas Fechadas → "Exportar endereçamento" (Planilha 2)
Continua igual, gerando o modelo de endereçamento já definido, sem validade, responsável ou status. Nada dessa exportação passa a depender da Planilha 1.

### 4. Responsável somente na retirada
Confirmação da regra em todo o fluxo: a retirada pede o colaborador da lista fixa de 12 nomes e grava esse nome. Reposição, mudança de código, de validade, de disponibilidade ou qualquer outra correção não escrevem no campo de responsável — e a reposição limpa esse campo.

## Detalhes técnicos
- Novo módulo `src/lib/export-caixas-operacional.ts`: lê o buffer guardado com SheetJS (`cellStyles`), localiza a linha por `sheet_row` e escreve só nas colunas mapeadas (código, validade, status, responsável), preservando o restante do arquivo.
- `src/lib/caixas-import.ts` passa a persistir `{ buffer, nomeArquivo, aba, cols }` em `idb-keyval` durante `analisarPlanilhaCaixas`/`importarBancoCaixas`, expondo `lerModeloOperacional()`.
- `src/routes/exportacoes.tsx` troca `gerarXlsxCaixas` pela exportação operacional; `src/routes/caixas-fechadas.tsx` mantém `gerarXlsxCaixas`.
- Validade escrita como texto `MM/AAAA` quando a coluna original for texto, ou como data no dia 01 quando for data.
