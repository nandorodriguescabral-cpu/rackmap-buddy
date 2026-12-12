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
const ANIMAIS: Record<string, { kind: string; cor: string; focinho: string; marca: string; interior: string }> = {
  raposa:{kind:"fox",cor:"#F28A32",focinho:"#FFF0D9",marca:"#FFF0D9",interior:"#D96B25"},
  raposa_f:{kind:"fox",cor:"#F28A32",focinho:"#FFF0D9",marca:"#FFF0D9",interior:"#D96B25"},
  urso:{kind:"bear",cor:"#A9683F",focinho:"#EBC49A",marca:"#6C3E2B",interior:"#75452F"},
  ursinha:{kind:"bear",cor:"#A9683F",focinho:"#EBC49A",marca:"#6C3E2B",interior:"#75452F"},
  guaxinim:{kind:"raccoon",cor:"#AEB4BC",focinho:"#FFFFFF",marca:"#454950",interior:"#747B84"},
  guaxinim_f:{kind:"raccoon",cor:"#AEB4BC",focinho:"#FFFFFF",marca:"#454950",interior:"#747B84"},
  lobo:{kind:"wolf",cor:"#A8B5C5",focinho:"#FFFFFF",marca:"#667487",interior:"#78889B"},
  loba:{kind:"wolf",cor:"#A8B5C5",focinho:"#FFFFFF",marca:"#667487",interior:"#78889B"},
  tigre:{kind:"tiger",cor:"#F29A35",focinho:"#FFF0D9",marca:"#333333",interior:"#D77B20"},
  tigresa:{kind:"tiger",cor:"#F29A35",focinho:"#FFF0D9",marca:"#333333",interior:"#D77B20"},
  pinguim:{kind:"penguin",cor:"#283746",focinho:"#FFFFFF",marca:"#FFFFFF",interior:"#17232E"},
  pinguim_f:{kind:"penguin",cor:"#283746",focinho:"#FFFFFF",marca:"#FFFFFF",interior:"#17232E"},
  gatinha:{kind:"cat",cor:"#D8B99C",focinho:"#FFF0E6",marca:"#B58C70",interior:"#B99578"},
  coelhinha:{kind:"rabbit",cor:"#F0E5D8",focinho:"#FFFFFF",marca:"#E7A5A5",interior:"#D9C9B9"},
};
function mascoteSvg(c: Partial<AvatarConfig>) {
  const id = c.mascot_id && ANIMAIS[c.mascot_id] ? c.mascot_id : "raposa";
  const a = ANIMAIS[id];
  const kind = a.kind;
  const female = id.endsWith("_f") || ["ursinha","loba","tigresa","gatinha","coelhinha"].includes(id);
  const ears: Record<string,string> = {
    fox:'<path d="M65 103 Q37 15 91 48 L112 83Z M183 103 Q211 15 157 48 L136 83Z" fill="'+a.cor+'" stroke="#252B32" stroke-width="5" stroke-linejoin="round"/><path d="M72 77 Q57 35 86 57 L99 82Z M176 77 Q191 35 162 57 L149 82Z" fill="'+a.interior+'"/>',
    bear:'<circle cx="76" cy="77" r="29" fill="'+a.cor+'" stroke="#252B32" stroke-width="5"/><circle cx="172" cy="77" r="29" fill="'+a.cor+'" stroke="#252B32" stroke-width="5"/><circle cx="76" cy="77" r="15" fill="'+a.focinho+'"/><circle cx="172" cy="77" r="15" fill="'+a.focinho+'"/>',
    raccoon:'<path d="M67 103 Q48 38 94 52 L111 84Z M181 103 Q200 38 154 52 L137 84Z" fill="'+a.cor+'" stroke="#252B32" stroke-width="5"/>',
    wolf:'<path d="M65 105 Q40 5 99 48 L115 88Z M183 105 Q208 5 149 48 L133 88Z" fill="'+a.cor+'" stroke="#252B32" stroke-width="5"/><path d="M74 78 L88 57 L101 85 M174 78 L160 57 L147 85" fill="'+a.focinho+'"/>',
    tiger:'<path d="M66 104 Q47 32 94 52 L112 86Z M182 104 Q201 32 154 52 L136 86Z" fill="'+a.cor+'" stroke="#252B32" stroke-width="5"/>',
    penguin:'<path d="M73 95 Q62 51 99 58 L111 91Z M175 95 Q186 51 149 58 L137 91Z" fill="'+a.cor+'" stroke="#252B32" stroke-width="5"/>',
    cat:'<path d="M64 106 Q47 13 98 52 L113 91Z M184 106 Q201 13 150 52 L135 91Z" fill="'+a.cor+'" stroke="#252B32" stroke-width="5"/><path d="M74 78 L88 53 L101 86 M174 78 L160 53 L147 86" fill="#E8B9B0"/>',
    rabbit:'<path d="M78 99 Q48 -4 91 20 Q117 38 108 104Z M170 99 Q200 -4 157 20 Q131 38 140 104Z" fill="'+a.cor+'" stroke="#252B32" stroke-width="5"/><path d="M88 85 Q67 15 91 29 Q105 42 103 85 M160 85 Q181 15 157 29 Q143 42 145 85" fill="#E7A5A5"/>'
  };
  const heads: Record<string,string> = {
    fox:'<path d="M57 116 Q58 62 124 59 Q190 62 191 116 L181 157 Q164 190 124 190 Q84 190 67 157Z"',
    bear:'<path d="M55 119 Q55 58 124 58 Q193 58 193 119 Q193 188 124 190 Q55 188 55 119Z"',
    raccoon:'<path d="M57 116 Q60 57 124 61 Q188 57 191 116 L179 158 Q158 190 124 187 Q90 190 69 158Z"',
    wolf:'<path d="M58 115 Q60 60 124 58 Q188 60 190 115 L178 158 L151 185 L124 195 L97 185 L70 158Z"',
    tiger:'<path d="M56 115 Q58 58 124 58 Q190 58 192 115 Q190 183 124 190 Q58 183 56 115Z"',
    penguin:'<path d="M59 117 Q59 55 124 55 Q189 55 189 117 Q187 183 124 190 Q61 183 59 117Z"',
    cat:'<path d="M57 117 Q58 58 124 61 Q190 58 191 117 Q188 184 124 190 Q60 184 57 117Z"',
    rabbit:'<path d="M58 119 Q58 61 124 62 Q190 61 190 119 Q187 184 124 190 Q61 184 58 119Z"'
  };
  const eyes = female
    ? '<path d="M88 130 Q99 119 110 130 M138 130 Q149 119 160 130" fill="none" stroke="#252B32" stroke-width="5" stroke-linecap="round"/><path d="M91 125 L85 119 M99 122 L96 116 M157 125 L163 119 M149 122 L152 116" stroke="#252B32" stroke-width="2.5" stroke-linecap="round"/>'
    : '<ellipse cx="99" cy="130" rx="6.5" ry="9" fill="#252B32"/><ellipse cx="149" cy="130" rx="6.5" ry="9" fill="#252B32"/>';
  const mask = kind === "raccoon"
    ? '<path d="M66 117 Q91 99 116 119 L111 143 Q87 151 68 137Z M132 119 Q157 99 182 117 L180 137 Q161 151 137 143Z" fill="'+a.marca+'"/>'
    : kind === "tiger"
      ? '<path d="M78 80 L96 111 L82 126 M170 80 L152 111 L166 126 M61 142 L83 151 M187 142 L165 151" fill="none" stroke="'+a.marca+'" stroke-width="8" stroke-linecap="round"/>'
      : kind === "fox"
        ? '<path d="M67 111 Q92 121 124 159 Q156 121 181 111 L166 160 Q146 181 124 181 Q102 181 82 160Z" fill="'+a.focinho+'"/>'
        : kind === "penguin"
          ? '<ellipse cx="124" cy="143" rx="43" ry="43" fill="#FFFFFF"/>'
          : "";
  const muzzle = kind === "penguin" ? "" : kind === "fox" ? "" : '<ellipse cx="124" cy="153" rx="31" ry="22" fill="'+a.focinho+'"/>';
  const nose = kind === "penguin" ? '<path d="M113 144 L135 144 L124 160Z" fill="#F4A623"/>' : '<ellipse cx="124" cy="'+(kind==="fox"?151:149)+'" rx="7" ry="5.5" fill="'+(kind==="rabbit"?"#D98E9B":"#252B32")+'"/>';
  const stripes = kind === "tiger" ? '<path d="M91 68 L103 91 M157 68 L145 91 M66 100 L86 111 M182 100 L162 111" stroke="#333333" stroke-width="7" stroke-linecap="round"/>' : "";
  const shirt = '<path d="M27 248 Q30 190 73 177 L96 168 L124 195 L152 168 L175 177 Q218 190 221 248Z" fill="#20272F" stroke="#111820" stroke-width="4"/><path d="M96 168 L124 197 L152 168 L165 178 L145 210 L124 222 L103 210 L83 178Z" fill="#FFFFFF"/><path d="M111 184 L124 198 L137 184 L132 248 L116 248Z" fill="#151B22"/><path d="M124 201 L124 241" stroke="#77818C" stroke-width="2"/><path d="M124 202 L124 241" stroke="#77818C" stroke-width="1.5"/><text x="164" y="224" fill="#FFFFFF" font-family="Arial,sans-serif" font-size="13" font-weight="700" text-anchor="middle">VD AMS</text><path d="M148 211 L177 211" stroke="#1685DB" stroke-width="3"/>';
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 248 248"><defs><clipPath id="avatarCircle"><circle cx="124" cy="124" r="122"/></clipPath></defs><g clip-path="url(#avatarCircle)"><rect width="248" height="248" fill="'+(c.background_color||"#1769C2")+'"/>'+shirt+'<g transform="translate(0 -15)">'+ears[kind]+heads[kind]+' fill="'+a.cor+'" stroke="#252B32" stroke-width="5" stroke-linejoin="round"/>'+mask+stripes+eyes+muzzle+nose+'<path d="M124 155 Q119 166 109 161 M124 155 Q129 166 139 161" fill="none" stroke="#252B32" stroke-width="3.5" stroke-linecap="round"/></g></g></svg>';
}
export async function renderizarAvatar(c:Partial<AvatarConfig>):Promise<string> {
 if(c.mascot_id) return mascoteSvg(c);
 const response=await fetch(AVATAR_API,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...AVATAR_PADRAO,...c})});
 if(!response.ok){const result=await response.json().catch(()=>({}));throw new Error(result.error||"Não foi possível gerar o avatar.");}
 return response.text();
}
