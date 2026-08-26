import { useEffect, useState } from "react";
import { CloudUpload, Database, ShieldCheck, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import {
  estadoNuvem,
  jaMigrado,
  migrarParaNuvem,
  resumoLocal,
  type PassoMigracao,
  type RelatorioMigracao,
  type ResumoLocal,
} from "@/lib/cloud";
import { useApp } from "@/lib/store";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

/**
 * Migração assistida dos dados deste dispositivo para o banco central.
 * Nada é enviado sem confirmação e nada é apagado do aparelho.
 */
export function MigracaoNuvem() {
  const sincronizarDaNuvem = useApp((s) => s.sincronizarDaNuvem);
  const [aberto, setAberto] = useState(false);
  const [local, setLocal] = useState<ResumoLocal | null>(null);
  const [nuvemTemDados, setNuvemTemDados] = useState(false);
  const [passo, setPasso] = useState<PassoMigracao | null>(null);
  const [relatorio, setRelatorio] = useState<RelatorioMigracao | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      if (await jaMigrado()) return;
      const r = await resumoLocal();
      if (!r.temDados) return;
      try {
        const nuvem = await estadoNuvem();
        // O banco central já contém tudo o que existe neste aparelho:
        // não há o que migrar, o dispositivo apenas consome o banco.
        if (nuvem.posicoes >= r.posicoes && nuvem.produtos >= r.produtos) return;
        setNuvemTemDados(nuvem.temDados);
      } catch {
        return; // sem conexão com o banco: segue offline, sem incomodar
      }
      setLocal(r);
      setAberto(true);
    })();
  }, []);


  const migrar = async () => {
    setErro(null);
    try {
      const r = await migrarParaNuvem(setPasso);
      setRelatorio(r);
      setPasso(null);
      if (r.ok) {
        toast.success("Dados migrados para o banco central");
        await sincronizarDaNuvem();
      }
    } catch (e) {
      setPasso(null);
      setErro(e instanceof Error ? e.message : "Falha na migração");
    }
  };

  if (!local) return null;
  const emAndamento = Boolean(passo);

  return (
    <Dialog open={aberto} onOpenChange={(v) => !emAndamento && setAberto(v)}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Database className="size-5 text-primary" /> Dados locais encontrados neste dispositivo
          </DialogTitle>
          <DialogDescription>
            Nada é apagado do aparelho. Um backup completo é criado antes do envio e a operação pode
            ser revertida.
          </DialogDescription>
        </DialogHeader>

        {!relatorio && !erro && (
          <div className="space-y-3">
            <ul className="rounded-lg border border-border bg-card text-sm">
              <Linha rotulo="Posições" valor={local.posicoes} />
              <Linha rotulo="Produtos" valor={local.produtos} />
              <Linha rotulo="Endereçamentos" valor={local.enderecados} />
              <Linha rotulo="Alterações pendentes" valor={local.alteracoes} />
              <Linha
                rotulo="Planilha original"
                texto={local.temArquivo ? (local.nomeArquivo ?? "presente") : "não encontrada"}
              />
            </ul>

            {nuvemTemDados && (
              <p className="flex gap-2 rounded-lg border border-warning/40 bg-warning/10 p-2 text-[11px]">
                <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" />O banco central já
                possui dados. Os registros deste aparelho serão mesclados por posição — nenhum
                registro é excluído.
              </p>
            )}

            {passo && (
              <p className="rounded-lg border border-border bg-muted/40 p-2 text-xs">
                {passo.etapa}
                {passo.detalhe ? ` — ${passo.detalhe}` : "…"}
              </p>
            )}
          </div>
        )}

        {erro && (
          <div className="rounded-lg border border-destructive/50 bg-destructive/10 p-3 text-sm">
            <p className="font-semibold text-destructive">Migração interrompida</p>
            <p className="mt-1 text-xs text-muted-foreground">{erro}</p>
            <p className="mt-2 text-xs">
              Seus dados locais continuam intactos e o backup foi preservado. Nada foi perdido.
            </p>
          </div>
        )}

        {relatorio && (
          <div
            className={
              relatorio.ok
                ? "rounded-lg border border-success/40 bg-success/10 p-3 text-sm"
                : "rounded-lg border border-destructive/50 bg-destructive/10 p-3 text-sm"
            }
          >
            <p className="flex items-center gap-2 font-semibold">
              <ShieldCheck className="size-4" />
              {relatorio.ok ? "Migração concluída e validada" : "Divergência encontrada"}
            </p>
            <ul className="mt-2 space-y-0.5 text-xs text-muted-foreground">
              <li>
                Posições: {relatorio.local.posicoes} no aparelho → {relatorio.posicoesNoBanco} no banco
              </li>
              <li>
                Produtos: {relatorio.local.produtos} no aparelho → {relatorio.produtosNoBanco} no banco
              </li>
              <li>
                Endereçamentos: {relatorio.local.enderecados} → {relatorio.enderecadosNoBanco}
              </li>
              <li>Planilha original: {relatorio.arquivoEnviado ? "enviada" : "não enviada"}</li>
              <li className="break-all">Backup local: {relatorio.snapshot}</li>
            </ul>
            {relatorio.divergencias.map((d) => (
              <p key={d} className="mt-1 text-xs text-destructive">
                {d}
              </p>
            ))}
          </div>
        )}

        <DialogFooter className="gap-2 sm:justify-between">
          <Button variant="ghost" disabled={emAndamento} onClick={() => setAberto(false)}>
            {relatorio?.ok ? "Fechar" : "Cancelar"}
          </Button>
          {!relatorio?.ok && (
            <Button disabled={emAndamento} onClick={() => void migrar()}>
              <CloudUpload className="size-4" />
              {emAndamento ? "Migrando…" : erro ? "Tentar novamente" : "Fazer backup e migrar"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Linha({ rotulo, valor, texto }: { rotulo: string; valor?: number; texto?: string }) {
  return (
    <li className="flex items-center justify-between border-b border-border px-3 py-2 last:border-0">
      <span className="text-muted-foreground">{rotulo}</span>
      <span className="truncate pl-2 font-mono text-sm font-bold">
        {texto ?? valor?.toLocaleString("pt-BR")}
      </span>
    </li>
  );
}
