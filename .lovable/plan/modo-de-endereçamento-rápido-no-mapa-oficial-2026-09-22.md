# Modo de endereçamento rápido no mapa oficial

## Objetivo
Manter o mapa completo estável e legível, abrindo cada posição em uma janela central para consultar e endereçar produtos sem rolagem constante.

## Implementação
- Fixar largura e altura de todas as posições; mostrar apenas o primeiro código e a quantidade total no mapa.
- Abrir a posição selecionada em uma janela ampliada, com o mapa escurecido e desfocado ao fundo.
- Exibir os produtos em uma lista recolhível com código, descrição e as ações de edição já existentes.
- Incluir controles para posição anterior/próxima, linha anterior/próxima e fechar.
- Manter a janela aberta e avançar diretamente após cada endereçamento bem-sucedido.
- Preservar o mapa, status físico, limpeza, realocação, bipagem e layout interno existentes.

## Validação
- Conferir tamanho invariável com posições vazias, com um código e com muitos códigos.
- Testar abertura, fechamento e todos os sentidos de navegação.
- Testar bipagem contínua e avanço automático em celular e computador.
