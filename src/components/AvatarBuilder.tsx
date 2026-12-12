import { useMemo } from "react";
import { Check } from "lucide-react";
import { AvatarColaborador } from "@/components/AvatarColaborador";
import { AVATAR_PADRAO, OPCOES_MASCOTE, type AvatarConfig } from "@/lib/avatar-builder-api";
export function AvatarBuilder({value,onChange}:{value:Partial<AvatarConfig>;onChange:(value:AvatarConfig)=>void}) {
 const config=useMemo(()=>({...AVATAR_PADRAO,...value}),[value]);
 return <div className="space-y-4 p-4">
  <div className="flex items-center justify-between gap-2"><div><h3 className="text-sm font-semibold">Escolha seu mascote</h3><p className="text-xs text-muted-foreground">Animais 2D de frente com uniforme VD AMS.</p></div><span className="text-xs text-muted-foreground">{OPCOES_MASCOTE.length} opções</span></div>
  <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
   {OPCOES_MASCOTE.map(o=>{const selected=config.mascot_id===o.id;return <button key={o.id} type="button" aria-label={`Escolher ${o.nome}`} aria-pressed={selected} onClick={()=>onChange({...config,mascot_id:o.id})} className={`relative flex min-w-0 flex-col items-center gap-2 rounded-xl border p-2 transition-all hover:-translate-y-0.5 hover:border-primary/60 hover:bg-muted/50 ${selected?"border-primary bg-primary/5 ring-2 ring-primary/20":"border-border bg-background"}`}><AvatarColaborador config={{...config,mascot_id:o.id}} tamanho={88}/><span className="text-xs font-medium">{o.nome}</span>{selected&&<span className="absolute right-2 top-2 flex size-5 items-center justify-center rounded-full bg-primary text-primary-foreground"><Check className="size-3"/></span>}</button>})}
  </div>
  <div className="flex items-center gap-3 rounded-lg bg-muted/40 p-3"><AvatarColaborador config={config} tamanho={64}/><div><p className="text-sm font-semibold">Prévia selecionada</p><p className="text-xs text-muted-foreground">Aparecerá no perfil, histórico e movimentações após salvar.</p></div></div>
 </div>;
}
