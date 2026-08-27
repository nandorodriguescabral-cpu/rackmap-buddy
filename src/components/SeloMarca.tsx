import { cn } from "@/lib/utils";
import { SELO_DESCONHECIDO, type Classificacao } from "@/lib/marcas";

/** Selo discreto da marca/linha, exibido ao lado do SKU. Nunca altera o SKU. */
export function SeloMarca({
  info,
  className,
}: {
  info: Classificacao | undefined;
  className?: string;
}) {
  const selo = info?.selo || SELO_DESCONHECIDO;
  const desconhecido = selo === SELO_DESCONHECIDO;
  return (
    <span
      title={desconhecido ? "Marca não identificada" : `${info?.nome} · confiança ${info?.confianca}`}
      className={cn(
        "inline-flex size-5 shrink-0 items-center justify-center rounded border text-[10px] font-bold",
        desconhecido
          ? "border-border bg-muted text-muted-foreground"
          : "border-primary/40 bg-primary/10 text-primary",
        className,
      )}
    >
      {selo}
    </span>
  );
}
