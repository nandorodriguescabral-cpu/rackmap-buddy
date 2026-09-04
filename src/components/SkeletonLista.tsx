import { Skeleton } from "@/components/ui/skeleton";

/**
 * Placeholders dos cards da Pesquisa — mesma silhueta do card real
 * (imagem à esquerda, informações à direita). Não altera o design aprovado.
 */
export function SkeletonCards({ quantos = 4 }: { quantos?: number }) {
  return (
    <ul className="space-y-3" aria-hidden>
      {Array.from({ length: quantos }).map((_, i) => (
        <li
          key={i}
          className="grid min-h-[148px] grid-cols-[110px_1fr] overflow-hidden rounded-2xl bg-card shadow-sm sm:grid-cols-[140px_1fr] md:grid-cols-[160px_1fr]"
        >
          <div className="flex h-full items-center justify-center bg-muted/60 p-2">
            <Skeleton className="h-full w-full rounded-xl" />
          </div>
          <div className="flex min-w-0 flex-col justify-between gap-2 p-3 sm:p-4">
            <div className="space-y-2">
              <Skeleton className="h-4 w-28" />
              <Skeleton className="h-3 w-3/4" />
            </div>
            <Skeleton className="h-3 w-2/3" />
            <div className="flex gap-2">
              <Skeleton className="h-5 w-24 rounded-md" />
              <Skeleton className="h-5 w-20 rounded-md" />
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}
