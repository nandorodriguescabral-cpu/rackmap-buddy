import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/AppShell";

export const Route = createFileRoute("/ajuda")({
  head: () => ({
    meta: [
      { title: "Ajuda — RackMap Buddy" },
      {
        name: "description",
        content:
          "Como bipar, usar o QR do rack, operar o porta-palete e entender a diferença entre cadastro e estoque no RackMap Buddy.",
      },
      { property: "og:title", content: "Ajuda — RackMap Buddy" },
      { property: "og:description", content: "Guia rápido de operação no estoque." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Ajuda,
});

const blocos: { titulo: string; itens: string[] }[] = [
  {
    titulo: "Bipagem rápida",
    itens: [
      "Abra o Mapa em modo edição e toque na posição desejada.",
      "Bipe o código completo: o sistema registra apenas os 5 dígitos anteriores ao último (7891234567 → 23456).",
      "Som de aceito: gravado e avança sozinho para a próxima posição.",
      "Som de negado: nada foi gravado, o cursor permanece na posição.",
      "Som de atenção: o SKU já estava endereçado — a realocação é feita e o endereço anterior é informado.",
    ],
  },
  {
    titulo: "QR do rack",
    itens: [
      "Existe um QR por rack, com o texto RUA-RACK (ex.: RUA 1-05).",
      "Sem posição selecionada, bipe o QR: o rack abre e a primeira posição livre é selecionada.",
      "Em seguida bipe os produtos em sequência, sem tocar na tela.",
    ],
  },
  {
    titulo: "Cadastro não é estoque",
    itens: [
      "A quantidade em estoque vem somente da Base Geral de Produtos.",
      "SKU cadastrado com quantidade 0 é 'sem estoque' e não conta como pendência de endereçamento.",
      "'Em estoque sem endereço' = quantidade maior que zero e sem posição física.",
    ],
  },
  {
    titulo: "Porta-Palete",
    itens: [
      "Área separada, com planilha própria.",
      "Uma posição aceita vários SKUs, separados por ponto e vírgula: 12345;54321.",
      "A quantidade de caixas fica no sistema, nunca na planilha.",
      "Ao chegar a zero, o SKU sai da posição e da célula exportada.",
    ],
  },
  {
    titulo: "Offline e sincronização",
    itens: [
      "O banco central é a fonte oficial; o dispositivo mantém um cache para funcionar sem internet.",
      "Sem conexão, a bipagem continua e entra na fila; ao voltar a internet o envio é automático.",
      "Qualquer dispositivo autorizado vê os mesmos dados após o login.",
    ],
  },
];

function Ajuda() {
  return (
    <AppShell title="Ajuda">
      <div className="grid gap-3 md:grid-cols-2">
        {blocos.map((b) => (
          <section key={b.titulo} className="rounded-xl border border-border bg-card p-4 shadow-sm">
            <h2 className="text-sm font-semibold">{b.titulo}</h2>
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
