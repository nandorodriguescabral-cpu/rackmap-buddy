const AVATAR_API = "https://avatar-builder-rust.vercel.app/api/avatar";
export type AvatarConfig = { style:string; top_kind:"hair"|"hat"; top:string; clothing:string; facial_hair:string; eyes:string; eyebrows:string; mouth:string; nose:string; accessory:string; necklace:string; skin_color:string; background_color?:string; mascot_id?:string };
export type AvatarCatalog = { options:Record<string,string[]>; defaults:AvatarConfig; counts:Record<string,number>; version:number };
export const AVATAR_PADRAO:AvatarConfig = { style:"MASCOTE_2D",top_kind:"hair",top:"",clothing:"UNIFORME_VD_AMS",facial_hair:"",eyes:"SIMPLES",eyebrows:"",mouth:"SIMPLES",nose:"",accessory:"",necklace:"",skin_color:"#EDC092",background_color:"#1769C2",mascot_id:"raposa" };
export const OPCOES_MASCOTE = [
{id:"raposa",nome:"Raposa"},{id:"raposa_f",nome:"Raposa ♀"},{id:"urso",nome:"Urso"},{id:"ursinha",nome:"Ursinha ♀"},
{id:"guaxinim",nome:"Guaxinim"},{id:"guaxinim_f",nome:"Guaxinim ♀"},{id:"lobo",nome:"Lobo"},{id:"loba",nome:"Loba ♀"},
{id:"tigre",nome:"Tigre"},{id:"tigresa",nome:"Tigresa ♀"},{id:"pinguim",nome:"Pinguim"},{id:"pinguim_f",nome:"Pinguim ♀"},
{id:"gatinha",nome:"Gatinha ♀"},{id:"coelhinha",nome:"Coelhinha ♀"}
] as const;
const ANIMAIS:Record<string,{cor:string;focinho:string;marca:string}> = {
raposa:{cor:"#F28A32",focinho:"#FFF0D9",marca:"#FFF0D9"},raposa_f:{cor:"#F28A32",focinho:"#FFF0D9",marca:"#FFF0D9"},
urso:{cor:"#A9683F",focinho:"#EBC49A",marca:"#6C3E2B"},ursinha:{cor:"#A9683F",focinho:"#EBC49A",marca:"#6C3E2B"},
guaxinim:{cor:"#AEB4BC",focinho:"#FFFFFF",marca:"#454950"},guaxinim_f:{cor:"#AEB4BC",focinho:"#FFFFFF",marca:"#454950"},
lobo:{cor:"#A8B5C5",focinho:"#FFFFFF",marca:"#667487"},loba:{cor:"#A8B5C5",focinho:"#FFFFFF",marca:"#667487"},
tigre:{cor:"#F29A35",focinho:"#FFF0D9",marca:"#333333"},tigresa:{cor:"#F29A35",focinho:"#FFF0D9",marca:"#333333"},
pinguim:{cor:"#283746",focinho:"#FFFFFF",marca:"#FFFFFF"},pinguim_f:{cor:"#283746",focinho:"#FFFFFF",marca:"#FFFFFF"},
gatinha:{cor:"#D8B99C",focinho:"#FFF0E6",marca:"#B58C70"},coelhinha:{cor:"#F0E5D8",focinho:"#FFFFFF",marca:"#E7A5A5"}
};
function mascoteSvg(c:Partial<AvatarConfig>) {
 const id=c.mascot_id&&ANIMAIS[c.mascot_id]?c.mascot_id:"raposa", a=ANIMAIS[id], fem=id.endsWith("_f")||["ursinha","loba","tigresa","gatinha","coelhinha"].includes(id);
 const orelhas=id==="coelhinha"
 ? '<path d="M82 115 Q53 4 91 23 Q112 44 108 116Z M166 115 Q195 4 157 23 Q136 44 140 116Z" fill="'+a.cor+'" stroke="#20252B" stroke-width="6"/><path d="M91 91 Q74 23 91 31 L101 91 M157 91 Q174 23 157 31 L147 91" fill="#E7A5A5"/>'
 : '<path d="M69 126 Q48 45 91 62 L111 94Z M179 126 Q200 45 157 62 L137 94Z" fill="'+a.cor+'" stroke="#20252B" stroke-width="6"/>';
 const marca=id.includes("guaxinim")?'<path d="M60 144 Q91 119 115 148 L108 174 Q78 181 62 163Z M133 148 Q157 119 188 144 L186 163 Q170 181 140 174Z" fill="'+a.marca+'"/>':id.includes("tigre")?'<path d="M85 88 L98 119 L87 132 M163 88 L150 119 L161 132" stroke="'+a.marca+'" stroke-width="8" fill="none"/>':id.includes("pinguim")?'<ellipse cx="124" cy="155" rx="48" ry="57" fill="#FFF"/>':'';
 const olhos=fem?'<path d="M83 151 Q94 138 105 151 M143 151 Q154 138 165 151" stroke="#20252B" stroke-width="5" fill="none" stroke-linecap="round"/><path d="M83 148 L77 141 M91 145 L88 138 M157 145 L160 138 M165 148 L171 141" stroke="#20252B" stroke-width="3"/>':'<ellipse cx="94" cy="151" rx="7" ry="10" fill="#20252B"/><ellipse cx="154" cy="151" rx="7" ry="10" fill="#20252B"/>';
 const focinho=id.includes("pinguim")?"":'<ellipse cx="124" cy="183" rx="36" ry="24" fill="'+a.focinho+'"/>';
 const nariz=id.includes("pinguim")?'<path d="M111 176 L137 176 L124 194Z" fill="#F5A623" stroke="#20252B" stroke-width="3"/>':'<ellipse cx="124" cy="178" rx="8" ry="6" fill="#292929"/>';
 return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 248 248"><circle cx="124" cy="124" r="124" fill="'+(c.background_color||"#1769C2")+'"/><path d="M35 248 Q42 201 80 198 L168 198 Q206 201 213 248Z" fill="#20252B"/><path d="M91 199 L124 226 L157 199" fill="#FFF"/><path d="M109 204 L124 226 L139 204" fill="#20252B"/>'+orelhas+'<ellipse cx="124" cy="145" rx="73" ry="76" fill="'+a.cor+'" stroke="#20252B" stroke-width="6"/>'+marca+olhos+focinho+nariz+'<path d="M124 184 Q119 198 108 192 M124 184 Q129 198 140 192" fill="none" stroke="#20252B" stroke-width="4" stroke-linecap="round"/><text x="166" y="230" fill="#FFF" font-family="Arial,sans-serif" font-size="12" font-weight="700" text-anchor="middle">VD AMS</text><path d="M140 219 L148 219 L158 238 L150 238Z" fill="#1685DB"/></svg>';
}
export async function renderizarAvatar(c:Partial<AvatarConfig>):Promise<string> {
 if(c.mascot_id) return mascoteSvg(c);
 const response=await fetch(AVATAR_API,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...AVATAR_PADRAO,...c})});
 if(!response.ok){const result=await response.json().catch(()=>({}));throw new Error(result.error||"Não foi possível gerar o avatar.");}
 return response.text();
}
