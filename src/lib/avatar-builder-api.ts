const AVATAR_API = "https://avatar-builder-rust.vercel.app/api/avatar";
export type AvatarConfig = { style:string; top_kind:"hair"|"hat"; top:string; clothing:string; facial_hair:string; eyes:string; eyebrows:string; mouth:string; nose:string; accessory:string; necklace:string; skin_color:string; background_color?:string; mascot_id?:string };
export type AvatarCatalog = { options:Record<string,string[]>; defaults:AvatarConfig; counts:Record<string,number>; version:number };
export const AVATAR_PADRAO:AvatarConfig = { style:"MASCOTE_2D",top_kind:"hair",top:"",clothing:"UNIFORME_VD_AMS",facial_hair:"",eyes:"SIMPLES",eyebrows:"",mouth:"SIMPLES",nose:"",accessory:"",necklace:"",skin_color:"#EDC092",background_color:"#1769C2",mascot_id:"raposa" };
export const OPCOES_MASCOTE = [
{id:"raposa",nome:"Raposa"},{id:"raposa_f",nome:"Raposa ♀"},{id:"urso",nome:"Urso"},{id:"ursinha",nome:"Ursinha ♀"},
{id:"guaxinim",nome:"Guaxinim"},{id:"guaxinim_f",nome:"Guaxinim ♀"},{id:"lobo",nome:"Lobo"},{id:"loba",nome:"Loba ♀"},
{id:"tigre",nome:"Tigre"},{id:"tigresa",nome:"Tigresa ♀"},{id:"pinguim",nome:"Pinguim"},{id:"pinguim_f",nome:"Pinguim ♀"},
{id:"gatinha",nome:"Gatinha ♀"},{id:"coelhinha",nome:"Coelhinha ♀"},
{id:"panda",nome:"Panda"},
{id:"leao",nome:"Leão"},
{id:"coala",nome:"Coala"},
{id:"cervo",nome:"Cervo"},
{id:"coruja",nome:"Coruja"},
{id:"vaca",nome:"Vaquinha"},
{id:"panda_vermelho",nome:"Panda-vermelho"},
{id:"ovelha",nome:"Ovelhinha"},
{id:"cachorro",nome:"Cachorro"},
{id:"sapo",nome:"Sapinho"},
{id:"dragao",nome:"Dragão"},
{id:"unicornio",nome:"Unicórnio"},
{id:"elefante",nome:"Elefante"},
{id:"ourico",nome:"Ouriço"},
{id:"lontra",nome:"Lontra"},
{id:"capivara",nome:"Capivara"},
{id:"esquilo",nome:"Esquilo"},
{id:"porquinho",nome:"Porquinho"},
{id:"galinha",nome:"Galinha"},
{id:"macaco",nome:"Macaco"}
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
  panda:{kind:"panda",cor:"#F4F1EA",focinho:"#FFFFFF",marca:"#252B32",interior:"#252B32"},
  leao:{kind:"lion",cor:"#E8A13B",focinho:"#FFE4B7",marca:"#A95F24",interior:"#A95F24"},
  coala:{kind:"koala",cor:"#9DA6B0",focinho:"#D6D9DC",marca:"#737D89",interior:"#737D89"},
  cervo:{kind:"deer",cor:"#C98B52",focinho:"#F7E4C9",marca:"#F7E4C9",interior:"#8C5B36"},
  coruja:{kind:"owl",cor:"#A96D42",focinho:"#FFF0D0",marca:"#FFF0D0",interior:"#75452F"},
  vaca:{kind:"cow",cor:"#F7F3EA",focinho:"#E99B9B",marca:"#34343A",interior:"#E99B9B"},
  panda_vermelho:{kind:"redpanda",cor:"#C66D36",focinho:"#FFF0D9",marca:"#FFF0D9",interior:"#7F4027"},
  ovelha:{kind:"sheep",cor:"#F4EDE2",focinho:"#F1B7B5",marca:"#FFFFFF",interior:"#D9A5A2"},
  cachorro:{kind:"dog",cor:"#C9915B",focinho:"#F8E6D1",marca:"#8C5C39",interior:"#8C5C39"},
  sapo:{kind:"frog",cor:"#80BC55",focinho:"#DDF0A5",marca:"#4C8D3C",interior:"#4C8D3C"},
  dragao:{kind:"dragon",cor:"#72B66B",focinho:"#D5EBC0",marca:"#397A4A",interior:"#397A4A"},
  unicornio:{kind:"unicorn",cor:"#FFF5F3",focinho:"#FFFFFF",marca:"#E9B3D2",interior:"#E9B3D2"},
  elefante:{kind:"elephant",cor:"#AEB8C5",focinho:"#D8DCE2",marca:"#7D8998",interior:"#7D8998"},
  ourico:{kind:"hedgehog",cor:"#D9B58A",focinho:"#F5E4CE",marca:"#795B42",interior:"#795B42"},
  lontra:{kind:"otter",cor:"#936747",focinho:"#F0D9B8",marca:"#6D4933",interior:"#6D4933"},
  capivara:{kind:"capybara",cor:"#A97850",focinho:"#E9C9A8",marca:"#765035",interior:"#765035"},
  esquilo:{kind:"squirrel",cor:"#C77A3D",focinho:"#F7E1C8",marca:"#8B4F2B",interior:"#8B4F2B"},
  porquinho:{kind:"pig",cor:"#F0B5B5",focinho:"#F6C9C9",marca:"#D98F9B",interior:"#D98F9B"},
  galinha:{kind:"chicken",cor:"#FFF2D5",focinho:"#FFFFFF",marca:"#D94D45",interior:"#D94D45"},
  macaco:{kind:"monkey",cor:"#916044",focinho:"#E9C49A",marca:"#68442F",interior:"#68442F"},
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
    rabbit:'<path d="M78 99 Q48 -4 91 20 Q117 38 108 104Z M170 99 Q200 -4 157 20 Q131 38 140 104Z" fill="'+a.cor+'" stroke="#252B32" stroke-width="5"/><path d="M88 85 Q67 15 91 29 Q105 42 103 85 M160 85 Q181 15 157 29 Q143 42 145 85" fill="#E7A5A5"/>',
    panda:'<circle cx="76" cy="78" r="24" fill="#252B32" stroke="#252B32" stroke-width="5"/><circle cx="172" cy="78" r="24" fill="#252B32" stroke="#252B32" stroke-width="5"/>',
    lion:'<circle cx="124" cy="112" r="77" fill="#A95F24" stroke="#252B32" stroke-width="5"/><circle cx="76" cy="86" r="18" fill="'+a.cor+'" stroke="#252B32" stroke-width="4"/><circle cx="172" cy="86" r="18" fill="'+a.cor+'" stroke="#252B32" stroke-width="4"/>',
    koala:'<circle cx="66" cy="88" r="31" fill="'+a.cor+'" stroke="#252B32" stroke-width="5"/><circle cx="182" cy="88" r="31" fill="'+a.cor+'" stroke="#252B32" stroke-width="5"/><circle cx="66" cy="88" r="18" fill="#E7AEB0"/><circle cx="182" cy="88" r="18" fill="#E7AEB0"/>',
    deer:'<path d="M83 94 Q35 55 52 22 Q71 43 91 63 M165 94 Q213 55 196 22 Q177 43 157 63" fill="none" stroke="#8C5B36" stroke-width="10" stroke-linecap="round"/><path d="M65 104 Q45 43 96 58 L112 90Z M183 104 Q203 43 152 58 L136 90Z" fill="'+a.cor+'" stroke="#252B32" stroke-width="5"/>',
    owl:'<path d="M58 106 L58 56 L96 78 M190 106 L190 56 L152 78" fill="'+a.cor+'" stroke="#252B32" stroke-width="5" stroke-linejoin="round"/>',
    cow:'<path d="M65 105 Q36 56 78 61 L106 88 M183 105 Q212 56 170 61 L142 88" fill="'+a.cor+'" stroke="#252B32" stroke-width="5"/><path d="M82 73 L91 57 M166 73 L157 57" stroke="#E6D4B9" stroke-width="12" stroke-linecap="round"/>',
    redpanda:'<path d="M61 107 Q45 25 96 53 L113 89Z M187 107 Q203 25 152 53 L135 89Z" fill="'+a.cor+'" stroke="#252B32" stroke-width="5"/><path d="M72 77 L88 56 L101 87 M176 77 L160 56 L147 87" fill="#FFF0D9"/>',
    sheep:'<circle cx="76" cy="82" r="22" fill="#FFFFFF" stroke="#252B32" stroke-width="4"/><circle cx="172" cy="82" r="22" fill="#FFFFFF" stroke="#252B32" stroke-width="4"/><circle cx="124" cy="60" r="25" fill="#FFFFFF" stroke="#252B32" stroke-width="4"/>',
    dog:'<path d="M64 91 Q28 70 42 129 Q55 155 83 133 L91 100 M184 91 Q220 70 206 129 Q193 155 165 133 L157 100" fill="'+a.interior+'" stroke="#252B32" stroke-width="5"/>',
    frog:'<circle cx="86" cy="78" r="29" fill="'+a.cor+'" stroke="#252B32" stroke-width="5"/><circle cx="162" cy="78" r="29" fill="'+a.cor+'" stroke="#252B32" stroke-width="5"/><circle cx="86" cy="78" r="12" fill="#FFFFFF"/><circle cx="162" cy="78" r="12" fill="#FFFFFF"/>',
    dragon:'<path d="M61 105 L34 62 L83 78 M187 105 L214 62 L165 78" fill="'+a.interior+'" stroke="#252B32" stroke-width="5"/><path d="M89 68 L99 45 L110 68 M159 68 L149 45 L138 68" fill="'+a.cor+'" stroke="#252B32" stroke-width="4"/>',
    unicorn:'<path d="M124 68 L111 13 L137 13Z" fill="#E9B64F" stroke="#252B32" stroke-width="4"/><path d="M65 104 Q48 36 98 57 L112 89Z M183 104 Q200 36 150 57 L136 89Z" fill="'+a.cor+'" stroke="#252B32" stroke-width="5"/>',
    elephant:'<circle cx="65" cy="113" r="36" fill="'+a.cor+'" stroke="#252B32" stroke-width="5"/><circle cx="183" cy="113" r="36" fill="'+a.cor+'" stroke="#252B32" stroke-width="5"/>',
    hedgehog:'<path d="M56 111 L48 76 L70 91 L74 54 L95 83 L111 45 L124 79 L140 45 L153 83 L174 54 L178 91 L200 76 L192 120Z" fill="#795B42" stroke="#252B32" stroke-width="5"/>',
    otter:'<circle cx="76" cy="82" r="20" fill="'+a.cor+'" stroke="#252B32" stroke-width="4"/><circle cx="172" cy="82" r="20" fill="'+a.cor+'" stroke="#252B32" stroke-width="4"/>',
    capybara:'<path d="M62 100 Q47 53 94 63 L111 90Z M186 100 Q201 53 154 63 L137 90Z" fill="'+a.cor+'" stroke="#252B32" stroke-width="5"/>',
    squirrel:'<path d="M66 103 Q29 38 82 44 Q113 49 108 97Z M182 103 Q219 38 166 44 Q135 49 140 97Z" fill="'+a.cor+'" stroke="#252B32" stroke-width="5"/>',
    pig:'<path d="M63 104 Q43 46 94 59 L111 91Z M185 104 Q205 46 154 59 L137 91Z" fill="'+a.cor+'" stroke="#252B32" stroke-width="5"/>',
    chicken:'<path d="M92 74 Q78 34 105 46 Q124 16 139 46 Q166 34 156 74Z" fill="#D94D45" stroke="#252B32" stroke-width="5"/>',
    monkey:'<circle cx="68" cy="101" r="27" fill="#E9C49A" stroke="#252B32" stroke-width="5"/><circle cx="180" cy="101" r="27" fill="#E9C49A" stroke="#252B32" stroke-width="5"/>',
  };
  const heads: Record<string,string> = {
    fox:'<path d="M57 116 Q58 62 124 59 Q190 62 191 116 L181 157 Q164 190 124 190 Q84 190 67 157Z"',
    bear:'<path d="M55 119 Q55 58 124 58 Q193 58 193 119 Q193 188 124 190 Q55 188 55 119Z"',
    raccoon:'<path d="M57 116 Q60 57 124 61 Q188 57 191 116 L179 158 Q158 190 124 187 Q90 190 69 158Z"',
    wolf:'<path d="M58 115 Q60 60 124 58 Q188 60 190 115 L178 158 L151 185 L124 195 L97 185 L70 158Z"',
    tiger:'<path d="M56 115 Q58 58 124 58 Q190 58 192 115 Q190 183 124 190 Q58 183 56 115Z"',
    penguin:'<path d="M59 117 Q59 55 124 55 Q189 55 189 117 Q187 183 124 190 Q61 183 59 117Z"',
    cat:'<path d="M57 117 Q58 58 124 61 Q190 58 191 117 Q188 184 124 190 Q60 184 57 117Z"',
    rabbit:'<path d="M58 119 Q58 61 124 62 Q190 61 190 119 Q187 184 124 190 Q61 184 58 119Z"',
    panda:'<path d="M55 119 Q55 58 124 58 Q193 58 193 119 Q190 188 124 190 Q58 188 55 119Z"',
    lion:'<path d="M56 119 Q56 62 124 62 Q192 62 192 119 Q188 185 124 190 Q60 185 56 119Z"',
    koala:'<path d="M57 119 Q57 60 124 60 Q191 60 191 119 Q188 187 124 190 Q60 187 57 119Z"',
    deer:'<path d="M57 119 Q58 62 124 60 Q190 62 191 119 L179 158 Q158 190 124 190 Q90 190 69 158Z"',
    owl:'<path d="M58 117 Q58 53 124 55 Q190 53 190 117 Q187 186 124 190 Q61 186 58 117Z"',
    cow:'<path d="M57 118 Q57 60 124 60 Q191 60 191 118 Q188 186 124 190 Q60 186 57 118Z"',
    redpanda:'<path d="M57 116 Q58 58 124 60 Q190 58 191 116 L180 158 Q158 190 124 190 Q90 190 68 158Z"',
    sheep:'<path d="M58 117 Q58 58 124 58 Q190 58 190 117 Q187 185 124 190 Q61 185 58 117Z"',
    dog:'<path d="M57 117 Q57 59 124 59 Q191 59 191 117 Q188 185 124 190 Q60 185 57 117Z"',
    frog:'<path d="M58 119 Q58 62 124 62 Q190 62 190 119 Q187 184 124 190 Q61 184 58 119Z"',
    dragon:'<path d="M57 117 Q57 60 124 60 Q191 60 191 117 Q188 185 124 190 Q60 185 57 117Z"',
    unicorn:'<path d="M58 119 Q58 61 124 61 Q190 61 190 119 Q187 185 124 190 Q61 185 58 119Z"',
    elephant:'<path d="M57 118 Q57 59 124 59 Q191 59 191 118 Q188 185 124 190 Q60 185 57 118Z"',
    hedgehog:'<path d="M58 119 Q58 64 124 64 Q190 64 190 119 Q187 185 124 190 Q61 185 58 119Z"',
    otter:'<path d="M57 118 Q57 60 124 60 Q191 60 191 118 Q188 185 124 190 Q60 185 57 118Z"',
    capybara:'<path d="M57 118 Q57 60 124 60 Q191 60 191 118 Q188 185 124 190 Q60 185 57 118Z"',
    squirrel:'<path d="M57 117 Q57 59 124 59 Q191 59 191 117 Q188 185 124 190 Q60 185 57 117Z"',
    pig:'<path d="M57 118 Q57 60 124 60 Q191 60 191 118 Q188 185 124 190 Q60 185 57 118Z"',
    chicken:'<path d="M58 119 Q58 60 124 60 Q190 60 190 119 Q187 185 124 190 Q61 185 58 119Z"',
    monkey:'<path d="M57 118 Q57 60 124 60 Q191 60 191 118 Q188 185 124 190 Q60 185 57 118Z"',
  };
  const eyes = female
    ? '<path d="M88 130 Q99 119 110 130 M138 130 Q149 119 160 130" fill="none" stroke="#252B32" stroke-width="5" stroke-linecap="round"/><path d="M91 125 L85 119 M99 122 L96 116 M157 125 L163 119 M149 122 L152 116" stroke="#252B32" stroke-width="2.5" stroke-linecap="round"/>'
    : '<ellipse cx="99" cy="130" rx="6.5" ry="9" fill="#252B32"/><ellipse cx="149" cy="130" rx="6.5" ry="9" fill="#252B32"/>';
  const mask = kind === "panda" || kind === "owl" || kind === "cow" || kind === "hedgehog" || kind === "monkey"
    ? (kind === "panda" ? '<ellipse cx="91" cy="130" rx="18" ry="25" fill="#252B32" transform="rotate(25 91 130)"/><ellipse cx="157" cy="130" rx="18" ry="25" fill="#252B32" transform="rotate(-25 157 130)"/>' : kind === "owl" ? '<ellipse cx="91" cy="137" rx="31" ry="37" fill="#FFF0D0"/><ellipse cx="157" cy="137" rx="31" ry="37" fill="#FFF0D0"/>' : kind === "cow" ? '<path d="M72 89 Q90 78 105 101 L93 120 L70 112Z M176 89 Q158 78 143 101 L155 120 L178 112Z" fill="#34343A"/>' : kind === "hedgehog" ? '<ellipse cx="124" cy="100" rx="62" ry="42" fill="#795B42"/>' : '<ellipse cx="124" cy="145" rx="48" ry="38" fill="#E9C49A"/>')
    : kind === "raccoon"
    ? '<path d="M66 117 Q91 99 116 119 L111 143 Q87 151 68 137Z M132 119 Q157 99 182 117 L180 137 Q161 151 137 143Z" fill="'+a.marca+'"/>'
    : kind === "tiger"
      ? '<path d="M78 80 L96 111 L82 126 M170 80 L152 111 L166 126 M61 142 L83 151 M187 142 L165 151" fill="none" stroke="'+a.marca+'" stroke-width="8" stroke-linecap="round"/>'
      : kind === "fox"
        ? '<path d="M67 111 Q92 121 124 159 Q156 121 181 111 L166 160 Q146 181 124 181 Q102 181 82 160Z" fill="'+a.focinho+'"/>'
        : kind === "penguin"
          ? '<ellipse cx="124" cy="143" rx="43" ry="43" fill="#FFFFFF"/>'
          : "";
  const muzzle = kind === "penguin" ? "" : kind === "fox" ? "" : kind === "frog" ? '<ellipse cx="124" cy="158" rx="38" ry="20" fill="#DDF0A5"/>' : kind === "elephant" ? '<path d="M112 142 Q108 190 128 188 Q144 185 135 150" fill="none" stroke="#7D8998" stroke-width="17" stroke-linecap="round"/>' : kind === "unicorn" ? '<ellipse cx="124" cy="153" rx="31" ry="22" fill="#FFFFFF"/>' : '<ellipse cx="124" cy="153" rx="31" ry="22" fill="'+a.focinho+'"/>';
  const nose = kind === "penguin" || kind === "owl" || kind === "chicken" ? '<path d="M113 144 L135 144 L124 160Z" fill="#F4A623"/>' : kind === "pig" || kind === "cow" ? '<ellipse cx="124" cy="151" rx="20" ry="14" fill="#E99B9B"/><circle cx="117" cy="151" r="3" fill="#9D5B62"/><circle cx="131" cy="151" r="3" fill="#9D5B62"/>' : kind === "frog" ? '<path d="M104 166 Q124 175 144 166" fill="none" stroke="#397A4A" stroke-width="4" stroke-linecap="round"/>' : '<ellipse cx="124" cy="'+(kind==="fox"?151:149)+'" rx="7" ry="5.5" fill="'+(["rabbit","unicorn","sheep"].includes(kind)?"#D98E9B":"#252B32")+'"/>';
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
