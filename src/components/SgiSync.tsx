/**
 * Seção "Sincronização SGI" da aba Importação de Dados.
 *
 * Mostra status, última sincronização, histórico, token e o bookmarklet.
 * Nenhuma credencial do SGI passa por aqui: o usuário faz login no SGI
 * normalmente e o bookmarklet apenas lê a tela já aberta.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { Copy, KeyRound, RefreshCw, ShieldOff, Link2 } from "lucide-react";
import { toast } from "sonner";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/auth";
import {
  codigoBookmarklet,
  listarExecucoes,
  tokenAtivo,
  totalAlocacoes,
  type ExecucaoSgi,
  type TokenSgi,
} from "@/lib/sgi";
import { gerarTokenSgi, revogarTokensSgi } from "@/lib/sgi.functions";
import { cn } from "@/lib/utils";

const dataBr = (v: string | null) => (v ? new Date(v).toLocaleString("pt-BR") : "—");

export function SgiSync() {
  const admin = useAuth((s) => s.admin);
  const gerar = useServerFn(gerarTokenSgi);
  const revogar = useServerFn(revogarTokensSgi);

  const [token, setToken] = useState<TokenSgi | null>(null);
  const [execucoes, setExecucoes] = useState<ExecucaoSgi[]>([]);
  const [registros, setRegistros] = useState(0);
  const [novoToken, setNovoToken] = useState("");
  const [ocupado, setOcupado] = useState(false);

  const atualizar = useCallback(async () => {
    const [t, e, n] = await Promise.all([tokenAtivo(), listarExecucoes(), totalAlocacoes()]);
    setToken(t);
    setExecucoes(e);
    setRegistros(n);
  }, []);

  useEffect(() => {
    void atualizar();
  }, [atualizar]);

  const ultima = execucoes[0] ?? null;
  const ultimaOk = useMemo(() => execucoes.find((e) => e.status === "concluido") ?? null, [execucoes]);

  const endpoint =
    typeof window === "undefined" ? "" : `${window.location.origin}/api/public/sgi-sync`;

  const bookmarklet = novoToken ? codigoBookmarklet(endpoint, novoToken) : "";

  const acaoGerar = async () => {
    setOcupado(true);
    try {
      const r = await gerar({});
      setNovoToken(r.token);
      await atualizar();
      toast.success("Token gerado. Copie o bookmarklet agora — o valor não será mostrado de novo.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao gerar o token");
    } finally {
      setOcupado(false);
    }
  };

  const acaoRevogar = async () => {
    setOcupado(true);
    try {
      await revogar({});
      setNovoToken("");
      await atualizar();
      toast.success("Token revogado. A sincronização passa a ser recusada.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao revogar o token");
    } finally {
      setOcupado(false);
    }
  };

  const copiar = async (texto: string, msg: string) => {
    try {
      await navigator.clipboard.writeText(texto);
      toast.success(msg);
    } catch {
      toast.error("Não consegui copiar — selecione o texto manualmente.");
    }
  };

  return (
    <section className="mt-6 rounded-2xl border border-border bg-card p-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold tracking-tight uppercase">Sincronização SGI</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Somente leitura. O VD+/SGI continua sendo o sistema oficial — o ROCCO apenas recebe uma
            cópia dos dados da tela de Alocação de Materiais.
          </p>
        </div>
        <span
          className={cn(
            "rounded-full px-2.5 py-1 text-[10px] font-bold tracking-wide uppercase",
            !ultima
              ? "bg-muted text-muted-foreground"
              : ultima.status === "concluido"
                ? "bg-success/15 text-success"
                : "bg-destructive/15 text-destructive",
          )}
        >
          {!ultima
            ? "Nunca sincronizado"
            : ultima.status === "concluido"
              ? "🟢 Sincronização funcionando"
              : "🔴 Falha na última sincronização"}
        </span>
      </div>

      <dl className="mt-3 grid gap-2 text-xs sm:grid-cols-3">
        <div className="rounded-xl border border-border p-3">
          <dt className="text-muted-foreground">Última sincronização</dt>
          <dd className="mt-0.5 font-semibold">{dataBr(ultima?.createdAt ?? null)}</dd>
        </div>
        <div className="rounded-xl border border-border p-3">
          <dt className="text-muted-foreground">Registros do SGI</dt>
          <dd className="mt-0.5 font-semibold">{registros.toLocaleString("pt-BR")}</dd>
        </div>
        <div className="rounded-xl border border-border p-3">
          <dt className="text-muted-foreground">Último resultado</dt>
          <dd className="mt-0.5 font-semibold">
            {ultima
              ? `${ultima.atualizados} atualizados · ${ultima.importados} novos · ${ultima.ignorados} ignorados`
              : "—"}
          </dd>
        </div>
      </dl>

      {ultima && ultima.status !== "concluido" && (
        <p className="mt-2 rounded-xl border border-destructive/40 bg-destructive/5 p-3 text-xs text-destructive">
          Erro em {dataBr(ultima.createdAt)}: {ultima.mensagem || "falha desconhecida"}. Os dados
          anteriores foram preservados. Última sincronização bem-sucedida:{" "}
          {dataBr(ultimaOk?.createdAt ?? null)}.
        </p>
      )}

      {admin && (
        <div className="mt-4 rounded-xl border border-border p-3">
          <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase">
            <KeyRound className="size-3.5" /> Token de sincronização SGI
          </h3>
          <dl className="mt-2 grid gap-1 text-xs sm:grid-cols-2">
            <div className="flex justify-between gap-2">
              <dt className="text-muted-foreground">Status</dt>
              <dd className="font-medium">{token ? "Ativo" : "Sem token ativo"}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-muted-foreground">Identificação</dt>
              <dd className="font-mono">{token ? `${token.prefixo}…` : "—"}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-muted-foreground">Criado em</dt>
              <dd className="font-medium">{dataBr(token?.criadoEm ?? null)}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-muted-foreground">Última utilização</dt>
              <dd className="font-medium">{dataBr(token?.ultimoUsoEm ?? null)}</dd>
            </div>
          </dl>

          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" disabled={ocupado} onClick={() => void acaoGerar()}>
              <RefreshCw className="size-4" /> {token ? "Gerar novo token" : "Gerar token"}
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={ocupado || !token}
              onClick={() => void acaoRevogar()}
            >
              <ShieldOff className="size-4" /> Revogar token
            </Button>
          </div>

          {novoToken ? (
            <div className="mt-3 rounded-xl border border-primary/40 bg-primary/5 p-3">
              <p className="text-xs font-semibold">
                Copie o bookmarklet agora — o valor do token não será exibido novamente.
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                <Button
                  size="sm"
                  onClick={() => void copiar(bookmarklet, "Bookmarklet copiado")}
                >
                  <Copy className="size-4" /> Copiar bookmarklet “Sync ROCCO”
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void copiar(novoToken, "Token copiado")}
                >
                  <Copy className="size-4" /> Copiar token
                </Button>
              </div>
              <textarea
                readOnly
                value={bookmarklet}
                onFocus={(e) => e.currentTarget.select()}
                className="mt-2 h-24 w-full rounded-lg border border-border bg-background p-2 font-mono text-[10px]"
              />
            </div>
          ) : (
            <p className="mt-2 text-[11px] text-muted-foreground">
              O valor completo do token só aparece no momento da criação. Se perdeu, gere um novo.
            </p>
          )}
        </div>
      )}

      <div className="mt-4 rounded-xl border border-border p-3">
        <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase">
          <Link2 className="size-3.5" /> Como sincronizar pelo celular (Chrome Android)
        </h3>
        <ol className="mt-2 list-decimal space-y-1 pl-4 text-xs text-muted-foreground">
          <li>Copie o bookmarklet acima.</li>
          <li>
            No Chrome, salve qualquer página nos favoritos, abra <b>Favoritos</b>, edite o favorito,
            troque o endereço pelo texto copiado e dê o nome <b>Sync ROCCO</b>.
          </li>
          <li>Entre normalmente no SGI e faça login (o ROCCO nunca vê sua senha).</li>
          <li>Abra “Consultar Alocação de Materiais – Linha de Separação” e faça a consulta.</li>
          <li>
            Na barra de endereços, digite <b>Sync ROCCO</b> e toque no favorito que aparecer.
          </li>
          <li>Aguarde a mensagem com o resultado da sincronização.</li>
        </ol>
      </div>

      <div className="mt-4">
        <h3 className="text-xs font-bold uppercase">Histórico de sincronizações</h3>
        <ul className="mt-2 space-y-2">
          {execucoes.map((e) => (
            <li key={e.id} className="rounded-xl border border-border p-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold">{dataBr(e.createdAt)} · SGI</span>
                <span
                  className={cn(
                    "rounded-md px-2 py-0.5 text-[10px] font-bold uppercase",
                    e.status === "concluido"
                      ? "bg-success/15 text-success"
                      : "bg-destructive/15 text-destructive",
                  )}
                >
                  {e.status}
                </span>
              </div>
              <p className="mt-1 text-muted-foreground">
                {e.recebidos.toLocaleString("pt-BR")} registros · {e.atualizados} atualizados ·{" "}
                {e.importados} novos · {e.ignorados} ignorados · {e.erros} erros ·{" "}
                {(e.duracaoMs / 1000).toFixed(1)}s
              </p>
              {e.mensagem && <p className="mt-1 text-destructive">{e.mensagem}</p>}
            </li>
          ))}
          {!execucoes.length && (
            <li className="rounded-xl border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
              Nenhuma sincronização registrada até agora.
            </li>
          )}
        </ul>
      </div>
    </section>
  );
}
