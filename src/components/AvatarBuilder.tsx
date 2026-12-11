import { useEffect, useMemo, useState } from "react";
import { Loader2, RotateCcw, Shuffle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AVATAR_PADRAO, carregarCatalogoAvatar, type AvatarCatalog, type AvatarConfig } from "@/lib/avatar-builder-api";

const CAMPOS: { key: keyof AvatarConfig; label: string; grupo: string }[] = [
  { key: "style", label: "Formato do rosto", grupo: "Rosto" },
  { key: "eyes", label: "Olhos", grupo: "Rosto" },
  { key: "eyebrows", label: "Sobrancelhas", grupo: "Rosto" },
  { key: "nose", label: "Nariz", grupo: "Rosto" },
  { key: "mouth", label: "Boca", grupo: "Rosto" },
  { key: "top", label: "Cabelo ou chapéu", grupo: "Visual" },
  { key: "clothing", label: "Roupa", grupo: "Visual" },
  { key: "facial_hair", label: "Barba", grupo: "Visual" },
  { key: "accessory", label: "Acessórios", grupo: "Acessórios" },
  { key: "necklace", label: "Colar", grupo: "Acessórios" },
];

const TONS_PELE = ["#FEE4C6", "#F4C2A1", "#EDC092", "#D08B5B", "#A66A42", "#8D5524", "#5C3422"];

function tituloPeca(valor: string) {
  if (!valor) return "Nenhum";
  return valor.toLowerCase().replaceAll("_", " ").replace(/\b\w/g, (letra) => letra.toUpperCase());
}

function filtrarGenero(valor: string, genero: "todos" | "masculino" | "feminino") {
  if (!valor || genero === "todos") return true;
  if (valor.startsWith("MALE_")) return genero === "masculino";
  if (valor.startsWith("FEMALE_")) return genero === "feminino";
  return true;
}

