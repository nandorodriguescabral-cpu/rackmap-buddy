import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/AppShell";

export const Route = createFileRoute("/ajuda")({
  head: () => ({
    meta: [
      { title: "Ajuda — Manual operacional VD ROCCO" },
      {
        name: "description",
        content:
          "Manual completo do VD ROCCO: bipagem, endereçamento, porta-palete com 6 espaços, duplicidades, pesquisa, importação, exportação, sincronização e auditoria.",
      },
      { property: "og:title", content: "Ajuda — Manual operacional VD ROCCO" },
      {
        property: "og:description",
        content: "Guia completo de operação do estoque: linha de separação e porta-palete.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Ajuda,
});

type Bloco = { titulo: string; intro?: string; itens: string[]; destaque?: "atencao" | "ok" };

const blocos: Bloco[] = [
  {
    titulo: "1. Visão geral do VD ROCCO",
    intro: "O VD ROCCO é a representação digital do mapa físico do estoque.",
    itens: [
      "Linha de Separação: racks de picking. Cada posição guarda UM único SKU.",
      "Porta-Palete: armazenagem de caixas. Cada posição guarda ATÉ 6 SKUs.",
      "Toda a estrutura (ruas, racks, linhas e colunas) nasce das planilhas importadas — nada é fixo no sistema.",
      "Menu lateral: Painel, Mapa, Porta-Palete, Pesquisa, Produtos, Marcas, Importação, Exportações, Histórico, Usuários e Ajuda.",
      "O banco central é a fonte oficial; cada aparelho guarda um cache para funcionar sem internet.",
    ],
  },
  {
    titulo: "2. Linha de Separação — passo a passo",
    itens: [
      "1. Abra o Mapa Visual.",
      "2. Selecione a Rua.",
      "3. Selecione o Rack.",
      "4. Toque na posição desejada (seleção imediata, sem espera).",
      "5. Bipe o código completo ou digite o SKU.",
      "6. O sistema lê o código e extrai o SKU.",
      "7. Valida o SKU.",
      "8. Salva.",
      "9. Emite o som correspondente.",
      "10. Avança automaticamente para a próxima posição.",
    ],
  },
  {
    titulo: "3. Linha de Separação — ações rápidas",
    itens: [
      "PULAR POSIÇÃO: avança imediatamente para a próxima posição, sem confirmação e sem gerar alteração.",
      "LIMPAR: dentro da posição em edição, remove o SKU daquele endereço.",
      "LIMPAR RACK: remove todos os endereçamentos do rack (os produtos continuam na base).",
      "DESFAZER: botão com o contador de alterações no topo do mapa.",
      "Corrigir endereço: basta bipar o SKU na posição correta e confirmar o novo endereço.",
    ],
  },
  {
    titulo: "4. Duplicidade na Linha de Separação",
    destaque: "atencao",
    itens: [
      "Um SKU NÃO pode permanecer em dois endereços da Linha de Separação.",
      "Ao tentar endereçar um SKU que já tem endereço, o sistema toca o som de atenção e mostra o endereço atual.",
      "Opções: CANCELAR, CONFIRMAR NOVO ENDEREÇO e DUPLICAR ENDEREÇO.",
      "DUPLICAR ENDEREÇO fica bloqueado aqui, porque esta área não permite duplicidade.",
      "CONFIRMAR NOVO ENDEREÇO remove o endereço anterior, grava o novo, atualiza mapa e pesquisa e registra a auditoria.",
      "Nada é apagado do histórico.",
    ],
  },
  {
    titulo: "5. Porta-Palete — mapa dinâmico",
    itens: [
      "Os racks são criados a partir da planilha ativa e aparecem em ordem numérica crescente (1, 2, 3… 10, 11).",
      "Cada rack é um único bloco visual, com suas linhas e colunas.",
      "Endereço sempre na ordem: Rua / Porta-Palete → Rack → Linha → Coluna.",
      "Se um rack sair da planilha, ele some do mapa. Se novos racks entrarem, eles aparecem.",
      "Use as abas de Rua e os botões de Rack no topo, ou os botões Anterior/Próximo.",
    ],
  },
  {
    titulo: "6. Porta-Palete — seis espaços por posição",
    itens: [
      "Cada posição física comporta até 6 SKUs, numerados de 1 a 6.",
      "Toque na posição: o painel de operação abre na parte inferior da tela.",
      "Cada espaço aceita digitação manual e bipagem, com a mesma validação.",
      "A quantidade de caixas é do sistema, nunca da planilha. Ao chegar a zero, o SKU libera o espaço.",
      "Ao atingir 6 SKUs o sistema informa: “Esta posição atingiu a capacidade máxima de 6 SKUs.”",
      "PULAR POSIÇÃO leva imediatamente à próxima posição do rack.",
    ],
  },
  {
    titulo: "7. Porta-Palete — duplicidade permitida",
    destaque: "ok",
    itens: [
      "No Porta-Palete o MESMO SKU PODE existir em várias posições.",
      "Exemplo: 12345 em Rack 1 • Linha 1 • Coluna A e 12345 em Rack 3 • Linha 2 • Coluna C.",
      "As duas ocorrências são válidas e independentes — o primeiro endereço não é removido.",
      "Isso acontece porque o mesmo produto pode ter caixas guardadas em locais diferentes.",
      "Resumo: Linha de Separação ❌ duplicidade não permitida • Porta-Palete ✅ duplicidade permitida.",
    ],
  },
  {
    titulo: "8. Bipagem e extração do SKU",
    itens: [
      "O leitor envia o código completo; o sistema registra somente os 5 dígitos imediatamente anteriores ao último dígito.",
      "7891234567 → 23456",
      "7898765432 → 76543",
      "O operador não precisa editar o código.",
      "Leitores que funcionam como teclado são suportados: o Enter enviado pelo leitor é tratado e o foco permanece no próximo espaço.",
      "Códigos com até 5 dígitos são aceitos na digitação manual.",
    ],
  },
  {
    titulo: "9. Sons",
    itens: [
      "SUCESSO: bip curto — produto aceito e operação gravada.",
      "ERRO: som grave — código inválido ou operação recusada; nada foi gravado e o cursor permanece na posição.",
      "ATENÇÃO: som diferente — situação que exige análise, como tentativa de duplicidade na Linha de Separação ou SKU removido por zerar as caixas.",
      "O som nunca atrasa a operação.",
    ],
  },
  {
    titulo: "10. Avanço automático e Pular posição",
    itens: [
      "Após uma operação válida: SKU salvo → som de sucesso → próximo espaço/posição já selecionado.",
      "Não é necessário um novo clique.",
      "Quando a próxima posição não será utilizada, pressione PULAR POSIÇÃO.",
      "O sistema avança na hora, sem pop-up e sem esperar rede.",
    ],
  },
  {
    titulo: "11. Pesquisa",
    itens: [
      "Pesquise por SKU, descrição, rua, rack, linha, coluna ou endereço completo.",
      "Toque no resultado para abrir a posição correspondente no mapa.",
      "No Porta-Palete a busca também aceita endereço e leva direto à posição.",
      "Filtro ENDEREÇOS DUPLICADOS: mostra SKUs com mais de um endereço na Linha de Separação.",
      "O filtro exibe SKU, descrição, quantidade de endereços e a lista de endereços clicáveis.",
      "Múltiplas posições do Porta-Palete NÃO são tratadas como erro e não aparecem nesse filtro.",
    ],
  },
  {
    titulo: "12. Cadastro não é estoque",
    itens: [
      "A quantidade em estoque vem somente da Base Geral de Produtos.",
      "SKU cadastrado com quantidade 0 é “sem estoque” e não conta como pendência de endereçamento.",
      "“Em estoque sem endereço” = quantidade maior que zero e sem posição física.",
    ],
  },
  {
    titulo: "13. Importação de dados",
    itens: [
      "São três planilhas: Base Geral, Endereçamento (Linha de Separação) e Porta-Palete.",
      "Na aba Importação de Dados cada planilha tem seu cartão com status, informações, importar e apagar.",
      "Ao escolher o arquivo o sistema mostra uma pré-visualização (novos, alterados, removidos e erros) antes de confirmar.",
      "A confirmação atualiza o mapa imediatamente e guarda o arquivo original como backup.",
      "Apagar remove os dados daquela planilha do sistema; eles não voltam por cache nem por sincronização — apenas uma nova importação manual alimenta o sistema novamente.",
    ],
  },
  {
    titulo: "14. Exportação",
    itens: [
      "A exportação devolve a planilha com a estrutura, formatação e fórmulas originais preservadas.",
      "Somente as células de código/SKU são atualizadas.",
      "No Porta-Palete os vários SKUs de uma posição saem na mesma célula, separados por ponto e vírgula: 12345;54321.",
      "Cada exportação fica registrada na aba Exportações.",
    ],
  },
  {
    titulo: "15. Sincronização e operação offline",
    itens: [
      "Todos os dispositivos autorizados enxergam os mesmos dados após o login.",
      "Durante a bipagem o sistema nunca espera a internet: processa localmente, atualiza a tela, emite o som e avança.",
      "Sem conexão as alterações entram em uma fila local persistente.",
      "Ao voltar a internet a fila é enviada automaticamente em segundo plano.",
    ],
  },
  {
    titulo: "16. Auditoria",
    itens: [
      "O sistema registra usuário, data, hora, SKU, setor, posição anterior, nova posição e ação.",
      "Também registra duplicidade detectada, duplicidade bloqueada, duplicidade permitida no Porta-Palete, novo endereço, remoção e reversão.",
      "Desfazer uma operação não apaga o histórico: a reversão também é registrada.",
      "Consulte tudo na aba Histórico.",
    ],
  },
  {
    titulo: "17. Layout interno e subendereçamento",
    intro:
      "Use quando UMA posição física da planilha guarda vários espaços menores. A posição oficial continua a mesma; o subendereço pertence ao VD ROCCO.",
    itens: [
      "Abra a aba LAYOUT INTERNO e escolha Rua → Rack → Linha → Coluna (a lista vem sempre da planilha ativa).",
      "No mapa, segure (toque longo) uma posição para criar ou abrir o layout interno dela.",
      "Defina a grade, por exemplo 3 linhas × 4 colunas: as subposições recebem os nomes A1, A2, A3, A4, B1… C4.",
      "Cada subposição recebe um SKU: toque nela e bipe ou digite o código; o foco avança sozinho para a próxima subposição livre.",
      "Bipar o mesmo SKU novamente na mesma subposição soma +1 caixa; os botões + e − ajustam a quantidade e zero remove o SKU.",
      "O endereço completo fica: Rua 1 → Rack 10 → Linha 3 → Coluna B → A2.",
      "É possível redimensionar a grade depois (os SKUs de subposições que deixam de existir são liberados) e excluir o layout sem tocar na planilha.",
      "SINCRONIZAR COM PLANILHA desligado = a estrutura fica SOMENTE NO VD ROCCO; a planilha oficial nunca é sobrescrita em silêncio.",
      "A pesquisa da própria aba encontra qualquer SKU dentro dos layouts internos e mostra o subendereço exato.",
    ],
    destaque: "ok",
  },
];


const cor = {
  atencao: "border-warning/60 bg-warning/5",
  ok: "border-success/60 bg-success/5",
} as const;

function Ajuda() {
  return (
    <AppShell title="Ajuda">
      <p className="text-sm text-muted-foreground">
        Manual operacional completo do VD ROCCO. Cada seção descreve exatamente como o sistema se comporta
        na operação.
      </p>
      <div className="mt-3 grid gap-3 md:grid-cols-2">
        {blocos.map((b) => (
          <section
            key={b.titulo}
            className={`rounded-xl border p-4 shadow-sm ${b.destaque ? cor[b.destaque] : "border-border bg-card"}`}
          >
            <h2 className="text-sm font-semibold">{b.titulo}</h2>
            {b.intro && <p className="mt-1 text-xs text-muted-foreground">{b.intro}</p>}
            <ul className="mt-2 list-disc space-y-1.5 pl-4 text-sm text-muted-foreground">
              {b.itens.map((i) => (
                <li key={i}>{i}</li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </AppShell>
  );
}
