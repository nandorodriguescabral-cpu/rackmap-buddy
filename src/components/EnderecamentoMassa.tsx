import { useMemo, useState } from "react";
import { ListPlus, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { prepararLote } from "@/lib/enderecamento-massa";
import { useApp } from "@/lib/store";

export function EnderecamentoMassa() {
  const { posicoes, produtos, materiais, config, enderecarEmMassa } = useApp();
  const [aberto, setAberto] = useState(false);
  const [texto, setTexto] = useState("");
  const [rua, setRua] = useState("");
  const [posId, setPosId] = useState("");
  const [salvando, setSalvando] = useState(false);
  const ruas = [...new Set(posicoes.map((p) => p.estacao))];
  const previa = useMemo(() => prepararLote(texto, posId, posicoes, [...produtos.map((p) => p.codigo), ...materiais.map((m) => m.sku)]), [texto, posId, posicoes, produtos, materiais]);
  const bloqueado = !previa.destinoExiste || !previa.novos.length || Boolean(previa.invalidos.length || previa.conflitos.length || (previa.naoEncontrados.length && !config.permitirCodigosNovos));
  const confirmar = async () => {
    setSalvando(true);
    try {
      const resultado = await enderecarEmMassa(posId, texto);
      if (!resultado.ok) { toast.error(resultado.msg); return; }
      toast.success(`${resultado.quantidade} códigos salvos. Sincronização em andamento.`);
      setTexto("");
      setAberto(false);
    } catch {
      toast.error("Não foi possível concluir o salvamento. Confira a posição e a sincronização antes de tentar novamente.");
    } finally { setSalvando(false); }
  };
  return <Dialog open={aberto} onOpenChange={(v) => !salvando && setAberto(v)}>
    <DialogTrigger asChild><Button variant="outline" size="sm"><ListPlus className="size-4" /> Endereçamento em massa</Button></DialogTrigger>
    <DialogContent className="max-h-[90dvh] overflow-y-auto" aria-describedby={undefined}>
      <DialogHeader><DialogTitle>Endereçamento em massa</DialogTitle></DialogHeader>
      <label className="grid gap-1 text-sm">Rua
        <select aria-label="Rua de destino" className="h-10 rounded-md border border-input bg-background px-3" value={rua} disabled={salvando} onChange={(e) => { setRua(e.target.value); setPosId(""); }}>
          <option value="">Selecionar rua</option>{ruas.map((r) => <option key={r} value={r}>{r || "Sem rua"}</option>)}
        </select>
      </label>
      <label className="grid gap-1 text-sm">Posição
        <select aria-label="Posição de destino" className="h-10 rounded-md border border-input bg-background px-3" value={posId} disabled={salvando} onChange={(e) => setPosId(e.target.value)}>
          <option value="">Selecionar posição</option>{posicoes.filter((p) => p.estacao === rua).map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
        </select>
      </label>
      <label className="grid gap-1 text-sm">Lista de SKUs
        <textarea aria-label="Lista de SKUs" value={texto} disabled={salvando} onChange={(e) => setTexto(e.target.value)} className="min-h-36 w-full rounded-md border border-input bg-background p-3 font-mono" />
      </label>
      {texto && <div className="space-y-2 text-sm">
        <p>Recebidos: {previa.recebidos} · Válidos: {previa.validos.length} · Duplicados: {previa.duplicados}</p>
        <p>Já nesta posição: {previa.jaNestaPosicao.length} · Em outras posições: {new Set(previa.conflitos.map((c) => c.sku)).size} · Não encontrados: {previa.naoEncontrados.length}</p>
        {previa.invalidos.length > 0 && <p className="break-words text-destructive">Inválidos: {previa.invalidos.join("; ")}</p>}
        {previa.naoEncontrados.length > 0 && <p className="break-words text-warning">Não encontrados: {previa.naoEncontrados.join("; ")}</p>}
        {previa.conflitos.length > 0 && <ul className="max-h-32 overflow-y-auto text-destructive">{previa.conflitos.map((c) => <li key={`${c.sku}-${c.posId}`}>{c.sku} — {c.endereco}</li>)}</ul>}
        <p className="font-semibold">Prévia do endereço ({previa.novos.length} novos)</p>
        <p className="max-h-28 overflow-y-auto break-all rounded-md border border-border p-2 font-mono">{previa.codigo}</p>
      </div>}
      <Button disabled={bloqueado || salvando} onClick={() => void confirmar()}>{salvando && <Loader2 className="size-4 animate-spin" />} Confirmar endereçamento</Button>
    </DialogContent>
  </Dialog>;
}