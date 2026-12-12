import { useMemo, useState } from "react";
import { Check } from "lucide-react";
import { AvatarColaborador } from "@/components/AvatarColaborador";
import { AVATAR_PADRAO, type AvatarConfig } from "@/lib/avatar-builder-api";

const ESTILOS = [
 { id:"adventurer", nome:"Aventureiro", grupo:"Personagens" },
 { id:"adventurer-neutral", nome:"Aventureiro neutro", grupo:"Personagens" },
 { id:"avataaars", nome:"Cartoon", grupo:"Personagens" },
 { id:"big-ears", nome:"Orelhas grandes", grupo:"Personagens" },
 { id:"big-ears-neutral", nome:"Orelhas neutras", grupo:"Personagens" },
 { id:"big-smile", nome:"Sorridentes", grupo:"Personagens" },
 { id:"croodles", nome:"Rabiscos", grupo:"Personagens" },
 { id:"lorelei", nome:"Ilustrado", grupo:"Personagens" },
 { id:"micah", nome:"Micah", grupo:"Personagens" },
 { id:"personas", nome:"Personas", grupo:"Personagens" },
 { id:"bottts", nome:"Robôs", grupo:"Alternativos" },
 { id:"bottts-neutral", nome:"Robôs neutros", grupo:"Alternativos" },
 { id:"fun-emoji", nome:"Emojis", grupo:"Alternativos" },
 { id:"pixel-art", nome:"Pixel art", grupo:"Alternativos" },
 { id:"pixel-art-neutral", nome:"Pixel neutro", grupo:"Alternativos" },
 { id:"thumbs", nome:"Polegares", grupo:"Alternativos" },
 { id:"toon-head", nome:"Cabeças cartoon", grupo:"Alternativos" },
] as const;
const SEMENTES = ["rack-01","rack-02","rack-03","rack-04","rack-05","rack-06","rack-07","rack-08","rack-09","rack-10","rack-11","rack-12"];

export function AvatarBuilder({value,onChange}:{value:Partial<AvatarConfig>;onChange:(value:AvatarConfig)=>void}) {
 const config=useMemo(()=>({...AVATAR_PADRAO,...value}),[value]);
 const [grupo,setGrupo]=useState<"Personagens"|"Alternativos">("Personagens");
 const [estilo,setEstilo]=useState<string>(config.dicebear_style || "adventurer");
 const opcoes=ESTILOS.filter(item=>item.grupo===grupo);
 const selecionado=ESTILOS.find(item=>item.id===estilo);
 const selecionar=(style:string,seed:string)=>{
  setEstilo(style);
  onChange({...config,mascot_id:undefined,dicebear_style:style,dicebear_seed:seed,style:"DICEBEAR"});
 };
 return <div className="space-y-4 p-4">
  <div className="flex items-center justify-between gap-2"><div><h3 className="text-sm font-semibold">Escolha seu avatar</h3><p className="text-xs text-muted-foreground">Teste os estilos da biblioteca DiceBear.</p></div><span className="text-xs text-muted-foreground">{ESTILOS.length} estilos</span></div>
  <div className="flex flex-wrap gap-2">
   {(["Personagens","Alternativos"] as const).map(item=><button key={item} type="button" onClick={()=>setGrupo(item)} className={`rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${grupo===item?"border-primary bg-primary text-primary-foreground":"border-border bg-background text-muted-foreground hover:bg-muted"}`}>{item}</button>)}
  </div>
  <div className="flex flex-wrap gap-2">
   {opcoes.map(item=><button key={item.id} type="button" onClick={()=>setEstilo(item.id)} className={`rounded-md border px-2.5 py-1.5 text-xs transition-colors ${estilo===item.id?"border-primary bg-primary/10 text-primary":"border-border bg-background hover:bg-muted"}`}>{item.nome}</button>)}
  </div>
  <div className="flex items-center justify-between"><div><p className="text-sm font-semibold">{selecionado?.nome || "Estilo selecionado"}</p><p className="text-xs text-muted-foreground">Escolha um dos modelos gerados.</p></div><span className="text-xs text-muted-foreground">12 opções</span></div>
  <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-6">
   {SEMENTES.map((seed,index)=>{const selected=config.dicebear_style===estilo&&config.dicebear_seed===seed;const preview={...config,mascot_id:undefined,dicebear_style:estilo,dicebear_seed:seed,style:"DICEBEAR"};return <button key={seed} type="button" aria-label={`Escolher avatar ${index+1}`} aria-pressed={selected} onClick={()=>selecionar(estilo,seed)} className={`relative flex min-w-0 flex-col items-center gap-2 rounded-xl border p-2 transition-all hover:-translate-y-0.5 hover:border-primary/60 hover:bg-muted/50 ${selected?"border-primary bg-primary/5 ring-2 ring-primary/20":"border-border bg-background"}`}><AvatarColaborador config={preview} tamanho={76}/><span className="text-xs font-medium">Modelo {index+1}</span>{selected&&<span className="absolute right-2 top-2 flex size-5 items-center justify-center rounded-full bg-primary text-primary-foreground"><Check className="size-3"/></span>}</button>})}
  </div>
  <div className="flex items-center gap-3 rounded-lg bg-muted/40 p-3"><AvatarColaborador config={{...config,mascot_id:undefined,dicebear_style:estilo,dicebear_seed:config.dicebear_style===estilo?config.dicebear_seed:SEMENTES[0],style:"DICEBEAR"}} tamanho={64}/><div><p className="text-sm font-semibold">Prévia do estilo</p><p className="text-xs text-muted-foreground">A escolha será exibida no perfil, histórico e movimentações após salvar.</p></div></div>
 </div>;
}
