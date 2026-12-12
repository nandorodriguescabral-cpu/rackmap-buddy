const AVATAR_API = "https://avatar-builder-rust.vercel.app/api/avatar";

export type AvatarConfig = {
  style: string;
  top_kind: "hair" | "hat";
  top: string;
  clothing: string;
  facial_hair: string;
  eyes: string;
  eyebrows: string;
  mouth: string;
  nose: string;
  accessory: string;
  necklace: string;
  skin_color: string;
  background_color?: string;
};

export type AvatarCatalog = {
  options: Record<string, string[]>;
  defaults: AvatarConfig;
  counts: Record<string, number>;
  version: number;
};

export const AVATAR_PADRAO: AvatarConfig = {
  style: "MALE_CUSTOM_STYLE_5",
  top_kind: "hair",
  top: "MALE_CUSTOM_HAIR_187",
  clothing: "MALE_CUSTOM_CLOTH_63",
  facial_hair: "",
  eyes: "MALE_DEFAULT_EYE_2",
  eyebrows: "MALE_CUSTOM_EYEBROWS_37",
  mouth: "MALE_CUSTOM_MOUTH_63",
  nose: "MALE_DEFAULT_NOSE_2",
  accessory: "",
  necklace: "",
  skin_color: "#EDC092",
};

let catalogPromise: Promise<AvatarCatalog> | null = null;

export function carregarCatalogoAvatar(): Promise<AvatarCatalog> {
  if (!catalogPromise) {
    catalogPromise = fetch(AVATAR_API)
      .then(async (response) => {
        if (!response.ok) throw new Error("Não foi possível carregar as opções de avatar.");
        return (await response.json()) as AvatarCatalog;
      })
      .catch((error) => {
        catalogPromise = null;
        throw error;
      });
  }
  return catalogPromise;
}

export async function renderizarAvatar(config: Partial<AvatarConfig>): Promise<string> {
  const response = await fetch(AVATAR_API, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...AVATAR_PADRAO, ...config }),
  });
  if (!response.ok) {
    const result = await response.json().catch(() => ({}));
    throw new Error(result.error || "Não foi possível gerar o avatar.");
  }
  return response.text();
}
