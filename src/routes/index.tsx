import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Download,
  FileSpreadsheet,
  Map as MapIcon,
  Pencil,
  Search,
  History,
  Undo2,
  Share2,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { MigracaoNuvem } from "@/components/MigracaoNuvem";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { useApp } from "@/lib/store";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Endereçamento — Mapa de racks e exportação Excel" },
      {
        name: "description",
        content:
          "Aplicativo offline para endereçamento físico de produtos: mapa visual de 50 racks, edição por toque e exportação da planilha preservando a formatação original.",
      },
      { property: "og:title", content: "Endereçamento — Mapa visual de racks" },
      {
        property: "og:description",
        content: "Endereçe produtos direto no mapa e exporte uma nova versão da planilha .xlsx.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Painel,
});

function Painel() {
  const navigate = useNavigate();
  const {
    pronto,
    carregar,
    base,
    posicoes,
    produtos,
    alteracoes,
    config,
    setConfig,
    importar,
    desfazer,
    exportar,
    sincronizando,
    pendentes,
    ultimaSync,
  } = useApp();
  const [busca, setBusca] = useState("");
  const [exportando, setExportando] = useState(false);
  const [arquivo, setArquivo] = useState<{ nome: string; url: string } | null>(null);
  const inputFile = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!pronto) void carregar();
  }, [pronto, carregar]);

  const stats = useMemo(() => {
    const ocupadas = posicoes.filter((p) => p.codigo);
    const enderecados = new Set(ocupadas.map((p) => p.codigo!));
    return {
      produtos: produtos.length,
      enderecados: enderecados.size,
      sem: Math.max(produtos.length - enderecados.size, 0),
      indicador: ocupadas.length,
    };
  }, [posicoes, produtos]);

  const onImportar = async (file: File) => {
    if (base && !confirm("Substituir a base atual por esta planilha? O histórico será mantido.")) return;
    try {
      await importar(file);
      toast.success("Planilha carregada");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não consegui ler a planilha");
    }
  };

  const onExportar = async () => {
    setExportando(true);
    try {
      const r = await exportar();
      if (!r) toast.error("Carregue a planilha original antes de exportar.");
      else {
        setArquivo(r);
        toast.success("Planilha exportada com sucesso");
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao exportar");
    } finally {
      setExportando(false);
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
    <AppShell title="Endereçamento">
      <MigracaoNuvem />
      <form

        onSubmit={(e) => {
          e.preventDefault();
          void navigate({ to: "/pesquisa", search: { q: busca } });
        }}
        className="relative"
      >
        <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          placeholder="Pesquisar produto, código ou rack"
          className="h-12 pl-9"
        />
      </form>

      <div className="mt-4 grid grid-cols-2 gap-3">
        <Card valor={stats.indicador} rotulo={config.rotuloIndicador} destaque />
        <Card valor={stats.enderecados} rotulo="Produtos endereçados" />
        <Card valor={stats.produtos} rotulo="Produtos na base" />
        <Card valor={stats.sem} rotulo="Produtos sem endereço" />
      </div>

      <div className="mt-4 grid gap-2">
        <Button size="lg" className="h-14 justify-start text-base" onClick={() => navigate({ to: "/mapa" })}>
          <MapIcon className="size-5" /> Mapa
        </Button>
        <Button
          size="lg"
          variant="secondary"
          className="h-14 justify-start text-base"
          onClick={() => navigate({ to: "/mapa", search: { modo: "edicao" } })}
        >
          <Pencil className="size-5" /> Edição
        </Button>
        <Button
          size="lg"
          variant="secondary"
          className="h-14 justify-start text-base"
          onClick={() => navigate({ to: "/historico" })}
        >
          <History className="size-5" /> Histórico
        </Button>
      </div>

      <div className="mt-4 rounded-xl border border-border bg-card p-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold tracking-wide uppercase">Planilha base</p>
            <p className="truncate text-sm text-muted-foreground">
              {base ? base.nomeArquivoOriginal : "Nenhuma planilha carregada"}
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={() => inputFile.current?.click()}>
            <FileSpreadsheet className="size-4" /> {base ? "Trocar" : "Carregar"}
          </Button>
        </div>
        <input
          ref={inputFile}
          type="file"
          accept=".xlsx"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void onImportar(f);
            e.target.value = "";
          }}
        />
        <p className="mt-2 text-[11px] text-muted-foreground">
          A planilha original nunca é sobrescrita: a exportação cria uma cópia e altera apenas as células de
          código.
        </p>
        <p className="mt-1 flex items-center gap-1.5 text-[11px] text-muted-foreground">
          <span
            className={
              pendentes > 0
                ? "size-1.5 rounded-full bg-warning"
                : ultimaSync
                  ? "size-1.5 rounded-full bg-success"
                  : "size-1.5 rounded-full bg-muted-foreground/50"
            }
          />
          {sincronizando
            ? "Sincronizando com o banco central…"
            : pendentes > 0
              ? `${pendentes} alteração(ões) aguardando envio`
              : ultimaSync
                ? "Sincronizado com o banco central"
                : "Somente neste dispositivo"}
        </p>
      </div>


      <div className="mt-4 rounded-xl border border-border bg-card p-3">
        <div className="flex items-center justify-between">
          <p className="text-sm">
            <span className="font-semibold">{alteracoes.length}</span> alterações pendentes
          </p>
          <Button variant="ghost" size="sm" disabled={!alteracoes.length} onClick={desfazer}>
            <Undo2 className="size-4" /> Desfazer
          </Button>
        </div>
        <Button
          className="mt-2 h-14 w-full text-base"
          disabled={!base || exportando}
          onClick={() => void onExportar()}
        >
          <Download className="size-5" /> Exportar Excel
        </Button>
        {arquivo && (
          <div className="mt-3 rounded-lg border border-success/40 bg-success/10 p-3">
            <p className="text-sm font-medium">Planilha exportada com sucesso</p>
            <p className="truncate text-[11px] text-muted-foreground">{arquivo.nome}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <Button asChild size="sm">
                <a href={arquivo.url} download={arquivo.nome}>
                  Baixar
                </a>
              </Button>
              <Button size="sm" variant="secondary" onClick={() => void compartilhar()}>
                <Share2 className="size-4" /> Compartilhar
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setArquivo(null)}>
                Fechar
              </Button>
            </div>
          </div>
        )}
      </div>

      <div className="mt-4 flex items-center justify-between rounded-xl border border-border bg-card p-3">
        <div className="pr-3">
          <p className="text-sm font-medium">Aceitar códigos fora da base</p>
          <p className="text-[11px] text-muted-foreground">
            Desligado: só é possível endereçar códigos existentes na planilha.
          </p>
        </div>
        <Switch
          checked={config.permitirCodigosNovos}
          onCheckedChange={(v) => setConfig({ permitirCodigosNovos: v })}
        />
      </div>
    </AppShell>
  );
}

function Card({ valor, rotulo, destaque }: { valor: number; rotulo: string; destaque?: boolean }) {
  return (
    <div
      className={
        destaque
          ? "rounded-xl border border-primary/50 bg-primary/10 p-3"
          : "rounded-xl border border-border bg-card p-3"
      }
    >
      <p className="font-mono text-2xl font-bold">{valor.toLocaleString("pt-BR")}</p>
      <p className="text-[11px] tracking-wide text-muted-foreground uppercase">{rotulo}</p>
    </div>
  );
}
