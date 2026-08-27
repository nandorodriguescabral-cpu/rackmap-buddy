import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { FileSpreadsheet, Upload } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { useApp } from "@/lib/store";
import {
  analisarBaseGeral,
  confirmarImportacao,
  historicoImportacoes,
  type PreviaImportacao,
  type RegistroImportacao,
} from "@/lib/materiais";
import { analisarEstrutura, type PreviaEstrutura } from "@/lib/estrutura";

export const Route = createFileRoute("/importacoes")({
  head: () => ({
    meta: [
      { title: "Importações — Base Geral de Materiais" },
      {
        name: "description",
        content:
          "Importe a Base Geral de Materiais com pré-visualização de novos, alterados, removidos e erros antes de confirmar.",
      },
      { property: "og:title", content: "Importações — Base Geral de Materiais" },
      { property: "og:description", content: "Pré-visualize e confirme a importação da Base Geral." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Importacoes,
});

function Importacoes() {
  const { pronto, carregar, materiais, posicoes, recarregarMateriais, aplicarEstrutura } = useApp();
  const [previa, setPrevia] = useState<PreviaImportacao | null>(null);
  const [gravando, setGravando] = useState(false);
  const [progresso, setProgresso] = useState(0);
  const [historico, setHistorico] = useState<RegistroImportacao[]>([]);
  const [estrutura, setEstrutura] = useState<PreviaEstrutura | null>(null);
  const [passo, setPasso] = useState("");
  const [aplicando, setAplicando] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const inputEstrutura = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!pronto) void carregar();
  }, [pronto, carregar]);

  useEffect(() => {
    void historicoImportacoes().then(setHistorico);
  }, []);

  const analisar = async (file: File) => {
    try {
      const skus = new Set(posicoes.filter((p) => p.codigo).map((p) => p.codigo!));
      setPrevia(analisarBaseGeral(await file.arrayBuffer(), file.name, materiais, skus));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não consegui ler a planilha");
    }
  };

  const analisarEstruturaArquivo = async (file: File) => {
    try {
      setEstrutura(analisarEstrutura(await file.arrayBuffer(), file.name, posicoes));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não consegui ler a planilha de endereçamento");
    }
  };

  const confirmarEstruturaNova = async () => {
    if (!estrutura) return;
    setAplicando(true);
    try {
      await aplicarEstrutura(estrutura, setPasso);
      setEstrutura(null);
      setHistorico(await historicoImportacoes());
      toast.success("Nova estrutura confirmada");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao aplicar a nova estrutura");
    } finally {
      setAplicando(false);
      setPasso("");
    }
  };

  const confirmar = async () => {
    if (!previa) return;
    setGravando(true);
    try {
      await confirmarImportacao(previa, (feitos, total) => setProgresso(Math.round((feitos / total) * 100)));
      await recarregarMateriais();
      setHistorico(await historicoImportacoes());
      setPrevia(null);
      toast.success("Base Geral importada");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao gravar a Base Geral");
    } finally {
      setGravando(false);
      setProgresso(0);
    }
  };

  return (
    <AppShell title="Importações">
      <section className="rounded-xl border border-border bg-card p-4">
        <h2 className="text-sm font-semibold tracking-wide uppercase">Planilha de endereçamento (estrutura)</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Fonte oficial de Ruas, Racks, Linhas, Colunas e Posições. A estrutura atual tem {posicoes.length}{" "}
          posição(ões). Nada é alterado antes da sua confirmação.
        </p>
        <input
          ref={inputEstrutura}
          type="file"
          accept=".xlsx"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void analisarEstruturaArquivo(f);
            e.target.value = "";
          }}
        />
        <Button className="mt-3" onClick={() => inputEstrutura.current?.click()}>
          <Upload className="size-4" /> Escolher planilha de endereçamento
        </Button>
      </section>

      {estrutura && (
        <section className="mt-4 rounded-xl border border-primary/50 bg-card p-4">
          <h3 className="flex items-center gap-2 text-sm font-semibold">
            <FileSpreadsheet className="size-4" /> {estrutura.nomeArquivo}
          </h3>
          <dl className="mt-3 grid grid-cols-2 gap-2 text-sm lg:grid-cols-4">
            <Item rotulo="Posições novas (total)" valor={estrutura.posicoes.length} />
            <Item rotulo="Criadas" valor={estrutura.criadas.length} />
            <Item rotulo="Removidas" valor={estrutura.removidas.length} />
            <Item rotulo="Mantidas" valor={estrutura.mantidas} />
            <Item rotulo="Ruas novas" valor={estrutura.ruasNovas.length} />
            <Item rotulo="Ruas removidas" valor={estrutura.ruasRemovidas.length} />
            <Item rotulo="Racks novos" valor={estrutura.racksNovos.length} />
            <Item rotulo="Racks removidos" valor={estrutura.racksRemovidos.length} />
          </dl>

          <table className="mt-3 w-full text-left text-xs">
            <thead className="text-[10px] text-muted-foreground uppercase">
              <tr>
                <th className="py-1">Rua</th>
                <th>Anteriores</th>
                <th>Novas</th>
                <th>Criadas</th>
                <th>Removidas</th>
              </tr>
            </thead>
            <tbody>
              {estrutura.porRua.map((r) => (
                <tr key={r.rua} className="border-t border-border">
                  <td className="py-1 font-medium">{r.rua}</td>
                  <td>{r.anteriores}</td>
                  <td>{r.novas}</td>
                  <td className="text-success">{r.criadas}</td>
                  <td className={r.removidas ? "text-destructive" : ""}>{r.removidas}</td>
                </tr>
              ))}
            </tbody>
          </table>

          {(estrutura.ruasNovas.length > 0 || estrutura.racksNovos.length > 0) && (
            <p className="mt-3 text-[11px] text-muted-foreground">
              Novos: {[...estrutura.ruasNovas, ...estrutura.racksNovos].join(" · ")}
            </p>
          )}

          {estrutura.removidasComProduto.length > 0 && (
            <div className="mt-3 rounded-lg border border-destructive/50 bg-destructive/5 p-3">
              <p className="text-[11px] font-bold text-destructive uppercase">
                ⚠ Posições removidas com produtos: {estrutura.removidasComProduto.length}
              </p>
              <ul className="mt-1 max-h-40 space-y-0.5 overflow-auto text-[11px] text-muted-foreground">
                {estrutura.removidasComProduto.map((r) => (
                  <li key={r.id}>
                    {r.endereco} · SKU {r.sku}
                  </li>
                ))}
              </ul>
              <p className="mt-1 text-[10px] text-muted-foreground">
                Os registros ficam preservados no histórico e na auditoria.
              </p>
            </div>
          )}

          {aplicando && <p className="mt-3 text-xs text-muted-foreground">{passo || "Aplicando…"}</p>}

          <div className="mt-4 flex gap-2">
            <Button variant="secondary" disabled={aplicando} onClick={() => setEstrutura(null)}>
              Cancelar
            </Button>
            <Button disabled={aplicando || !estrutura.posicoes.length} onClick={confirmarEstruturaNova}>
              Confirmar nova estrutura
            </Button>
          </div>
        </section>
      )}

      <section className="mt-4 rounded-xl border border-border bg-card p-4">
        <h2 className="text-sm font-semibold tracking-wide uppercase">Base Geral de Materiais</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Planilha com SKU, descrição e estoque. Nada é gravado antes da sua confirmação.
        </p>
        <p className="mt-2 text-xs text-muted-foreground">
          {materiais.length} material(is) na base atual.
        </p>
        <input
          ref={input}
          type="file"
          accept=".xlsx"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void analisar(f);
            e.target.value = "";
          }}
        />
        <Button className="mt-3" onClick={() => input.current?.click()}>
          <Upload className="size-4" /> Escolher planilha
        </Button>
      </section>

      {previa && (
        <section className="mt-4 rounded-xl border border-primary/50 bg-card p-4">
          <h3 className="flex items-center gap-2 text-sm font-semibold">
            <FileSpreadsheet className="size-4" /> {previa.nomeArquivo}
          </h3>
          <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
            <Item rotulo="Linhas encontradas" valor={previa.linhas} />
            <Item rotulo="Registros lidos" valor={previa.total} />
            <Item rotulo="Válidos" valor={previa.validos.length} />
            <Item rotulo="Novos" valor={previa.novos.length} />
            <Item rotulo="Alterados" valor={previa.alterados.length} />
            <Item rotulo="Removidos" valor={previa.removidos.length} />
            <Item rotulo="Erros" valor={previa.erros.length} />
            <Item rotulo="SKU duplicado" valor={previa.duplicados.length} />
            <Item rotulo="Sem endereço" valor={previa.semEndereco} />
          </dl>

          {previa.erros.length > 0 && (
            <ul className="mt-3 max-h-32 space-y-1 overflow-auto text-[11px] text-muted-foreground">
              {previa.erros.map((e, i) => (
                <li key={i}>
                  Linha {e.linha}: {e.motivo}
                </li>
              ))}
            </ul>
          )}

          {gravando && <p className="mt-3 text-xs text-muted-foreground">Gravando… {progresso}%</p>}

          <div className="mt-4 flex gap-2">
            <Button variant="secondary" disabled={gravando} onClick={() => setPrevia(null)}>
              Cancelar
            </Button>
            <Button disabled={gravando || !previa.validos.length} onClick={confirmar}>
              Confirmar importação
            </Button>
          </div>
        </section>
      )}

      <section className="mt-4">
        <h3 className="text-[11px] font-semibold text-muted-foreground uppercase">Importações recentes</h3>
        <ul className="mt-2 space-y-2">
          {historico.map((h) => (
            <li key={h.id} className="rounded-xl border border-border bg-card p-3 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate font-medium">{h.nome_arquivo}</span>
                <span className="text-[11px] text-muted-foreground">
                  {new Date(h.created_at).toLocaleString("pt-BR")}
                </span>
              </div>
              <p className="text-[11px] text-muted-foreground">
                {h.tipo_base} · {h.validos} válidos · {h.novos} novos · {h.alteracoes} alterados ·{" "}
                {h.erros} erros
              </p>
            </li>
          ))}
          {!historico.length && <li className="text-xs text-muted-foreground">Nenhuma importação ainda.</li>}
        </ul>
      </section>
    </AppShell>
  );
}

function Item({ rotulo, valor }: { rotulo: string; valor: number }) {
  return (
    <div className="rounded-lg border border-border px-3 py-2">
      <dt className="text-[10px] text-muted-foreground uppercase">{rotulo}</dt>
      <dd className="font-mono text-base font-bold">{valor}</dd>
    </div>
  );
}
