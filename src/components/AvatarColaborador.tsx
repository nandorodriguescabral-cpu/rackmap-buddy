import type { CSSProperties } from "react";
import { useId } from "react";
import { ForgeAvatar } from "humanforge/forge2d/ForgeAvatar";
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
  if (config && "schema" in config && config.schema === "humanforge.avatar2d") {
    return (
      <div className={`relative flex shrink-0 items-center justify-center overflow-hidden rounded-[28%] bg-gradient-to-b from-sky-100 via-blue-100 to-slate-200 ${className}`} style={{ width: tamanho, height: tamanho }}>
        <ForgeAvatar config={config as Forge2DConfig} width="100%" style={{ height: "100%" }} fast />
      </div>
    );
  }
  const a = { ...AVATAR_PADRAO, ...(config as Partial<AvatarConfig> | null) };
  const gradId = useId().replace(/:/g, "");
  const longo = ["longo", "medio", "ondulado", "rabo"].includes(a.penteado);
  const cacheado = ["cacheado", "crespo", "afro"].includes(a.penteado);
  const coque = a.penteado === "coque";
  const careca = a.penteado === "careca";
  const feminino = a.genero === "feminino";
  const estilo = { width: tamanho, height: tamanho } as CSSProperties;
  const olhoY = 86;
  return (
    <div className={`relative flex shrink-0 items-center justify-center overflow-hidden rounded-[28%] bg-gradient-to-b from-sky-100 via-blue-100 to-slate-200 ${className}`} style={estilo}>
      <svg viewBox="0 0 180 190" role="img" aria-label="Avatar personalizado do colaborador" className="h-full w-full">
        <defs>
          <linearGradient id={`uniforme-${gradId}`} x1="0" x2="1" y1="0" y2="1"><stop offset="0" stopColor="#292929"/><stop offset=".55" stopColor="#111111"/><stop offset="1" stopColor="#050505"/></linearGradient>
          <linearGradient id={`pele-${gradId}`} x1="0" x2="1" y1="0" y2="1"><stop offset="0" stopColor="#FFFFFF" stopOpacity=".24"/><stop offset="1" stopColor="#71351F" stopOpacity=".10"/></linearGradient>
        </defs>
        <ellipse cx="90" cy="181" rx="64" ry="10" fill="#64748b" opacity=".16"/>
        {/* Corpo pequeno e arredondado */}
        <path d="M24 190 Q27 139 61 133 Q90 124 119 133 Q153 139 156 190Z" fill={`url(#uniforme-${gradId})`}/>
        <path d="M70 132 L90 151 L110 132 L103 190 L77 190Z" fill="#202020"/>
        <path d="M79 135 L90 146 L101 135" fill="none" stroke="#555555" strokeWidth="2.2" strokeLinecap="round"/>
        <rect x="77" y="116" width="26" height="27" rx="12" fill={a.pele}/>
        {/* Cabelo atrás da cabeça */}
        {longo && <path d={a.penteado === "rabo" ? "M48 75 Q39 22 90 17 Q139 18 134 78 L124 91 Q145 105 145 133 Q136 150 124 136 L118 76 L62 76 L62 139 Q49 151 42 132Z" : "M43 83 Q35 26 77 18 Q126 8 139 56 Q147 93 135 143 Q126 153 116 137 L117 76 L62 76 L62 139 Q49 151 42 132Z"} fill={a.cabelo}/>}
        {cacheado && <g fill={a.cabelo}>{Array.from({length:a.penteado === "afro" ? 25 : a.penteado === "crespo" ? 18 : 7},(_,i)=><circle key={i} cx={a.penteado === "afro" ? 43+(i%9)*11 : 49+(i%7)*13} cy={a.penteado === "afro" ? 19+Math.floor(i/9)*10 : 30+Math.floor(i/7)*12} r={a.penteado === "afro" ? 9 : a.penteado === "crespo" ? 8.5 : 16}/>)}</g>}
        {a.penteado === "ondulado" && <path d="M46 45 Q56 32 63 43 Q72 54 80 39 Q91 25 100 41 Q111 55 119 40 Q129 33 135 52" fill="none" stroke={a.cabelo} strokeWidth="8" strokeLinecap="round"/>}
        {a.penteado === "franja" && <path d="M48 69 Q47 18 91 17 Q132 17 135 67 Q120 57 111 70 Q99 82 91 67 Q78 53 67 73 Q57 82 48 69Z" fill={a.cabelo}/>}
        {a.penteado === "degradê" && <path d="M47 68 Q48 17 91 17 Q132 17 135 68 L124 75 Q119 48 91 48 Q62 48 57 75Z" fill={a.cabelo}/>}
        {coque && <><circle cx="111" cy="19" r="18" fill={a.cabelo}/><path d="M47 79 Q40 20 90 18 Q139 19 133 81 L119 88 L61 88Z" fill={a.cabelo}/></>}
        {!careca && !longo && !cacheado && !coque && !["franja","degradê"].includes(a.penteado) && <path d="M47 82 Q39 17 90 17 Q143 18 133 83 L119 70 Q91 49 61 72Z" fill={a.cabelo}/>}
        {/* Cabeça grande estilo cartoon */}
        <ellipse cx="90" cy="82" rx={feminino ? 43 : 45} ry="53" fill={a.pele}/>
        <ellipse cx="90" cy="82" rx={feminino ? 43 : 45} ry="53" fill={`url(#pele-${gradId})`}/>
        <ellipse cx="46" cy="88" rx="8" ry="12" fill={a.pele}/>
        <ellipse cx="134" cy="88" rx="8" ry="12" fill={a.pele}/>
        {/* Franja */}
        {!careca && !longo && !cacheado && !coque && !["franja","degradê"].includes(a.penteado) && <path d="M46 72 Q47 16 91 17 Q133 17 135 66 Q119 47 99 47 Q72 44 53 69Z" fill={a.cabelo}/>}
        {(longo || a.penteado === "degradê") && <path d="M47 68 Q48 17 91 17 Q131 17 135 67 Q117 47 91 48 Q67 48 47 68Z" fill={a.cabelo}/>}
        {/* Sobrancelhas e olhos grandes */}
        <path d="M61 69 Q73 60 85 68 M96 68 Q108 60 120 69" stroke={a.cabelo} strokeWidth="4.5" strokeLinecap="round" fill="none"/>
        <ellipse cx="75" cy={olhoY} rx="9" ry="12" fill="#FFFFFF"/>
        <ellipse cx="106" cy={olhoY} rx="9" ry="12" fill="#FFFFFF"/>
        <ellipse cx="77" cy={olhoY + 1} rx="5.8" ry="8.5" fill={a.olhos}/>
        <ellipse cx="104" cy={olhoY + 1} rx="5.8" ry="8.5" fill={a.olhos}/>
        <ellipse cx="78.5" cy="82" rx="2.5" ry="3" fill="#FFFFFF"/>
        <ellipse cx="105.5" cy="82" rx="2.5" ry="3" fill="#FFFFFF"/>
        <circle cx="79" cy="92" r="1.3" fill="#172033"/>
        <circle cx="103" cy="92" r="1.3" fill="#172033"/>
        {a.cilios && <g fill="none" stroke="#34231F" strokeWidth="1.8" strokeLinecap="round"><path d="M67 77 L63 72 M72 75 L70 69 M78 75 L78 69 M83 77 L86 72 M98 77 L95 72 M103 75 L103 69 M109 75 L111 69 M114 77 L118 72"/></g>}
        {/* Bochechas e nariz */}
        <ellipse cx="59" cy="105" rx="10" ry="5.5" fill="#F28C8C" opacity=".28"/>
        <ellipse cx="121" cy="105" rx="10" ry="5.5" fill="#F28C8C" opacity=".28"/>
        <path d="M88 96 Q84 105 90 106" stroke="#A96E54" strokeWidth="2" strokeLinecap="round" fill="none"/>
        <path d="M78 115 Q90 126 103 114" stroke="#9F4548" strokeWidth="3.5" strokeLinecap="round" fill="none"/>
        <path d="M82 115 Q90 119 99 115" stroke="#FFFFFF" strokeWidth="1.5" strokeLinecap="round" fill="none"/>
        {/* Opções de barba, bigode e cavanhaque */}
        {a.barba === "curta" && <path d="M58 104 Q60 136 90 139 Q120 136 122 104 Q113 119 106 119 Q90 130 74 119Z" fill={a.cabelo} opacity=".78"/>}
        {a.barba === "cheia" && <path d="M55 96 Q54 139 90 146 Q126 139 125 96 Q117 119 108 120 Q90 134 71 120Z" fill={a.cabelo}/>}
        {a.barba === "bigode" && <path d="M74 110 Q81 101 90 108 Q99 101 107 110 Q102 120 91 115 Q80 120 74 110Z" fill={a.cabelo}/>}
        {a.barba === "bigode-fino" && <path d="M76 111 Q83 106 90 110 Q98 106 105 111 Q99 115 90 113 Q82 115 76 111Z" fill={a.cabelo}/>}
        {a.barba === "bigode-chevron" && <path d="M73 108 Q82 104 90 110 Q98 104 107 108 Q103 119 90 116 Q77 119 73 108Z" fill={a.cabelo}/>}
        {a.barba === "cavanhaque" && <><path d="M75 111 Q82 106 90 110 Q98 106 105 111 Q99 116 90 114 Q81 116 75 111Z" fill={a.cabelo}/><path d="M80 119 Q90 123 100 119 Q99 137 90 139 Q81 137 80 119Z" fill={a.cabelo}/></>}
        {a.barba === "barba-cavanhaque" && <><path d="M75 111 Q82 106 90 110 Q98 106 105 111 Q99 116 90 114 Q81 116 75 111Z" fill={a.cabelo}/><path d="M58 105 Q62 136 90 141 Q118 136 122 105 Q112 121 105 121 Q90 133 75 121Z" fill={a.cabelo} opacity=".9"/></>}
        {/* Acessórios desenhados sobre os olhos */}
        {a.acessorio === "oculos" && <g fill="#D8E8F6" fillOpacity=".18" stroke="#26384D" strokeWidth="3.5"><rect x="60" y="77" width="31" height="24" rx="9"/><rect x="95" y="77" width="31" height="24" rx="9"/><path d="M91 85 Q93 83 95 85 M60 84 L52 81 M126 84 L134 81"/></g>}
        {a.acessorio === "oculos-redondo" && <g fill="#D8E8F6" fillOpacity=".16" stroke="#26384D" strokeWidth="3.5"><circle cx="76" cy="89" r="16"/><circle cx="105" cy="89" r="16"/><path d="M92 85 Q93 83 94 85 M60 83 L52 80 M121 83 L129 80"/></g>}
        <path d="M42 171 Q49 145 73 141 L90 156 L107 141 Q131 145 138 171" fill="none" stroke="#454545" strokeWidth="2"/>
        {/* Estampa do uniforme oficial de revendedores: título e faixa multimarcas */}
        <g textAnchor="middle" fontFamily="Arial, sans-serif" fill="#FFFFFF">
          <text x="90" y="151" fontSize="6.4" fontStyle="italic" fontWeight="600" letterSpacing=".05">Revendedores</text>
          <text x="90" y="157.5" fontSize="7.1" fontWeight="800" letterSpacing="-.15">Grupo Boticário</text>
        </g>
        <g>
          <rect x="59" y="160" width="15.5" height="12.5" fill="#76D6C5"/>
          <rect x="74.5" y="160" width="15.5" height="12.5" fill="#F47DAD"/>
          <rect x="90" y="160" width="15.5" height="12.5" fill="#8E3E58"/>
          <rect x="105.5" y="160" width="15.5" height="12.5" fill="#A98AB9"/>
          <g transform="translate(66.75 166.25)" fill="none" stroke="#FFFFFF" strokeWidth="1.05" strokeLinecap="round" strokeLinejoin="round">
            <path d="M0 3.8 C-1.2 1.2 -4.1-.8 -3.3-3.2 C-2.7-5 0-4.3 0-2.2 C0-4.3 2.7-5 3.3-3.2 C4.1-.8 1.2 1.2 0 3.8Z"/><path d="M0 1.5 V5 M-2 3.5 L0 4.2 L2 3.5"/>
          </g>
          <g transform="translate(82.25 166.25)" fill="none" stroke="#FFFFFF" strokeWidth="1.05" strokeLinecap="round" strokeLinejoin="round">
            <path d="M0-4.4 L1.1-1.2 L4.4 0 L1.1 1.1 L0 4.4 L-1.1 1.1 L-4.4 0 L-1.1-1.2Z"/>
          </g>
          <g transform="translate(97.75 166.25)" fill="none" stroke="#FFFFFF" strokeWidth=".9" strokeLinecap="round">
            <circle r="4.1"/><path d="M-1.8-1.5 Q0-3 1.8-1.5 Q3 .2 0 2.6 Q-3 .2-1.8-1.5Z" fill="#FFFFFF" stroke="none"/>
          </g>
          <g transform="translate(113.25 166.25)" fill="none" stroke="#FFFFFF" strokeWidth="1.05" strokeLinecap="round" strokeLinejoin="round">
            <path d="M-3.5-3.7 H3.5 M-3.5 0 H2 M-3.5 3.7 H3.5 M-3.5-3.7 V3.7"/>
          </g>
        </g>
      </svg>
    </div>
  );
}
