import { useEffect, useMemo, useState } from "react";
import { Loader2, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AvatarColaborador } from "@/components/AvatarColaborador";
import { AVATAR_PADRAO, carregarCatalogoAvatar, type AvatarCatalog, type AvatarConfig } from "@/lib/avatar-builder-api";

const TONS_PELE = ["#FFE0BD", "#F4C7A1", "#E7AD7C", "#C98558", "#A96842", "#75452F"];
const FUNDOS = ["#DCEBFF", "#DDF4E4", "#FCE8D5", "#F5DDF2", "#E8E2FF", "#FFF1B8", "#DDECEF", "#E7E7E7", "#263B59", "#263238"];
const LIMITE_CABELOS = 10;

export function AvatarBuilder({
  value,
  onChange,
}: {
  value: Partial<AvatarConfig>;
  onChange: (value: AvatarConfig) => void;
}) {
  const [catalogo, setCatalogo] = useState<AvatarCatalog | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");

  useEffect(() => {
    let ativo = true;
    carregarCatalogoAvatar()
      .then((resultado) => { if (ativo) setCatalogo(resultado); })
      .catch((error) => { if (ativo) setErro(error instanceof Error ? error.message : "Não foi possível carregar os avatares."); })
      .finally(() => { if (ativo) setCarregando(false); });
    return () => { ativo = false; };
  }, []);

  const config = useMemo(
    () => ({ ...AVATAR_PADRAO, ...catalogo?.defaults, ...value }),
    [catalogo, value],
  );

  const cabelos = useMemo(() => {
    const opcoes = catalogo?.options?.hair ?? [];
    const prefixo = config.top.startsWith("FEMALE_") ? "FEMALE_" : "MALE_";
    const doMesmoEstilo = opcoes.filter((item) => item.startsWith(prefixo));
    return (doMesmoEstilo.length ? doMesmoEstilo : opcoes).slice(0, LIMITE_CABELOS);
  }, [catalogo, config.top]);

  const atualizar = (mudanca: Partial<AvatarConfig>) => {
    onChange({ ...config, ...mudanca } as AvatarConfig);
  };

  const restaurar = () => {
    onChange({
      ...AVATAR_PADRAO,
      ...catalogo?.defaults,
      background_color: "#DCEBFF",
    } as AvatarConfig);
  };

  if (carregando) {
    return <div className="flex min-h-40 items-center justify-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Preparando seu avatar…</div>;
  }

  if (!catalogo || erro) {
    return <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm"><p className="font-semibold">Não foi possível carregar o criador de avatar.</p><p className="mt-1 text-muted-foreground">{erro || "Catálogo indisponível."}</p><Button className="mt-3" size="sm" variant="outline" onClick={() => { setCarregando(true); setErro(""); carregarCatalogoAvatar().then(setCatalogo).catch((e) => setErro(e.message)).finally(() => setCarregando(false)); }}>Tentar novamente</Button></div>;
  }

  return (
    <div className="grid gap-5 p-4 sm:grid-cols-[220px_minmax(0,1fr)]">
      <aside className="flex flex-col items-center gap-3 sm:sticky sm:top-4 sm:self-start">
        <div className="w-full rounded-2xl border border-border bg-muted/30 p-4">
          <p className="mb-3 text-center text-xs font-semibold uppercase tracking-wider text-muted-foreground">Prévia do perfil</p>
          <div className="flex justify-center">
            <AvatarColaborador config={config} tamanho={176} className="!h-44 !w-44 !rounded-full" />
          </div>
          <p className="mt-3 text-center text-xs text-muted-foreground">Seu avatar aparecerá assim nas telas do sistema.</p>
        </div>
        <Button type="button" variant="outline" size="sm" className="w-full" onClick={restaurar}><RotateCcw className="mr-2 size-4" /> Restaurar padrão</Button>
      </aside>

      <div className="space-y-5">
        <section className="space-y-3">
          <div><h3 className="text-sm font-semibold">Tom de pele</h3><p className="text-xs text-muted-foreground">Escolha uma tonalidade para o rosto.</p></div>
          <div className="flex flex-wrap gap-3">
            {TONS_PELE.map((cor) => <button key={cor} type="button" aria-label={`Tom de pele ${cor}`} title={cor} onClick={() => atualizar({ skin_color: cor })} className={`size-9 rounded-full border-2 transition-transform hover:scale-110 ${config.skin_color === cor ? "border-primary ring-2 ring-primary/25" : "border-border"}`} style={{ backgroundColor: cor }} />)}
            <label className="flex items-center gap-2 rounded-full border border-border px-3 py-1 text-xs text-muted-foreground">Personalizar <input aria-label="Cor personalizada de pele" type="color" value={config.skin_color || "#E7AD7C"} onChange={(event) => atualizar({ skin_color: event.target.value })} className="size-6 cursor-pointer rounded-full border-0 bg-transparent p-0" /></label>
          </div>
        </section>

        <section className="space-y-3">
          <div><h3 className="text-sm font-semibold">Cabelo</h3><p className="text-xs text-muted-foreground">Opções simples, sem acessórios ou penteados extravagantes.</p></div>
          <div className="grid grid-cols-4 gap-2 sm:grid-cols-5">
            {cabelos.map((cabelo) => {
              const selecionado = config.top === cabelo;
              return <button key={cabelo} type="button" aria-label={cabelo.replaceAll("_", " ")} aria-pressed={selecionado} onClick={() => atualizar({ top_kind: "hair", top: cabelo })} className={`flex aspect-square items-center justify-center rounded-xl border p-1 transition-colors hover:bg-muted ${selecionado ? "border-primary bg-primary/5 ring-2 ring-primary/20" : "border-border bg-background"}`}>
                <AvatarColaborador config={{ ...config, top: cabelo, top_kind: "hair" }} tamanho={64} className="!h-full !w-full !rounded-full bg-transparent" />
              </button>;
            })}
            <button type="button" aria-pressed={!config.top} onClick={() => atualizar({ top: "" })} className={`flex aspect-square items-center justify-center rounded-xl border text-xs ${!config.top ? "border-primary bg-primary/5 ring-2 ring-primary/20" : "border-border"}`}>Sem cabelo</button>
          </div>
        </section>

        <section className="space-y-3">
          <div><h3 className="text-sm font-semibold">Cor do fundo</h3><p className="text-xs text-muted-foreground">Escolha a cor do círculo que destaca seu avatar.</p></div>
          <div className="flex flex-wrap gap-3">
            {FUNDOS.map((cor) => <button key={cor} type="button" aria-label={`Fundo ${cor}`} title={cor} onClick={() => atualizar({ background_color: cor } as Partial<AvatarConfig>)} className={`size-9 rounded-full border-2 transition-transform hover:scale-110 ${(config.background_color || "#DCEBFF") === cor ? "border-primary ring-2 ring-primary/25" : "border-border"}`} style={{ backgroundColor: cor }} />)}
            <label className="flex items-center gap-2 rounded-full border border-border px-3 py-1 text-xs text-muted-foreground">Outra cor <input aria-label="Escolher outra cor de fundo" type="color" value={config.background_color || "#DCEBFF"} onChange={(event) => atualizar({ background_color: event.target.value } as Partial<AvatarConfig>)} className="size-6 cursor-pointer rounded-full border-0 bg-transparent p-0" /></label>
          </div>
        </section>
      </div>
    </div>
  );
}
