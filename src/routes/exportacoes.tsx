import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Boxes, Download, FileSpreadsheet, Loader2, Share2 } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { useApp } from "@/lib/store";
import { registrarAuditoria } from "@/lib/auditoria";
import { carregarCaixas } from "@/lib/caixas";
import { gerarPlanilhaOperacional } from "@/lib/export-caixas-operacional";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";

export const Route = createFileRoute("/exportacoes")({
  head: () => ({
    meta: [
      { title: "Exportações — VD ROCCO" },
      {
        name: "description",
        content:
          "Gere a planilha de endereçamento preservando estilos, fórmulas e abas do arquivo original.",
      },
      { property: "og:title", content: "Exportações — VD ROCCO" },
      { property: "og:description", content: "Exportação fiel ao arquivo original, em qualquer dispositivo." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Exportacoes,
});

function Exportacoes() {
  const pronto = useApp((s) => s.pronto);
  const carregar = useApp((s) => s.carregar);
  const base = useApp((s) => s.base);
  const exportar = useApp((s) => s.exportar);
  const versoes = useApp((s) => s.versoes);
  const [ocupado, setOcupado] = useState<"end" | "caixas" | null>(null);
  const [arquivo, setArquivo] = useState<{ nome: string; url: string } | null>(null);

  useEffect(() => {
    if (!pronto) void carregar();
  }, [pronto, carregar]);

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

  const exportarCaixasFechadas = async () => {
    setOcupado("caixas");
    try {
      const espacos = await carregarCaixas();
      if (!espacos.length) {
        toast.error("Nenhuma caixa fechada no banco interno. Importe a planilha na aba Importação.");
        return;
      }
      const { nome, blob } = await gerarPlanilhaOperacional(espacos);
      const url = URL.createObjectURL(blob);
      // Aguarda o registro para que o Dashboard reconheça a exportação
      // assim que o usuário voltar e possa liberar o registro da entrega.
      const { usuario, perfil } = useAuth.getState();
      if (usuario) {
        const { error } = await supabase.from("historico").insert({
          user_id: usuario.id,
          usuario_nome: perfil?.nome || perfil?.email || usuario.email || "",
          tipo: "exportacao",
          acao: "Exportação da planilha de Caixas Fechadas",
          detalhes: { arquivo: nome, registros: espacos.length },
        });
        if (error) throw error;
      }
      baixar({ nome, url });
      toast.success("Planilha de Caixas Fechadas atualizada com as alterações do sistema.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao exportar caixas fechadas");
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
          <Boxes className="size-5 text-primary" />
          <h2 className="mt-2 text-sm font-semibold">Planilha de Caixas Fechadas</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Mesma planilha importada na aba Importação de Dados, devolvida com códigos, validades,
            disponibilidade e responsáveis pelas retiradas atualizados. O endereçamento das caixas tem
            exportação própria, dentro da aba Caixas Fechadas.
          </p>
          <Button className="mt-3" onClick={() => void exportarCaixasFechadas()} disabled={ocupado !== null}>
            {ocupado === "caixas" ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}{" "}
            Exportar planilha de Caixas Fechadas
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
