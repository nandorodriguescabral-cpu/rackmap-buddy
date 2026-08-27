import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Loader2, RefreshCw, ShieldCheck, HardDriveDownload } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useApp } from "@/lib/store";
import { useAuth } from "@/lib/auth";
import { criarSnapshot, listarSnapshots, resumoLocal, type ResumoLocal } from "@/lib/cloud";
import { fmt } from "@/lib/indicadores";

export const Route = createFileRoute("/configuracoes")({
  head: () => ({
    meta: [
      { title: "Configurações — RackMap Buddy" },
      {
        name: "description",
        content: "Preferências de bipagem, estado da sincronização com o banco central e backups do dispositivo.",
      },
      { property: "og:title", content: "Configurações — RackMap Buddy" },
      { property: "og:description", content: "Bipagem, sincronização e backups." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Configuracoes,
});

function Configuracoes() {
  const { pronto, carregar, config, setConfig, sincronizarDaNuvem, sincronizando, pendentes, ultimaSync } = useApp();
  const admin = useAuth((s) => s.admin);
  const [local, setLocal] = useState<ResumoLocal | null>(null);
  const [snapshots, setSnapshots] = useState<string[]>([]);
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    if (!pronto) void carregar();
  }, [pronto, carregar]);

  const atualizar = () => {
    void resumoLocal().then(setLocal);
    void listarSnapshots().then(setSnapshots);
  };
  useEffect(atualizar, []);

  const backup = async () => {
    setOcupado(true);
    try {
      await criarSnapshot("manual");
      atualizar();
      toast.success("Backup criado neste dispositivo.");
    } finally {
      setOcupado(false);
    }
  };

  return (
    <AppShell title="Configurações">
      <section className="rounded-xl border border-border bg-card p-4 shadow-sm">
        <h2 className="text-sm font-semibold">Bipagem</h2>
        <label className="mt-3 flex items-center justify-between gap-4">
          <span className="text-sm">
            Aceitar códigos que não existem na base
            <span className="block text-xs text-muted-foreground">
              Quando desligado, um SKU desconhecido é recusado com som de negado.
            </span>
          </span>
          <Switch
            checked={config.permitirCodigosNovos}
            onCheckedChange={(v) => setConfig({ permitirCodigosNovos: v })}
          />
        </label>
      </section>

      <section className="mt-4 rounded-xl border border-border bg-card p-4 shadow-sm">
        <h2 className="text-sm font-semibold">Banco central</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          {sincronizando
            ? "Sincronizando…"
            : pendentes > 0
              ? `${pendentes} alteração(ões) na fila offline`
              : ultimaSync
                ? `Sincronizado em ${new Date(ultimaSync).toLocaleString("pt-BR")}`
                : "Ainda não sincronizado neste dispositivo"}
        </p>
        <Button className="mt-3" variant="outline" onClick={() => void sincronizarDaNuvem()} disabled={sincronizando}>
          {sincronizando ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Sincronizar
          agora
        </Button>
      </section>

      <section className="mt-4 rounded-xl border border-border bg-card p-4 shadow-sm">
        <h2 className="text-sm font-semibold">Backups deste dispositivo</h2>
        {local && (
          <p className="mt-1 text-xs text-muted-foreground">
            Cache local: {fmt(local.posicoes)} posições · {fmt(local.produtos)} produtos ·{" "}
            {fmt(local.enderecados)} endereçados
          </p>
        )}
        <Button className="mt-3" variant="outline" onClick={() => void backup()} disabled={ocupado}>
          {ocupado ? <Loader2 className="size-4 animate-spin" /> : <HardDriveDownload className="size-4" />} Criar
          backup agora
        </Button>
        <ul className="mt-3 space-y-1 text-xs text-muted-foreground">
          {snapshots.slice(0, 8).map((k) => (
            <li key={k} className="font-mono">
              {k.replace("end.backup.", "")}
            </li>
          ))}
          {!snapshots.length && <li>Nenhum backup local ainda.</li>}
        </ul>
      </section>

      {admin && (
        <section className="mt-4 flex items-start gap-3 rounded-xl border border-border bg-card p-4 shadow-sm">
          <ShieldCheck className="mt-0.5 size-5 text-primary" />
          <p className="text-xs text-muted-foreground">
            Você é administrador: pode aprovar usuários em <strong>Usuários</strong> e consultar toda a auditoria em{" "}
            <strong>Histórico</strong>. O acesso anônimo ao banco está revogado.
          </p>
        </section>
      )}
    </AppShell>
  );
}
