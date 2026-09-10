# Endereçamento Dinâmico na nuvem + aba Movimentação

## Objetivo

Manter tudo o que já funciona e evoluir três frentes: tirar o Endereçamento Dinâmico do aparelho e colocá-lo no banco central (compartilhado entre celular, tablet e computador), criar a aba Movimentação com comparação de bases e planilha de não endereçados, e acelerar a abertura do sistema até a pesquisa.

As quatro fontes continuam separadas: Base Geral, Endereçamento Oficial, Endereçamento Dinâmico e Movimentação. O dinâmico nunca altera o oficial.

## 1. Endereçamento Dinâmico compartilhado

- Guardar racks e posições dinâmicas no banco central, com identificador único e data de alteração em cada registro.
- O armazenamento no aparelho passa a ser apenas cache: abre instantâneo com o que já tem e atualiza assim que o banco responde.
- Salvar posição, mover, limpar, criar, editar e excluir rack passam a gravar no banco; a confirmação "Salvo" só aparece depois da gravação real.
- Indicador de estado no topo da aba: Sincronizado, Sincronizando, Não sincronizado (com nova tentativa automática ao voltar a internet).
- Atualização entre aparelhos em tempo real; quem estiver com a aba aberta vê a mudança sem recarregar.
- Em conflito, vence a alteração mais recente por posição, sem duplicar registros.

## 2. Pesquisa

- A Pesquisa passa a ler os endereços dinâmicos do banco (via cache), mantendo os blocos separados "Endereço oficial" e "Endereçamento dinâmico" já aprovados.
- Índices por SKU, código, descrição, rack, linha e coluna reconstruídos apenas quando algo muda, não a cada digitação.
- A barra de pesquisa exclusiva da aba Endereçamento Dinâmico é finalizada: filtra por SKU, descrição, rack, linha, coluna e posição, e destaca a célula encontrada.

## 3. Performance de abertura

- Carregar primeiro só o necessário para pesquisar; o resto entra em segundo plano.
- Reaproveitar o cache local na abertura e revalidar depois, sem reprocessar a base inteira.
- Consultas por mapa/conjunto em vez de varreduras repetidas.

## 4. Nova aba Movimentação

- Ao importar uma nova Base Geral, guardar a base anterior e comparar por SKU antes de substituir.
- Entrada: SKU novo com quantidade maior que zero, ou quantidade atual maior que a anterior (entrada = atual − anterior). Queda de quantidade é registrada como redução, nunca como entrada.
- Data: a da planilha quando existir e for confiável; senão a data da importação.
- Lista com SKU, código, descrição, quantidade adicionada, data e situação de endereçamento.
- Filtros por data, SKU, descrição, adicionados, endereçados e não endereçados.
- Indicadores: SKUs adicionados, unidades adicionadas, não endereçados, endereçados e movimentações recentes.
- Histórico preservado: importações anteriores não são apagadas.

## 5. Não endereçados e planilha para impressão

- "Não endereçado" considera apenas o Endereçamento Oficial. Ter endereço dinâmico não tira o produto da lista.
- Botão "Gerar planilha de não endereçados" cria um XLSX limpo com SKU, DESCRIÇÃO, RUA, RACK, LINHA e COLUNA — as quatro últimas em branco para preencher à mão.

## Fora deste escopo

Recebimento por nota fiscal, reposição, FEFO e dashboard geral ficam para depois; a estrutura criada agora não impede esses módulos.

## Detalhes técnicos

- Novas tabelas no banco: `racks_dinamicos` e `posicoes_dinamicas` (com grants e políticas por usuário aprovado), `base_snapshots` e `movimentacoes`.
- Realtime nas tabelas dinâmicas para propagação entre aparelhos; cache local em IndexedDB apenas como espelho.
- Nova rota `src/routes/movimentacao.tsx` e módulos `src/lib/movimentacao.ts`, `src/lib/enderecamento-dinamico-cloud.ts`; `src/lib/enderecamento-dinamico.ts` mantém tipos e cálculo de grade.
- Exportação XLSX reutilizando a biblioteca já presente no projeto.

## Validação

- Alterar um rack dinâmico em uma sessão e confirmar a atualização em outra sem recarregar.
- Pesquisar SKU com endereço oficial, dinâmico, ambos, vários dinâmicos e nenhum.
- Importar uma base nova e conferir entradas, reduções, datas e histórico.
- Conferir que produto só com endereço dinâmico continua na lista de não endereçados.
- Gerar o XLSX e conferir colunas de endereço vazias.
- Medir o tempo até a primeira pesquisa antes e depois.
