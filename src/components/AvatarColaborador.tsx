import type { CSSProperties } from "react";
import { useId } from "react";
import { ForgeAvatar } from "humanforge/forge2d/ForgeAvatar";
import { DEFAULT_CONFIG } from "humanforge/forge2d";
import type { AvatarConfig as Forge2DConfig } from "humanforge/forge2d";

export type AvatarConfig = {
  genero: "feminino" | "masculino" | "neutro";
  pele: string;
  cabelo: string;
  penteado: "curto" | "medio" | "longo" | "cacheado" | "coque" | "careca" | "ondulado" | "crespo" | "rabo" | "franja" | "afro" | "degradê";
  olhos: string;
  acessorio: "nenhum" | "oculos" | "oculos-redondo";
  barba: "nenhuma" | "curta" | "cheia" | "bigode" | "bigode-fino" | "bigode-chevron" | "cavanhaque" | "barba-cavanhaque";
  cilios: boolean;
};
export const AVATAR_PADRAO: AvatarConfig = {
  genero: "neutro", pele: "#D99B70", cabelo: "#30251F", penteado: "curto",
  olhos: "#27364A", acessorio: "nenhum", barba: "nenhuma", cilios: false,
};
export const AVATAR_OPCOES = {
  pele: ["#F5D7BD", "#E9B995", "#D99B70", "#B87550", "#8C5138", "#593626"],
  olhos: ["#27364A", "#4C8A75", "#4A78B8", "#7652A5", "#7B5138"],
  cabelo: ["#211B19", "#493126", "#765037", "#C28B45", "#D9B66D", "#A84D38", "#77716B"],
};

export function AvatarColaborador({
  config = AVATAR_PADRAO, tamanho = 160, className = "",
}: {
  config?: Partial<AvatarConfig> | Forge2DConfig | null; tamanho?: number; className?: string;
}) {
  const forgeConfig = config && "schema" in config && config.schema === "humanforge.avatar2d"
    ? config as Forge2DConfig
    : DEFAULT_CONFIG;
  return (
    <div className={`relative flex shrink-0 items-center justify-center overflow-hidden rounded-[28%] bg-gradient-to-b from-sky-100 via-blue-100 to-slate-200 ${className}`} style={{ width: tamanho, height: tamanho }}>
      <ForgeAvatar config={forgeConfig} width="100%" style={{ height: "100%" }} fast />
    </div>
  );
  /* Legacy SVG renderer intentionally retired; legacy profile data falls back to HumanForge. */
  const a = { ...AVATAR_PADRAO, ...(config as Partial<AvatarConfig> | null) };
}
