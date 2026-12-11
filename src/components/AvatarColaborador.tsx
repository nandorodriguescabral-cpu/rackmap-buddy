import type { CSSProperties } from "react";
import { useId } from "react";

export type AvatarConfig = {
  genero: "feminino" | "masculino" | "neutro";
  pele: string;
  cabelo: string;
  penteado: "curto" | "medio" | "longo" | "cacheado" | "coque" | "careca";
  olhos: string;
  acessorio: "nenhum" | "oculos" | "oculos-redondo";
  barba: "nenhuma" | "curta" | "cheia" | "bigode";
};
export const AVATAR_PADRAO: AvatarConfig = {
  genero: "neutro", pele: "#D99B70", cabelo: "#30251F", penteado: "curto",
  olhos: "#27364A", acessorio: "nenhum", barba: "nenhuma",
};
export const AVATAR_OPCOES = {
  pele: ["#F5D7BD", "#E9B995", "#D99B70", "#B87550", "#8C5138", "#593626"],
  olhos: ["#27364A", "#4C8A75", "#4A78B8", "#7652A5", "#7B5138"],
  cabelo: ["#211B19", "#493126", "#765037", "#C28B45", "#D9B66D", "#A84D38", "#77716B"],
};

export function AvatarColaborador({
  config = AVATAR_PADRAO, tamanho = 160, className = "",
}: {
  config?: Partial<AvatarConfig> | null; tamanho?: number; className?: string;
}) {
  const a = { ...AVATAR_PADRAO, ...config };
  const gradId = useId().replace(/:/g, "");
  const longo = a.penteado === "longo" || a.penteado === "medio";
  const cacheado = a.penteado === "cacheado";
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
        {longo && <path d="M43 83 Q35 26 77 18 Q126 8 139 56 Q147 93 135 143 Q126 153 116 137 L117 76 L62 76 L62 139 Q49 151 42 132Z" fill={a.cabelo}/>}
        {cacheado && <g fill={a.cabelo}><circle cx="51" cy="55" r="19"/><circle cx="66" cy="34" r="19"/><circle cx="87" cy="25" r="20"/><circle cx="110" cy="29" r="20"/><circle cx="129" cy="46" r="19"/><circle cx="139" cy="68" r="15"/><circle cx="45" cy="78" r="14"/></g>}
        {coque && <><circle cx="111" cy="19" r="18" fill={a.cabelo}/><path d="M47 79 Q40 20 90 18 Q139 19 133 81 L119 88 L61 88Z" fill={a.cabelo}/></>}
        {!careca && !longo && !cacheado && !coque && <path d="M47 82 Q39 17 90 17 Q143 18 133 83 L119 70 Q91 49 61 72Z" fill={a.cabelo}/>}
        {/* Cabeça grande estilo cartoon */}
        <ellipse cx="90" cy="82" rx={feminino ? 43 : 45} ry="53" fill={a.pele}/>
        <ellipse cx="90" cy="82" rx={feminino ? 43 : 45} ry="53" fill={`url(#pele-${gradId})`}/>
        <ellipse cx="46" cy="88" rx="8" ry="12" fill={a.pele}/>
        <ellipse cx="134" cy="88" rx="8" ry="12" fill={a.pele}/>
        {/* Franja */}
        {!careca && !longo && !cacheado && !coque && <path d="M46 72 Q47 16 91 17 Q133 17 135 66 Q119 47 99 47 Q72 44 53 69Z" fill={a.cabelo}/>}
        {longo && <path d="M47 68 Q48 17 91 17 Q131 17 135 67 Q117 47 91 48 Q67 48 47 68Z" fill={a.cabelo}/>}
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
        {/* Bochechas e nariz */}
        <ellipse cx="59" cy="105" rx="10" ry="5.5" fill="#F28C8C" opacity=".28"/>
        <ellipse cx="121" cy="105" rx="10" ry="5.5" fill="#F28C8C" opacity=".28"/>
        <path d="M88 96 Q84 105 90 106" stroke="#A96E54" strokeWidth="2" strokeLinecap="round" fill="none"/>
        <path d="M78 115 Q90 126 103 114" stroke="#9F4548" strokeWidth="3.5" strokeLinecap="round" fill="none"/>
        <path d="M82 115 Q90 119 99 115" stroke="#FFFFFF" strokeWidth="1.5" strokeLinecap="round" fill="none"/>
        {/* Barba */}
        {a.barba === "curta" && <path d="M57 101 Q60 135 90 137 Q120 135 123 101 Q115 119 108 117 Q90 128 72 117Z" fill={a.cabelo} opacity=".78"/>}
        {a.barba === "cheia" && <path d="M55 96 Q56 142 90 145 Q124 142 125 96 Q115 119 109 117 Q90 130 71 117Z" fill={a.cabelo}/>}
        {a.barba === "bigode" && <path d="M75 111 Q82 102 90 109 Q99 102 106 111 Q100 119 90 115 Q80 119 75 111Z" fill={a.cabelo}/>}
        {/* Acessórios desenhados sobre os olhos */}
        {a.acessorio === "oculos" && <g fill="#D8E8F6" fillOpacity=".18" stroke="#26384D" strokeWidth="3.5"><rect x="60" y="77" width="31" height="24" rx="9"/><rect x="95" y="77" width="31" height="24" rx="9"/><path d="M91 85 Q93 83 95 85 M60 84 L52 81 M126 84 L134 81"/></g>}
        {a.acessorio === "oculos-redondo" && <g fill="#D8E8F6" fillOpacity=".16" stroke="#26384D" strokeWidth="3.5"><circle cx="76" cy="89" r="16"/><circle cx="105" cy="89" r="16"/><path d="M92 85 Q93 83 94 85 M60 83 L52 80 M121 83 L129 80"/></g>}
        <path d="M42 171 Q49 145 73 141 L90 156 L107 141 Q131 145 138 171" fill="none" stroke="#454545" strokeWidth="2"/>
        {/* Quatro símbolos das marcas no uniforme: composição 2x2 */}
        <g>
          <rect x="72" y="151" width="16" height="13" rx="1.8" fill="#F7F4EF"/>
          <rect x="90" y="151" width="16" height="13" rx="1.8" fill="#F7F4EF"/>
          <rect x="72" y="166" width="16" height="13" rx="1.8" fill="#F7F4EF"/>
          <rect x="90" y="166" width="16" height="13" rx="1.8" fill="#F7F4EF"/>
          {/* O Boticário: flor-símbolo */}
          <g fill="#315B43">
            <circle cx="80" cy="157.5" r="2.2"/>
            <circle cx="76.5" cy="154.5" r="2.2"/>
            <circle cx="83.5" cy="154.5" r="2.2"/>
            <circle cx="76.5" cy="160.5" r="2.2"/>
            <circle cx="83.5" cy="160.5" r="2.2"/>
          </g>
          {/* Eudora: monograma E */}
          <path d="M95 154 H102 M95 157.5 H100.5 M95 161 H102 M95 154 V161" fill="none" stroke="#6E294C" strokeWidth="1.7" strokeLinecap="square"/>
          {/* quem disse, berenice?: símbolo Q */}
          <circle cx="80" cy="172" r="4.1" fill="none" stroke="#242424" strokeWidth="1.5"/>
          <path d="M82.5 175 L85 177" stroke="#242424" strokeWidth="1.5" strokeLinecap="round"/>
          {/* O.U.I.: monograma */}
          <text x="98" y="175.5" textAnchor="middle" fontFamily="Arial, sans-serif" fontSize="5.3" fontWeight="700" letterSpacing=".25" fill="#242424">O.U.I.</text>
        </g>
      </svg>
    </div>
  );
}
