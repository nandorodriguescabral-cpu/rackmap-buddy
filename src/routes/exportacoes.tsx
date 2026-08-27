import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Download, FileSpreadsheet, Loader2, Share2 } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { useApp } from "@/lib/store";
import { exportarPortaPalete, carregarPortaPalete, type PosicaoPP } from "@/lib/portapalete";
import { registrarAuditoria } from "@/lib/auditoria";

export const Route = createFileRoute("/exportacoes")({
  head: () => ({
    meta: [
      { title: "Exportações — RackMap Buddy" },
      {
        name: "description",
        content:
          "Gere a planilha de endereçamento e a do porta-palete preservando estilos, fórmulas e abas do arquivo original.",
      },
      { property: "og:title", content: "Exportações — RackMap Buddy" },
      { property: "og:description", content: "Exportação fiel ao arquivo original, em qualquer dispositivo." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Exportacoes,
});

function Exportacoes() {
  const { pronto, carregar, base, exportar, versoes } = useApp();
  const [ocupado, setOcupado] = useState<"end" | "pp" | null>(null);
  const [arquivo, setArquivo] = useState<{ nome: string; url: string } | null>(null);
  const [pp, setPp] = useState<PosicaoPP[]>([]);

  useEffect(() => {
    if (!pronto) void carregar();
  }, [pronto, carregar]);

  useEffect(() => {
    void carregarPortaPalete().then(setPp);
  }, []);

  const baixar = (r: { nome: string; url: string }) => {
    const a = document.createElement("a");
    a.href = r.url;
    a.download = r.nome;
    a.click();
    setArquivo(r);
  };

  const exportarEnderecamento = async () => {
    setOcupado("end");
    try {
      const r = await exportar();
      if (!r) {
        toast.error("Nenhuma planilha base encontrada no banco central.");
        return;
      }
      registrarAuditoria({ tipo: "exportacao", acao: "Exportação do endereçamento", detalhes: { arquivo: r.nome } });
      baixar(r);
      toast.success("Planilha de endereçamento gerada.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao exportar");
    } finally {
      setOcupado(null);
    }
  };

  const exportarPP = async () => {
    setOcupado("pp");
    try {
      const r = await exportarPortaPalete(pp);
      if (!r) {
        toast.error("Nenhuma planilha de Porta-Palete na nuvem.");
        return;
      }
      baixar(r);
      toast.success("Planilha do Porta-Palete gerada.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao exportar");
    } finally {
      setOcupado(null);
    }
  };

  const compartilhar = async () => {
    if (!arquivo) return;
    const blob = await fetch(arquivo.url).then((r) => r.blob());
    const file = new File([blob], arquivo.nome, { type: blob.type });
    if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: arquivo.nome });
    else window.open(arquivo.url, "_blank");
  };

  return (
    <AppShell title="Exportações">
      <div className="grid gap-3 md:grid-cols-2">
        <section className="rounded-xl border border-border bg-card p-4 shadow-sm">
          <FileSpreadsheet className="size-5 text-primary" />
          <h2 className="mt-2 text-sm font-semibold">Geral de Endereçamento</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            {base?.nomeArquivoOriginal ?? "Planilha original armazenada na nuvem"} — estilos, fórmulas, larguras,
            filtros e abas preservados.
          </p>
          <Button className="mt-3" onClick={() => void exportarEnderecamento()} disabled={ocupado !== null}>
            {ocupado === "end" ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}{" "}
            Exportar endereçamento
          </Button>
        </section>

        <section className="rounded-xl border border-border bg-card p-4 shadow-sm">
          <FileSpreadsheet className="size-5 text-primary" />
          <h2 className="mt-2 text-sm font-semibold">Porta-Palete</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            {pp.length ? `${pp.length} posições` : "Nenhuma posição importada"} — SKUs no formato 12345;54321, sem
            coluna de quantidade.
          </p>
          <Button className="mt-3" onClick={() => void exportarPP()} disabled={ocupado !== null || !pp.length}>
            {ocupado === "pp" ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />} Exportar
            porta-palete
          </Button>
        </section>
      </div>

      {arquivo && (
        <div className="mt-4 flex items-center justify-between gap-2 rounded-xl border border-border bg-card p-3 shadow-sm">
          <p className="truncate text-sm">{arquivo.nome}</p>
          <Button variant="outline" size="sm" onClick={() => void compartilhar()}>
            <Share2 className="size-4" /> Compartilhar
          </Button>
        </div>
      )}

      <h2 className="mt-6 text-sm font-semibold">Versões geradas</h2>
      {!versoes.length ? (
        <p className="mt-2 text-xs text-muted-foreground">Nenhuma exportação registrada ainda.</p>
      ) : (
        <ul className="mt-2 space-y-2">
          {versoes.map((v) => (
            <li key={v.id} className="rounded-xl border border-border bg-card p-3 text-sm shadow-sm">
              <p className="font-medium">
                v{v.numero} — {v.nomeArquivo}
              </p>
              <p className="text-xs text-muted-foreground">
                {new Date(v.dataHora).toLocaleString("pt-BR")} · {v.quantidadeAlteracoes} alteração(ões)
              </p>
            </li>
          ))}
        </ul>
      )}
    </AppShell>
  );
}
