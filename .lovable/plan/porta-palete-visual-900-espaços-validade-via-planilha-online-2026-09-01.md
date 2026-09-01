# Porta-Palete Visual (900 espaços) + Validade via planilha online

## O que a planilha traz (já verificado)

Planilha "25215 Paranaguá - Estoque Caixas Fechadas":

- Aba **Endereçamento**: 900 linhas úteis (linha 2 a 901), colunas
  `Código | Descrição | Validade | Endereço | Status | Responsável`.
- Endereços no formato `Rack1-1A` … `Rack6-5E`: **6 racks × 5 linhas × 5 colunas = 150 posições**,
  cada uma ocupando **6 linhas consecutivas = 6 espaços** → exatamente 900 espaços.
- Validade gravada como data (mês/ano). Status: `Disponivel` / `Retirado`. Responsável: nome livre.
- Aba **Base** (oculta): 32 mil materiais (Código / Nome) — serve de validação de SKU.

Isso significa que cada célula da planilha tem posição fixa: espaço *k* do endereço *n*
é sempre a linha `2 + (n-1)*6 + (k-1)`. A escrita é cirúrgica, sem reordenar nada.

## O que será construído

### 1. Fonte online (Google Sheets) no ROCCO
- Módulo servidor `src/lib/planilha-online.functions.ts` com leitura e escrita via gateway
  (credenciais só no servidor, nunca no navegador).
- Leitura: 900 linhas → estrutura Rack/Linha/Coluna/Espaço com SKU, descrição, validade,
  status e responsável.
- Escrita: atualização por faixa exata (`Endereçamento!A{linha}:F{linha}`), preservando
  as demais células e a formatação.
- Cache local (IndexedDB) para funcionamento offline + fila de pendências reenviada
  quando a internet volta, no mesmo padrão já usado no Porta-Palete atual.

### 2. Mapa visual do Porta-Palete
- Nova tela derivada 100% da planilha (nada fixo no código): Rack 1…6, linhas exibidas de
  5 para 1 (de cima para baixo), colunas A…E, e cada posição com seus 6 espaços.
- Cores por estado do espaço: vazio, ocupado, atenção de validade, vencido, retirado.
- Modo **Visualização** e modo **Edição** (igual ao Porta-Palete atual).
- Bipagem/digitação: 5 dígitos → valida na Base Geral → grava → avança automático
  espaço 1→6 e depois para a próxima posição; sons de sucesso/erro e auditoria,
  seguindo as regras já existentes do sistema.
- Campo de validade (mês/ano) por espaço e botão para marcar `Retirado`.
- Responsável preenchido automaticamente com o usuário logado.

### 3. Controle de validade
- Regras: **Vencido** (data já passada), **Crítico** (≤ 3 meses), **Atenção** (≤ 6 meses),
  **OK** acima disso.
- Painel de validade: lista ordenada do mais próximo do vencimento, com endereço,
  SKU, descrição e filtro por rack.
- Contadores de vencidos/críticos no Painel principal.

### 4. Pesquisa
- SKUs desta planilha entram na Pesquisa Inteligente junto com Separação, Porta-Palete
  e Layout Interno, mostrando endereço (`Rack3-2C • espaço 4`) e validade.

## Detalhes técnicos

- Leitura/escrita sempre por função de servidor (`createServerFn`); o app nunca vê a chave.
- Mapeamento linha↔espaço calculado a partir da ordem dos blocos de 6 linhas lidos da aba,
  não fixado no código — se a planilha crescer para mais racks, o mapa cresce junto.
- Escrita em lote (`values:batchUpdate`) quando houver várias alterações pendentes.
- Tabela de espelho no banco central (`caixas_fechadas`) para leitura instantânea offline
  e para não depender do Google em cada abertura do app; a planilha continua sendo a
  fonte oficial e é atualizada a cada alteração.
- Sincronização: botão "Sincronizar planilha" + sincronização automática ao abrir a tela.

## Fora do escopo desta etapa
- Alterar a Linha de Separação, o Porta-Palete antigo (baseado em .xlsx) ou a importação atual.
  Se preferir, o Porta-Palete antigo pode ser aposentado depois que este novo estiver validado.
