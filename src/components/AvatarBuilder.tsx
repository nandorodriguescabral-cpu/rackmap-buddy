import { useEffect, useMemo, useState } from "react";
import { Loader2, RotateCcw, Shuffle, ChevronLeft, ChevronRight, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AvatarColaborador } from "@/components/AvatarColaborador";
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
  return valor.toLowerCase().replaceAll("_", " ").replace(/\\b\\w/g, (letra) => letra.toUpperCase());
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
  const [previewConfig, setPreviewConfig] = useState<Partial<AvatarConfig>>({ ...AVATAR_PADRAO, ...value });
  const grupos = useMemo(() => [...new Set(CAMPOS.map((campo) => campo.grupo))], []);

  useEffect(() => {
    let ativo = true;
    carregarCatalogoAvatar()
      .then((catalogoRecebido) => {
        if (ativo) setCatalogo(catalogoRecebido);
      })
      .catch((error) => {
        if (ativo) setErro(error instanceof Error ? error.message : "Falha ao carregar o catálogo.");
      })
      .finally(() => {
        if (ativo) setCarregando(false);
      });
    return () => { ativo = false; };
  }, []);

  // Atualiza a prévia com pequeno atraso para não disparar uma requisição a cada pixel arrastado.
  useEffect(() => {
    const timer = window.setTimeout(() => setPreviewConfig({ ...AVATAR_PADRAO, ...catalogo?.defaults, ...value }), 260);
    return () => window.clearTimeout(timer);
  }, [value, catalogo]);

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

  const selecionarIndice = (campo: keyof AvatarConfig, lista: string[], indice: number) => {
    atualizar(campo, indice === 0 ? "" : lista[indice - 1] ?? "");
  };

  const indiceAtual = (campo: keyof AvatarConfig, lista: string[]) => {
    const atual = (value[campo] as string) || "";
    const encontrado = lista.indexOf(atual);
    return atual && encontrado >= 0 ? encontrado + 1 : 0;
  };

  const aleatorio = () => {
    if (!catalogo) return;
    const proximo = { ...catalogo.defaults } as AvatarConfig;
    for (const campo of CAMPOS) {
      const lista = opcoes(campo.key);
      if (lista.length) proximo[campo.key] = lista[Math.floor(Math.random() * lista.length)] as never;
    }
    const tom = TONS_PELE[Math.floor(Math.random() * TONS_PELE.length)];
    if (tom) proximo.skin_color = tom;
    onChange(proximo);
  };

  const restaurar = () => onChange({ ...AVATAR_PADRAO, ...catalogo?.defaults } as AvatarConfig);

  if (carregando) return <div className="flex min-h-48 items-center justify-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Carregando peças do avatar…</div>;
  if (!catalogo || erro) return <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm"><p className="font-semibold">Não foi possível abrir o criador</p><p className="mt-1 text-muted-foreground">{erro || "Catálogo indisponível."}</p><Button className="mt-3" size="sm" variant="outline" onClick={() => { setCarregando(true); setErro(""); carregarCatalogoAvatar().then(setCatalogo).catch((e) => setErro(e.message)).finally(() => setCarregando(false)); }}>Tentar novamente</Button></div>;

  return (
    <div className="space-y-5 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><p className="text-sm font-semibold">Personalize seu personagem</p><p className="text-xs text-muted-foreground">Arraste os controles e veja o resultado na prévia.</p></div>
        <div className="flex gap-2">
          <Button type="button" size="sm" variant="outline" onClick={aleatorio}><Shuffle className="mr-1 size-3.5" /> Aleatório</Button>
          <Button type="button" size="sm" variant="ghost" onClick={restaurar}><RotateCcw className="mr-1 size-3.5" /> Restaurar</Button>
        </div>
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(230px,0.8fr)_minmax(0,1.5fr)]">
        <aside className="space-y-3 lg:sticky lg:top-4">
          <div className="overflow-hidden rounded-2xl border border-border bg-gradient-to-b from-muted/70 to-background p-4">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Prévia ao vivo</span>
              <span className="flex items-center gap-1 text-[10px] text-primary"><Sparkles className="size-3" /> Atualização automática</span>
            </div>
            <div className="flex min-h-[250px] items-center justify-center rounded-xl bg-background/70 p-3">
              <AvatarColaborador config={previewConfig} tamanho={230} className="!h-auto !w-full max-w-[230px] bg-transparent" />
            </div>
            <p className="mt-3 text-center text-[11px] text-muted-foreground">A prévia acompanha suas escolhas sem precisar salvar cada alteração.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="w-full text-xs font-medium text-muted-foreground">Filtrar catálogo</span>
            {([{ value: "todos", label: "Todos" }, { value: "masculino", label: "Masculino" }, { value: "feminino", label: "Feminino" }] as const).map((item) => (
              <button key={item.value} type="button" onClick={() => setGenero(item.value)} className={`rounded-full border px-3 py-1.5 text-xs transition-colors ${genero === item.value ? "border-primary bg-primary text-primary-foreground" : "border-border hover:bg-muted"}`}>{item.label}</button>
            ))}
          </div>
        </aside>

        <div className="space-y-3">
          {grupos.map((grupo) => (
            <section key={grupo} className="space-y-3 rounded-xl border border-border p-3 sm:p-4">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{grupo}</h3>
              <div className="grid gap-x-5 gap-y-4 sm:grid-cols-2">
                {CAMPOS.filter((campo) => campo.grupo === grupo).map((campo) => {
                  const lista = opcoes(campo.key);
                  const indice = indiceAtual(campo.key, lista);
                  const atual = indice === 0 ? "Nenhum" : tituloPeca(lista[indice - 1] || "");
                  const maximo = Math.max(1, lista.length);
                  return (
                    <div key={campo.key} className="min-w-0 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <label htmlFor={`avatar-${campo.key}`} className="text-xs font-medium">{campo.label}</label>
                        <span className="max-w-[65%] truncate rounded-md bg-muted px-2 py-1 text-[10px] text-muted-foreground" title={atual}>{atual}</span>
                      </div>
                      {campo.key === "top" && (
                        <div className="flex gap-1 rounded-lg bg-muted p-1">
                          <button type="button" onClick={() => atualizarTipoTopo("hair")} className={`flex-1 rounded-md px-2 py-1.5 text-xs ${(value.top_kind || "hair") === "hair" ? "bg-background font-medium shadow-sm" : "text-muted-foreground"}`}>Cabelo</button>
                          <button type="button" onClick={() => atualizarTipoTopo("hat")} className={`flex-1 rounded-md px-2 py-1.5 text-xs ${value.top_kind === "hat" ? "bg-background font-medium shadow-sm" : "text-muted-foreground"}`}>Chapéu</button>
                        </div>
                      )}
                      <div className="flex items-center gap-2">
                        <button type="button" aria-label={`Opção anterior: ${campo.label}`} disabled={indice <= 0} onClick={() => selecionarIndice(campo.key, lista, indice - 1)} className="grid size-8 shrink-0 place-items-center rounded-lg border border-border hover:bg-muted disabled:opacity-30"><ChevronLeft className="size-4" /></button>
                        <input id={`avatar-${campo.key}`} type="range" min={0} max={maximo} step={1} value={Math.min(indice, maximo)} disabled={!lista.length} onChange={(event) => selecionarIndice(campo.key, lista, Number(event.target.value))} className="h-2 min-w-0 flex-1 cursor-pointer accent-primary disabled:opacity-40" aria-label={`Selecionar ${campo.label}`} />
                        <button type="button" aria-label={`Próxima opção: ${campo.label}`} disabled={indice >= lista.length} onClick={() => selecionarIndice(campo.key, lista, indice + 1)} className="grid size-8 shrink-0 place-items-center rounded-lg border border-border hover:bg-muted disabled:opacity-30"><ChevronRight className="size-4" /></button>
                      </div>
                      <div className="flex justify-between text-[10px] text-muted-foreground"><span>Nenhum</span><span>{indice} / {lista.length}</span></div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}

          <section className="space-y-3 rounded-xl border border-border p-3 sm:p-4">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Tom de pele</h3>
            <div className="flex flex-wrap items-center gap-3">
              {TONS_PELE.map((cor) => <button key={cor} type="button" aria-label={`Tom de pele ${cor}`} title={cor} onClick={() => atualizar("skin_color", cor)} className={`size-8 rounded-full border-2 transition-transform hover:scale-110 ${value.skin_color === cor ? "border-primary ring-2 ring-primary/25" : "border-border"}`} style={{ backgroundColor: cor }} />)}
            </div>
            <label className="flex items-center gap-3 text-xs"><span>Cor personalizada</span><input type="color" value={value.skin_color || "#EDC092"} onChange={(event) => atualizar("skin_color", event.target.value)} className="size-8 cursor-pointer rounded border-0 bg-transparent" /></label>
          </section>
        </div>
      </div>
      <p className="text-[11px] text-muted-foreground">O avatar é salvo no seu perfil e reaproveitado nas telas de colaboradores.</p>
    </div>
  );
}
