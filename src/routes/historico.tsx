import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ChevronDown } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useApp } from "@/lib/store";

export const Route = createFileRoute("/historico")({
  head: () => ({
    meta: [
      { title: "Histórico de versões — Endereçamento" },
      {
        name: "description",
        content: "Todas as versões exportadas da planilha, com data, quantidade e detalhes das alterações.",
      },
      { property: "og:title", content: "Histórico de versões — Endereçamento" },
      { property: "og:description", content: "Consulte cada versão exportada e suas alterações." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Historico,
});

const fmt = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });

function Historico() {
  const { pronto, carregar, versoes, alteracoes } = useApp();
  const [aberta, setAberta] = useState<string | null>(null);

  useEffect(() => {
    if (!pronto) void carregar();
  }, [pronto, carregar]);

  return (
    <AppShell title="Histórico">
      {alteracoes.length > 0 && (
        <div className="mb-4 rounded-xl border border-primary/50 bg-primary/10 p-3">
          <p className="text-sm font-semibold">{alteracoes.length} alterações pendentes</p>
          <ul className="mt-2 space-y-1">
            {alteracoes
              .slice(-20)
              .reverse()
              .map((a) => (
                <li key={a.id} className="font-mono text-xs">
                  {a.codigo}: {a.de ?? "sem endereço"} → {a.para ?? "sem endereço"}
                </li>
              ))}
          </ul>
        </div>
      )}

      {versoes.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nenhuma versão exportada ainda.</p>
      ) : (
        <ul className="space-y-2">
          {versoes.map((v) => (
            <li key={v.id} className="rounded-xl border border-border bg-card">
              <button
                onClick={() => setAberta(aberta === v.id ? null : v.id)}
                className="flex w-full items-center justify-between gap-2 p-3 text-left"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold">
                    Versão {String(v.numero).padStart(3, "0")} · {v.quantidadeAlteracoes} alterações
                  </p>
                  <p className="text-[11px] text-muted-foreground">{fmt(v.dataHora)}</p>
                  <p className="truncate text-[11px] text-muted-foreground">{v.nomeArquivo}</p>
                </div>
                <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
              </button>
              {aberta === v.id && (
                <ul className="space-y-1 border-t border-border p-3">
                  {v.alteracoes.map((a) => (
                    <li key={a.id} className="font-mono text-xs">
                      {a.codigo}: {a.de ?? "sem endereço"} → {a.para ?? "sem endereço"}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
    </AppShell>
  );
}