export function AvatarBuilder({
  value,
  onChange,
}: {
  value: Partial<AvatarConfig>;
  onChange: (value: AvatarConfig) => void;
}) {
  const [catalogo, setCatalogo] = useState<AvatarCatalog | null>(null);
  const [genero, setGenero] = useState<"todos" | "masculino" | "feminino">("todos");
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const grupos = useMemo(() => [...new Set(CAMPOS.map((campo) => campo.grupo))], []);

  useEffect(() => {
    let ativo = true;
    carregarCatalogoAvatar()
      .then((catalogoRecebido) => {
        if (!ativo) return;
        setCatalogo(catalogoRecebido);
        onChange({ ...catalogoRecebido.defaults, ...value } as AvatarConfig);
      })
      .catch((error) => {
        if (ativo) setErro(error instanceof Error ? error.message : "Falha ao carregar o catálogo.");
      })
      .finally(() => {
        if (ativo) setCarregando(false);
      });
    return () => { ativo = false; };
    // O catálogo é carregado uma vez ao abrir a seção.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const opcoes = (campo: keyof AvatarConfig) => {
    if (!catalogo) return [];
    const chave = campo === "top" ? (value.top_kind || "hair") : campo;
    return (catalogo.options[chave] ?? []).filter((item) => filtrarGenero(item, genero));
  };

  const atualizar = (campo: keyof AvatarConfig, valor: string) => {
    onChange({ ...AVATAR_PADRAO, ...catalogo?.defaults, ...value, [campo]: valor } as AvatarConfig);
  };

  const atualizarTipoTopo = (tipo: "hair" | "hat") => {
    onChange({ ...AVATAR_PADRAO, ...catalogo?.defaults, ...value, top_kind: tipo, top: "" } as AvatarConfig);
  };

  const aleatorio = () => {
    if (!catalogo) return;
    const proximo = { ...catalogo.defaults } as AvatarConfig;
    for (const campo of CAMPOS) {
      const lista = opcoes(campo.key);
      if (lista.length) proximo[campo.key] = lista[Math.floor(Math.random() * lista.length)] as never;
    }
    proximo.skin_color = TONS_PELE[Math.floor(Math.random() * TONS_PELE.length)];
    onChange(proximo);
  };

  const restaurar = () => onChange({ ...catalogo?.defaults, ...AVATAR_PADRAO } as AvatarConfig);

  if (carregando) return <div className="flex min-h-48 items-center justify-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Carregando peças do avatar…</div>;
  if (!catalogo || erro) return <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm"><p className="font-semibold">Não foi possível abrir o criador</p><p className="mt-1 text-muted-foreground">{erro || "Catálogo indisponível."}</p><Button className="mt-3" size="sm" variant="outline" onClick={() => { setCarregando(true); setErro(""); carregarCatalogoAvatar().then(setCatalogo).catch((e) => setErro(e.message)).finally(() => setCarregando(false)); }}>Tentar novamente</Button></div>;

  return (
    <div className="space-y-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><p className="text-sm font-semibold">Personalize seu personagem</p><p className="text-xs text-muted-foreground">Escolha os detalhes para criar um avatar com a sua identidade.</p></div>
        <div className="flex gap-2">
          <Button type="button" size="sm" variant="outline" onClick={aleatorio}><Shuffle className="mr-1 size-3.5" /> Aleatório</Button>
          <Button type="button" size="sm" variant="ghost" onClick={restaurar}><RotateCcw className="mr-1 size-3.5" /> Restaurar</Button>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-medium text-muted-foreground">Catálogo:</span>
        {([{ value: "todos", label: "Todos" }, { value: "masculino", label: "Masculino" }, { value: "feminino", label: "Feminino" }] as const).map((item) => (
          <button key={item.value} type="button" onClick={() => setGenero(item.value)} className={`rounded-full border px-3 py-1.5 text-xs transition-colors ${genero === item.value ? "border-primary bg-primary text-primary-foreground" : "border-border hover:bg-muted"}`}>{item.label}</button>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {grupos.map((grupo) => (
          <section key={grupo} className="space-y-3 rounded-xl border border-border p-3">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{grupo}</h3>
            {CAMPOS.filter((campo) => campo.grupo === grupo).map((campo) => (
              <label key={campo.key} className="block space-y-1.5">
                <span className="text-xs font-medium">{campo.label}</span>
                {campo.key === "top" && (
                  <select className="mb-1 h-9 w-full rounded-md border border-input bg-background px-2 text-sm" value={value.top_kind || "hair"} onChange={(event) => atualizarTipoTopo(event.target.value as "hair" | "hat")}>
                    <option value="hair">Cabelo</option><option value="hat">Chapéu</option>
                  </select>
                )}
                <select className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" value={(value[campo.key] as string) || ""} onChange={(event) => atualizar(campo.key, event.target.value)}>
                  <option value="">Nenhum</option>
                  {opcoes(campo.key).map((item) => <option key={item} value={item}>{tituloPeca(item)}</option>)}
                </select>
              </label>
            ))}
          </section>
        ))}
        <section className="space-y-3 rounded-xl border border-border p-3 sm:col-span-2">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Tom de pele</h3>
          <div className="flex flex-wrap items-center gap-3">
            {TONS_PELE.map((cor) => <button key={cor} type="button" aria-label={`Tom de pele ${cor}`} title={cor} onClick={() => atualizar("skin_color", cor)} className={`size-8 rounded-full border-2 transition-transform hover:scale-110 ${value.skin_color === cor ? "border-primary ring-2 ring-primary/25" : "border-border"}`} style={{ backgroundColor: cor }} />)}
          </div>
          <label className="flex items-center gap-3 text-xs"><span>Cor personalizada</span><input type="color" value={value.skin_color || "#EDC092"} onChange={(event) => atualizar("skin_color", event.target.value)} className="size-8 cursor-pointer rounded border-0 bg-transparent" /></label>
        </section>
      </div>
      <p className="text-[11px] text-muted-foreground">O avatar é salvo no seu perfil e reaproveitado nas telas de colaboradores.</p>
    </div>
  );
}
