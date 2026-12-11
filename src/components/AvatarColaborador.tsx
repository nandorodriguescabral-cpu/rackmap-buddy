import { Avatar } from "@humation/react";
import { humation1 } from "@humation/assets-humation-1";

export type AvatarConfig = {
  selections: Record<string, string>;
  colors: Record<string, string>;
  background: string;
  crop?: string;
};

export const AVATAR_PADRAO: AvatarConfig = {
  selections: humation1.defaults.selections,
  colors: humation1.defaults.colors,
  background: humation1.defaults.background,
  crop: humation1.defaults.crop,
};

export const AVATAR_OPCOES = { pele: [], olhos: [], cabelo: [] };

export function AvatarColaborador({
  config,
  tamanho = 160,
  className = "",
}: {
  config?: Partial<AvatarConfig> | AvatarConfig | null;
  tamanho?: number;
  className?: string;
}) {
  const avatar: AvatarConfig = {
    ...AVATAR_PADRAO,
    ...(config ?? {}),
    selections: { ...AVATAR_PADRAO.selections, ...(config?.selections ?? {}) },
    colors: { ...AVATAR_PADRAO.colors, ...(config?.colors ?? {}) },
  };

  return (
    <div
      className={`relative flex shrink-0 items-center justify-center overflow-hidden rounded-[28%] bg-muted ${className}`}
      style={{ width: tamanho, height: tamanho }}
    >
      <Avatar
        assets={humation1}
        selections={avatar.selections}
        colors={avatar.colors}
        background={avatar.background || "transparent"}
        crop={avatar.crop}
        size="100%"
        className="block h-full w-full"
        aria-label="Avatar do colaborador"
      />
    </div>
  );
}
