import type { CSSProperties } from "react";
export type AvatarConfig = { genero:"feminino"|"masculino"|"neutro"; pele:string; cabelo:string; penteado:"curto"|"medio"|"longo"|"cacheado"|"coque"|"careca"; olhos:string; acessorio:"nenhum"|"oculos"|"oculos-redondo"; barba:"nenhuma"|"curta"|"cheia"|"bigode" };
export const AVATAR_PADRAO:AvatarConfig={genero:"neutro",pele:"#D99B70",cabelo:"#30251F",penteado:"curto",olhos:"#27364A",acessorio:"nenhum",barba:"nenhuma"};
export const AVATAR_OPCOES={pele:["#F5D7BD","#E9B995","#D99B70","#B87550","#8C5138","#593626"],cabelo:["#211B19","#493126","#765037","#C28B45","#D9B66D","#A84D38","#77716B"]};
export function AvatarColaborador({config=AVATAR_PADRAO,tamanho=160,className=""}:{config?:Partial<AvatarConfig>|null;tamanho?:number;className?:string}){
 const a={...AVATAR_PADRAO,...config}; const longo=a.penteado==="longo"||a.penteado==="medio"; const cacheado=a.penteado==="cacheado"; const coque=a.penteado==="coque"; const careca=a.penteado==="careca";
 const estilo={width:tamanho,height:tamanho} as CSSProperties;
 return <div className={`relative flex shrink-0 items-center justify-center overflow-hidden rounded-[28%] bg-gradient-to-b from-sky-100 to-slate-200 ${className}`} style={estilo}>
 <svg viewBox="0 0 180 190" role="img" aria-label="Avatar personalizado do colaborador" className="h-full w-full">
 <defs><linearGradient id="uniforme-avatar" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stopColor="#244F80"/><stop offset="1" stopColor="#102D50"/></linearGradient><linearGradient id="pele-avatar" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stopColor="#FFFFFF" stopOpacity=".2"/><stop offset="1" stopColor="#7B3924" stopOpacity=".12"/></linearGradient></defs>
 <ellipse cx="90" cy="181" rx="67" ry="13" fill="#64748b" opacity=".14"/>
 <path d="M28 190 Q31 139 66 132 L114 132 Q149 139 152 190Z" fill="url(#uniforme-avatar)"/><path d="M70 132 L90 151 L110 132" fill="#F8FAFC"/><path d="M82 143 L90 151 L98 143 L95 190 L85 190Z" fill="#2F6DA7"/>
 <rect x="77" y="116" width="26" height="27" rx="11" fill={a.pele}/>
 {longo&&<path d="M48 69 Q39 29 72 22 Q115 10 132 48 Q142 74 130 129 L117 137 L113 82 L64 82 L61 139 L48 128Z" fill={a.cabelo}/>}
 {cacheado&&<g fill={a.cabelo}><circle cx="59" cy="51" r="18"/><circle cx="76" cy="34" r="19"/><circle cx="98" cy="31" r="19"/><circle cx="119" cy="43" r="18"/><circle cx="132" cy="61" r="15"/><circle cx="51" cy="73" r="13"/></g>}
 {coque&&<><circle cx="111" cy="25" r="17" fill={a.cabelo}/><path d="M51 75 Q47 26 90 24 Q132 23 130 77 L119 88 L61 88Z" fill={a.cabelo}/></>}
 {!careca&&!longo&&!cacheado&&!coque&&<path d="M51 80 Q43 23 90 21 Q139 22 129 82 L117 65 Q91 48 64 67 L61 88Z" fill={a.cabelo}/>}
 <ellipse cx="90" cy="82" rx={a.genero === "masculino" ? 41 : a.genero === "feminino" ? 37 : 39} ry="47" fill={a.pele}/><ellipse cx="90" cy="82" rx="39" ry="47" fill="url(#pele-avatar)"/><ellipse cx="50" cy="86" rx="7" ry="11" fill={a.pele}/><ellipse cx="130" cy="86" rx="7" ry="11" fill={a.pele}/>
 {!careca&&!longo&&!cacheado&&!coque&&<path d="M51 72 Q52 26 91 25 Q126 25 130 65 Q111 47 91 48 Q70 49 58 68Z" fill={a.cabelo}/>}
 <path d="M70 76 Q78 70 84 76 M97 76 Q104 70 111 76" stroke={a.cabelo} strokeWidth="3" strokeLinecap="round" fill="none"/><ellipse cx="78" cy="86" rx="4" ry="5" fill={a.olhos}/><ellipse cx="103" cy="86" rx="4" ry="5" fill={a.olhos}/><circle cx="79" cy="84" r="1.5" fill="white"/><circle cx="104" cy="84" r="1.5" fill="white"/>
 <path d="M89 88 Q85 101 91 102" stroke="#A96E54" strokeWidth="2" strokeLinecap="round" fill="none"/><path d="M80 111 Q90 118 101 110" stroke="#A94F4B" strokeWidth="3" strokeLinecap="round" fill="none"/>
 {a.barba==="curta"&&<path d="M58 98 Q61 128 90 130 Q119 128 122 98 Q115 112 108 111 Q90 121 72 111Z" fill={a.cabelo} opacity=".78"/>}
 {a.barba==="cheia"&&<path d="M56 94 Q58 135 90 139 Q122 135 124 94 Q115 112 110 111 Q90 122 70 111Z" fill={a.cabelo}/>}
 {a.barba==="bigode"&&<path d="M76 105 Q82 98 90 104 Q98 98 105 105 Q99 113 90 109 Q81 113 76 105Z" fill={a.cabelo}/>}
 {a.acessorio==="oculos"&&<g fill="none" stroke="#26384D" strokeWidth="3"><rect x="62" y="77" width="30" height="21" rx="8"/><rect x="94" y="77" width="30" height="21" rx="8"/><path d="M92 85 L94 85 M62 84 L55 81 M124 84 L131 81"/></g>}
 {a.acessorio==="oculos-redondo"&&<g fill="none" stroke="#26384D" strokeWidth="3"><circle cx="77" cy="87" r="15"/><circle cx="105" cy="87" r="15"/><path d="M92 85 L90 85 M62 83 L55 80 M120 83 L127 80"/></g>}
 <path d="M42 171 Q49 145 73 141 L90 156 L107 141 Q131 145 138 171" fill="none" stroke="#3D78AE" strokeWidth="3"/><rect x="111" y="153" width="22" height="15" rx="4" fill="#D9E8F5"/><path d="M116 158 H128 M116 162 H125" stroke="#315D88" strokeWidth="1.5" strokeLinecap="round"/>
 </svg></div>;
}