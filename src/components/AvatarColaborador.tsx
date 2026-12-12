import { useEffect, useState } from "react";
import { Loader2, UserRound } from "lucide-react";
import { renderizarAvatar, type AvatarConfig, AVATAR_PADRAO } from "@/lib/avatar-builder-api";

export type { AvatarConfig } from "@/lib/avatar-builder-api";
export { AVATAR_PADRAO } from "@/lib/avatar-builder-api";

const cache = new Map<string, Promise<string>>();

function obterSvg(config: Partial<AvatarConfig>) {
  const payload = { ...AVATAR_PADRAO, ...config };
  const key = JSON.stringify(payload);
  const existente = cache.get(key);
  if (existente) return existente;
  const requisicao = renderizarAvatar(payload).catch((error) => {
    cache.delete(key);
    throw error;
  });
  cache.set(key, requisicao);
  if (cache.size > 180) cache.delete(cache.keys().next().value as string);
  return requisicao;
}

export function AvatarColaborador({
  config,
  tamanho = 160,
  className = "",
}: {
  config?: Partial<AvatarConfig> | AvatarConfig | null;
  tamanho?: number;
  className?: string;
}) {
  const [imagem, setImagem] = useState("");
  const [carregando, setCarregando] = useState(false);

  useEffect(() => {
    let ativo = true;
    setCarregando(true);
    obterSvg(config ?? {})
      .then((svg) => {
        if (ativo) setImagem(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
      })
      .catch(() => {
        if (ativo) setImagem("");
      })
      .finally(() => {
        if (ativo) setCarregando(false);
      });
    return () => { ativo = false; };
  }, [config]);

  return (
    <div
      className={`relative flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-muted ${className}`}
      style={{ width: tamanho, height: tamanho, backgroundColor: config?.background_color || undefined }}
    >
      {imagem ? (
        <img src={imagem} alt="Avatar do colaborador" className="h-full w-full object-contain" />
      ) : carregando ? (
        <Loader2 className="size-5 animate-spin text-muted-foreground" />
      ) : (
        <UserRound className="size-8 text-muted-foreground" />
      )}
    </div>
  );
}
