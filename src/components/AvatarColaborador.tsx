import { ForgeAvatar } from "humanforge/forge2d/ForgeAvatar";
import { DEFAULT_CONFIG } from "humanforge/forge2d";
import type { AvatarConfig as Forge2DConfig } from "humanforge/forge2d";

export type AvatarConfig = Forge2DConfig;
export const AVATAR_PADRAO: AvatarConfig = DEFAULT_CONFIG;
export const AVATAR_OPCOES = { pele: [], olhos: [], cabelo: [] };

export function AvatarColaborador({
  config = DEFAULT_CONFIG, tamanho = 160, className = "",
}: {
  config?: Partial<AvatarConfig> | AvatarConfig | null; tamanho?: number; className?: string;
}) {
  const avatar = config && "schema" in config && config.schema === "humanforge.avatar2d"
    ? config as AvatarConfig
    : DEFAULT_CONFIG;
  return (
    <div className={`relative flex shrink-0 items-center justify-center overflow-hidden rounded-[28%] bg-gradient-to-b from-sky-100 via-blue-100 to-slate-200 ${className}`} style={{ width: tamanho, height: tamanho }}>
      <ForgeAvatar config={avatar} width="100%" style={{ height: "100%" }} fast />
    </div>
  );
}
