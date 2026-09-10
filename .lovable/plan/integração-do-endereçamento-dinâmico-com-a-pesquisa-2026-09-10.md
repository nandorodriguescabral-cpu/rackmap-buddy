# Integração do Endereçamento Dinâmico com a Pesquisa

## Objetivo

Transformar a Pesquisa em uma consulta unificada de localizações, mantendo o Endereçamento Oficial e o Endereçamento Dinâmico completamente separados e sem qualquer gravação nos dados oficiais.

## Implementação

1. Criar um índice local dos racks dinâmicos por SKU, nome do rack, linha, coluna e posição, reconstruído automaticamente sempre que os dados locais forem salvos.
2. Fazer a Pesquisa carregar e acompanhar esse índice, incluindo SKUs que existam apenas nos racks dinâmicos e adicionando os campos dinâmicos ao ranking da busca.
3. Exibir, dentro de cada card, blocos distintos e discretos para “Endereço oficial” e “Endereçamento dinâmico”, preservando as informações atuais de estoque, caixas e demais fontes.
4. Permitir múltiplas localizações dinâmicas do mesmo SKU, sem tratá-las como duplicidade oficial.
5. Tornar cada localização dinâmica clicável, abrindo o rack correspondente e destacando a linha e coluna selecionadas.
6. Adicionar parâmetros validados à rota dinâmica para receber rack e posição, selecionar o rack correto, rolar até a célula e aplicar destaque visual temporário.

## Detalhes técnicos

- Os racks continuam armazenados somente no IndexedDB do aparelho.
- A atualização entre abas abertas será propagada por evento local e `BroadcastChannel`, sem sincronização com banco ou planilhas.
- O índice usa mapas por SKU e tokens normalizados para evitar percorrer todos os racks a cada pesquisa.
- A Base Geral continua sendo a fonte das informações do produto; o módulo dinâmico fornece apenas localizações adicionais.

## Validação

- Pesquisar por SKU com endereço oficial e dinâmico e confirmar os dois blocos separados.
- Confirmar múltiplos racks dinâmicos para o mesmo SKU.
- Pesquisar pelo nome do rack e pela posição dinâmica.
- Adicionar, remover, mover e excluir dados dinâmicos e verificar atualização automática na Pesquisa.
- Abrir uma localização dinâmica pela Pesquisa e confirmar seleção, rolagem e destaque da célula.