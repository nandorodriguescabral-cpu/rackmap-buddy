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
const POR_PAGINA = 8;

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

function AvatarOpcao({ config, selecionado, titulo, onClick }: {
  config: Partial<AvatarConfig>;
  selecionado: boolean;
  titulo: string;
  onClick: () => void;
}) {
  const configEstavel = useMemo(() => config, [JSON.stringify(config)]);
  return (
    <button type="button" onClick={onClick} title={titulo} aria-pressed={selecionado}
      className={`group min-w-0 rounded-xl border p-2 text-left transition-all hover:-translate-y-0.5 hover:border-primary/60 hover:bg-muted/60 ${selecionado ? "border-primary bg-primary/5 ring-2 ring-primary/20" : "border-border bg-background"}`}>
      <div className="flex aspect-square items-center justify-center overflow-hidden rounded-lg bg-muted/60">
        <AvatarColaborador config={configEstavel} tamanho={88} className="!h-full !w-full rounded-lg bg-transparent" />
      </div>
      <div className="mt-2 flex items-center justify-between gap-1">
        <span className="min-w-0 truncate text-[10px] font-medium">{titulo}</span>
        {selecionado && <span className="size-2 shrink-0 rounded-full bg-primary" />}
      </div>
    </button>
  );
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
  const [campoAtivo, setCampoAtivo] = useState<keyof AvatarConfig>("top");
  const [pagina, setPagina] = useState(0);

  useEffect(() => {
    let ativo = true;
    carregarCatalogoAvatar()
      .then((catalogoRecebido) => { if (ativo) setCatalogo(catalogoRecebido); })
      .catch((error) => { if (ativo) setErro(error instanceof Error ? error.message : "Falha ao carregar o catálogo."); })
      .finally(() => { if (ativo) setCarregando(false); });
    return () => { ativo = false; };
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => setPreviewConfig({ ...AVATAR_PADRAO, ...catalogo?.defaults, ...value }), 260);
    return () => window.clearTimeout(timer);
  }, [value, catalogo]);

  useEffect(() => { setPagina(0); }, [campoAtivo, genero, value.top_kind]);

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
    proximo.skin_color = TONS_PELE[Math.floor(Math.random() * TONS_PELE.length)] || AVATAR_PADRAO.skin_color;
    onChange(proximo);
  };

  const restaurar = () => onChange({ ...AVATAR_PADRAO, ...catalogo?.defaults } as AvatarConfig);

  if (carregando) return <div className="flex min-h-48 items-center justify-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Carregando peças do avatar…</div>;
  if (!catalogo || erro) return <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm"><p className="font-semibold">Não foi possível abrir o criador</p><p className="mt-1 text-muted-foreground">{erro || "Catálogo indisponível."}</p><Button className="mt-3" size="sm" variant="outline" onClick={() => { setCarregando(true); setErro(""); carregarCatalogoAvatar().then(setCatalogo).catch((e) => setErro(e.message)).finally(() => setCarregando(false)); }}>Tentar novamente</Button></div>;

  const campoSelecionado = CAMPOS.find((campo) => campo.key === campoAtivo) || CAMPOS[5]!;
  const lista = opcoes(campoAtivo);
  const atual = (value[campoAtivo] as string) || "";
  const totalItens = lista.length + 1;
  const totalPaginas = Math.max(1, Math.ceil(totalItens / POR_PAGINA));
  const itensPagina = Array.from({ length: totalItens }, (_, indice) => indice === 0 ? "" : (lista[indice - 1] ?? "")).slice(pagina * POR_PAGINA, (pagina + 1) * POR_PAGINA);

  return (
    <div className="space-y-5 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><p className="text-sm font-semibold">Personalize seu personagem</p><p className="text-xs text-muted-foreground">Escolha visualmente cada peça no catálogo.</p></div>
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
            <p className="mt-3 text-center text-[11px] text-muted-foreground">Clique em uma miniatura para experimentar a peça no personagem.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="w-full text-xs font-medium text-muted-foreground">Filtrar catálogo</span>
            {([{ value: "todos", label: "Todos" }, { value: "masculino", label: "Masculino" }, { value: "feminino", label: "Feminino" }] as const).map((item) => (
              <button key={item.value} type="button" onClick={() => setGenero(item.value)} className={`rounded-full border px-3 py-1.5 text-xs transition-colors ${genero === item.value ? "border-primary bg-primary text-primary-foreground" : "border-border hover:bg-muted"}`}>{item.label}</button>
            ))}
          </div>
        </aside>

        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {CAMPOS.map((campo) => (
              <button key={campo.key} type="button" onClick={() => setCampoAtivo(campo.key)}
                className={`rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${campoAtivo === campo.key ? "border-primary bg-primary text-primary-foreground shadow-sm" : "border-border bg-background hover:bg-muted"}`}>
                {campo.label}
              </button>
            ))}
          </div>

          {campoAtivo === "top" && (
            <div className="flex w-fit gap-1 rounded-lg bg-muted p-1">
              <button type="button" onClick={() => atualizarTipoTopo("hair")} className={`rounded-md px-3 py-1.5 text-xs ${(value.top_kind || "hair") === "hair" ? "bg-background font-medium shadow-sm" : "text-muted-foreground"}`}>Cabelo</button>
              <button type="button" onClick={() => atualizarTipoTopo("hat")} className={`rounded-md px-3 py-1.5 text-xs ${value.top_kind === "hat" ? "bg-background font-medium shadow-sm" : "text-muted-foreground"}`}>Chapéu</button>
            </div>
          )}

          <section className="space-y-3 rounded-xl border border-border p-3 sm:p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div><h3 className="text-sm font-semibold">{campoSelecionado.label}</h3><p className="text-[11px] text-muted-foreground">Selecione uma miniatura para aplicar ao avatar.</p></div>
              <span className="rounded-full bg-muted px-2.5 py-1 text-[10px] text-muted-foreground">{totalItens} opções</span>
            </div>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-4 xl:grid-cols-5">
              {itensPagina.map((item, indice) => {
                const configOpcao = { ...AVATAR_PADRAO, ...catalogo.defaults, ...value, [campoAtivo]: item };
                const escolhido = atual === item;
                return <AvatarOpcao key={item || "nenhum"} config={configOpcao} selecionado={escolhido} titulo={item ? tituloPeca(item) : "Nenhum"} onClick={() => atualizar(campoAtivo, item)} />;
              })}
            </div>
            <div className="flex items-center justify-between border-t border-border pt-3">
              <Button type="button" size="sm" variant="outline" disabled={pagina === 0} onClick={() => setPagina((p) => Math.max(0, p - 1))}><ChevronLeft className="mr-1 size-4" /> Anterior</Button>
              <span className="text-xs tabular-nums text-muted-foreground">Página {pagina + 1} de {totalPaginas}</span>
              <Button type="button" size="sm" variant="outline" disabled={pagina + 1 >= totalPaginas} onClick={() => setPagina((p) => Math.min(totalPaginas - 1, p + 1))}>Próxima <ChevronRight className="ml-1 size-4" /></Button>
            </div>
          </section>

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
