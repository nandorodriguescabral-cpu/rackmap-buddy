const AVATAR_API = "https://avatar-builder-rust.vercel.app/api/avatar";
export type AvatarConfig = { style:string; top_kind:"hair"|"hat"; top:string; clothing:string; facial_hair:string; eyes:string; eyebrows:string; mouth:string; nose:string; accessory:string; necklace:string; skin_color:string; background_color?:string | undefined; mascot_id?:string | undefined; dicebear_style?:string | undefined; dicebear_seed?:string | undefined };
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
  const a = ANIMAIS[id] ?? ANIMAIS["raposa"]!;
  const kind = a.kind;
  const female = id.endsWith("_f") || ["ursinha","loba","tigresa","gatinha","coelhinha"].includes(id);
  const stroke = "#29272A";
  const ears: Record<string,string> = {
    fox:'<path d="M62 112 Q34 12 91 48 L116 91Z M186 112 Q214 12 157 48 L132 91Z" fill="'+a.cor+'" stroke="'+stroke+'" stroke-width="7" stroke-linejoin="round"/><path d="M72 83 Q56 36 87 59 L103 91Z M176 83 Q192 36 161 59 L145 91Z" fill="'+a.interior+'"/>',
    bear:'<circle cx="76" cy="91" r="34" fill="'+a.cor+'" stroke="'+stroke+'" stroke-width="7"/><circle cx="172" cy="91" r="34" fill="'+a.cor+'" stroke="'+stroke+'" stroke-width="7"/><circle cx="76" cy="91" r="18" fill="'+a.interior+'"/><circle cx="172" cy="91" r="18" fill="'+a.interior+'"/>',
    raccoon:'<path d="M63 112 Q42 37 96 54 L116 91Z M185 112 Q206 37 152 54 L132 91Z" fill="'+a.cor+'" stroke="'+stroke+'" stroke-width="7" stroke-linejoin="round"/><path d="M75 85 L91 62 L104 94 M173 85 L157 62 L144 94" stroke="#E9E9E9" stroke-width="6" stroke-linecap="round"/>',
    wolf:'<path d="M61 115 Q36 12 98 49 L117 94Z M187 115 Q212 12 150 49 L131 94Z" fill="'+a.cor+'" stroke="'+stroke+'" stroke-width="7" stroke-linejoin="round"/><path d="M72 82 L88 56 L103 91 M176 82 L160 56 L145 91" fill="#F7F4EF"/>',
    tiger:'<path d="M64 111 Q43 32 96 53 L116 93Z M184 111 Q205 32 152 53 L132 93Z" fill="'+a.cor+'" stroke="'+stroke+'" stroke-width="7"/><path d="M74 83 L90 58 L103 92 M174 83 L158 58 L145 92" fill="#F6C28B"/>',
    penguin:'<path d="M69 111 Q53 49 99 61 L116 99Z M179 111 Q195 49 149 61 L132 99Z" fill="'+a.cor+'" stroke="'+stroke+'" stroke-width="7"/>',
    cat:'<path d="M61 113 Q39 8 99 50 L117 95Z M187 113 Q209 8 149 50 L131 95Z" fill="'+a.cor+'" stroke="'+stroke+'" stroke-width="7" stroke-linejoin="round"/><path d="M73 82 L89 54 L104 92 M175 82 L159 54 L144 92" fill="#F3B8B2"/>',
    rabbit:'<path d="M79 112 Q45 -12 91 20 Q121 42 111 118Z M169 112 Q203 -12 157 20 Q127 42 137 118Z" fill="'+a.cor+'" stroke="'+stroke+'" stroke-width="7"/><path d="M88 91 Q66 13 91 31 Q109 47 104 99 M160 91 Q182 13 157 31 Q139 47 144 99" fill="#E9A5A5"/>',
    panda:'<circle cx="76" cy="89" r="31" fill="#25282D" stroke="'+stroke+'" stroke-width="7"/><circle cx="172" cy="89" r="31" fill="#25282D" stroke="'+stroke+'" stroke-width="7"/>',
    lion:'<path d="M124 37 Q151 28 164 51 Q194 46 197 77 Q221 91 207 119 Q222 147 196 163 Q187 192 157 187 Q132 208 109 188 Q77 197 66 169 Q37 155 49 126 Q30 98 53 78 Q53 48 85 51 Q103 28 124 37Z" fill="#A95F24" stroke="'+stroke+'" stroke-width="7"/>',
    koala:'<circle cx="66" cy="96" r="37" fill="'+a.cor+'" stroke="'+stroke+'" stroke-width="7"/><circle cx="182" cy="96" r="37" fill="'+a.cor+'" stroke="'+stroke+'" stroke-width="7"/><circle cx="66" cy="96" r="22" fill="#E7B1B2"/><circle cx="182" cy="96" r="22" fill="#E7B1B2"/>',
    deer:'<path d="M81 101 Q30 63 50 18 Q72 39 92 69 M167 101 Q218 63 198 18 Q176 39 156 69" fill="none" stroke="#8C5B36" stroke-width="11" stroke-linecap="round"/><path d="M65 111 Q44 39 97 55 L116 94Z M183 111 Q204 39 151 55 L132 94Z" fill="'+a.cor+'" stroke="'+stroke+'" stroke-width="7"/>',
    owl:'<path d="M58 111 L53 51 L101 78 M190 111 L195 51 L147 78" fill="'+a.cor+'" stroke="'+stroke+'" stroke-width="7" stroke-linejoin="round"/>',
    cow:'<path d="M64 105 Q34 59 76 57 L108 91 M184 105 Q214 59 172 57 L140 91" fill="'+a.cor+'" stroke="'+stroke+'" stroke-width="7"/><path d="M79 69 L91 48 M169 69 L157 48" stroke="#E6D4B9" stroke-width="15" stroke-linecap="round"/>',
    redpanda:'<path d="M60 113 Q36 20 97 51 L117 94Z M188 113 Q212 20 151 51 L131 94Z" fill="'+a.cor+'" stroke="'+stroke+'" stroke-width="7"/><path d="M71 83 L89 55 L104 94 M177 83 L159 55 L144 94" fill="#FFF0D9"/>',
    sheep:'<g fill="#FFF9F0" stroke="'+stroke+'" stroke-width="6"><circle cx="76" cy="91" r="24"/><circle cx="172" cy="91" r="24"/><circle cx="95" cy="65" r="25"/><circle cx="153" cy="65" r="25"/><circle cx="124" cy="55" r="26"/></g>',
    dog:'<path d="M64 87 Q25 61 39 133 Q50 164 86 143 L99 101 M184 87 Q223 61 209 133 Q198 164 162 143 L149 101" fill="'+a.interior+'" stroke="'+stroke+'" stroke-width="7"/>',
    frog:'<circle cx="84" cy="83" r="31" fill="'+a.cor+'" stroke="'+stroke+'" stroke-width="7"/><circle cx="164" cy="83" r="31" fill="'+a.cor+'" stroke="'+stroke+'" stroke-width="7"/>',
    dragon:'<path d="M62 110 L27 56 L89 77 M186 110 L221 56 L159 77" fill="'+a.interior+'" stroke="'+stroke+'" stroke-width="7" stroke-linejoin="round"/><path d="M88 69 L99 39 L113 70 M160 69 L149 39 L135 70" fill="'+a.cor+'" stroke="'+stroke+'" stroke-width="5"/>',
    unicorn:'<path d="M124 77 L108 13 L140 13Z" fill="#E7B64D" stroke="'+stroke+'" stroke-width="6"/><path d="M64 111 Q43 28 97 53 L116 94Z M184 111 Q205 28 151 53 L132 94Z" fill="'+a.cor+'" stroke="'+stroke+'" stroke-width="7"/>',
    elephant:'<path d="M60 111 Q31 67 58 57 Q86 45 104 85 M188 111 Q217 67 190 57 Q162 45 144 85" fill="'+a.cor+'" stroke="'+stroke+'" stroke-width="7"/>',
    hedgehog:'<path d="M53 117 L44 75 L70 91 L76 48 L99 82 L113 39 L127 79 L145 39 L157 82 L180 48 L186 91 L212 75 L195 133Z" fill="#795B42" stroke="'+stroke+'" stroke-width="7" stroke-linejoin="round"/>',
    otter:'<circle cx="76" cy="88" r="25" fill="'+a.cor+'" stroke="'+stroke+'" stroke-width="6"/><circle cx="172" cy="88" r="25" fill="'+a.cor+'" stroke="'+stroke+'" stroke-width="6"/>',
    capybara:'<path d="M63 108 Q45 54 98 62 L117 95Z M185 108 Q203 54 150 62 L131 95Z" fill="'+a.cor+'" stroke="'+stroke+'" stroke-width="7"/>',
    squirrel:'<path d="M66 111 Q20 38 75 31 Q119 32 112 98 M182 111 Q228 38 173 31 Q129 32 136 98" fill="'+a.cor+'" stroke="'+stroke+'" stroke-width="7"/>',
    pig:'<path d="M63 108 Q40 40 97 56 L116 94Z M185 108 Q208 40 151 56 L132 94Z" fill="'+a.cor+'" stroke="'+stroke+'" stroke-width="7"/>',
    chicken:'<path d="M91 74 Q72 29 106 44 Q124 12 142 44 Q176 29 157 74Z" fill="#D94D45" stroke="'+stroke+'" stroke-width="7"/>',
    monkey:'<circle cx="66" cy="105" r="31" fill="#E9C49A" stroke="'+stroke+'" stroke-width="7"/><circle cx="182" cy="105" r="31" fill="#E9C49A" stroke="'+stroke+'" stroke-width="7"/>',
  };
  const heads: Record<string,string> = {
    fox:'M57 119 Q57 57 124 58 Q191 57 191 119 Q189 183 124 191 Q59 183 57 119Z',
    bear:'M53 123 Q53 55 124 56 Q195 55 195 123 Q193 190 124 193 Q55 190 53 123Z',
    raccoon:'M54 120 Q56 56 124 59 Q192 56 194 120 L181 159 Q158 193 124 190 Q90 193 67 159Z',
    wolf:'M56 118 Q58 57 124 57 Q190 57 192 118 L179 157 L151 184 L124 197 L97 184 L69 157Z',
    tiger:'M54 119 Q55 55 124 57 Q193 55 194 119 Q191 187 124 192 Q57 187 54 119Z',
    penguin:'M57 121 Q57 53 124 54 Q191 53 191 121 Q188 190 124 194 Q60 190 57 121Z',
    cat:'M56 120 Q57 57 124 60 Q191 57 192 120 Q189 187 124 192 Q59 187 56 120Z',
    rabbit:'M57 121 Q57 58 124 60 Q191 58 191 121 Q188 188 124 192 Q60 188 57 121Z',
    panda:'M53 123 Q53 55 124 56 Q195 55 195 123 Q193 190 124 193 Q55 190 53 123Z',
    lion:'M61 121 Q61 60 124 61 Q187 60 187 121 Q184 185 124 190 Q64 185 61 121Z',
    koala:'M57 121 Q57 57 124 59 Q191 57 191 121 Q188 188 124 192 Q60 188 57 121Z',
    deer:'M57 121 Q58 58 124 59 Q190 58 191 121 L178 160 Q157 191 124 192 Q91 191 70 160Z',
    owl:'M57 121 Q57 54 124 55 Q191 54 191 121 Q188 189 124 193 Q60 189 57 121Z',
    cow:'M56 120 Q56 57 124 59 Q192 57 192 120 Q189 188 124 192 Q59 188 56 120Z',
    redpanda:'M56 120 Q57 56 124 58 Q191 56 192 120 L180 160 Q157 192 124 192 Q91 192 68 160Z',
    sheep:'M57 120 Q57 56 124 57 Q191 56 191 120 Q188 188 124 192 Q60 188 57 120Z',
    dog:'M55 120 Q55 56 124 58 Q193 56 193 120 Q190 188 124 192 Q58 188 55 120Z',
    frog:'M57 121 Q57 59 124 60 Q191 59 191 121 Q188 188 124 192 Q60 188 57 121Z',
    dragon:'M56 120 Q56 57 124 58 Q192 57 192 120 Q189 188 124 192 Q59 188 56 120Z',
    unicorn:'M57 121 Q57 58 124 60 Q191 58 191 121 Q188 188 124 192 Q60 188 57 121Z',
    elephant:'M56 120 Q56 57 124 58 Q192 57 192 120 Q189 188 124 192 Q59 188 56 120Z',
    hedgehog:'M57 121 Q57 62 124 63 Q191 62 191 121 Q188 188 124 192 Q60 188 57 121Z',
    otter:'M56 120 Q56 57 124 59 Q192 57 192 120 Q189 188 124 192 Q59 188 56 120Z',
    capybara:'M56 120 Q56 57 124 59 Q192 57 192 120 Q189 188 124 192 Q59 188 56 120Z',
    squirrel:'M56 120 Q56 57 124 59 Q192 57 192 120 Q189 188 124 192 Q59 188 56 120Z',
    pig:'M56 120 Q56 57 124 59 Q192 57 192 120 Q189 188 124 192 Q59 188 56 120Z',
    chicken:'M57 121 Q57 58 124 60 Q191 58 191 121 Q188 188 124 192 Q60 188 57 121Z',
    monkey:'M56 120 Q56 57 124 59 Q192 57 192 120 Q189 188 124 192 Q59 188 56 120Z',
  };
  const eyePatches: Record<string,string> = {
    raccoon:'<path d="M65 117 Q91 94 116 119 L111 146 Q86 154 66 138Z M132 119 Q157 94 183 117 L182 138 Q162 154 137 146Z" fill="#44474D"/>',
    panda:'<ellipse cx="91" cy="132" rx="20" ry="27" fill="#25282D" transform="rotate(25 91 132)"/><ellipse cx="157" cy="132" rx="20" ry="27" fill="#25282D" transform="rotate(-25 157 132)"/>',
    tiger:'<path d="M76 72 L98 111 L83 124 M172 72 L150 111 L165 124 M59 137 L84 151 M189 137 L164 151" fill="none" stroke="#343238" stroke-width="9" stroke-linecap="round"/>',
    owl:'<ellipse cx="91" cy="137" rx="32" ry="37" fill="#FFF0D0"/><ellipse cx="157" cy="137" rx="32" ry="37" fill="#FFF0D0"/>',
    cow:'<path d="M70 91 Q90 76 107 103 L93 126 L69 113Z M178 91 Q158 76 141 103 L155 126 L179 113Z" fill="#34343A"/>',
    penguin:'<ellipse cx="124" cy="147" rx="49" ry="49" fill="#FFFFFF"/>',
    sheep:'<ellipse cx="124" cy="145" rx="46" ry="48" fill="#FFF8F0"/>',
    monkey:'<ellipse cx="124" cy="143" rx="47" ry="43" fill="#E9C49A"/>',
    hedgehog:'<path d="M64 99 Q124 45 184 99 L174 121 Q124 105 74 121Z" fill="#795B42"/>',
  };
  const specialMuzzle: Record<string,string> = {
    fox:'<path d="M67 119 Q91 124 124 159 Q157 124 181 119 L167 161 Q148 181 124 181 Q100 181 81 161Z" fill="#FFF0D9"/>',
    penguin:'<ellipse cx="124" cy="148" rx="47" ry="48" fill="#FFFFFF"/>',
    frog:'<ellipse cx="124" cy="157" rx="42" ry="23" fill="#DDF0A5"/>',
    elephant:'<path d="M111 139 Q106 190 126 191 Q145 190 136 143" fill="none" stroke="#8995A4" stroke-width="19" stroke-linecap="round"/>',
    unicorn:'<ellipse cx="124" cy="155" rx="34" ry="25" fill="#FFFFFF"/>',
    sheep:'<ellipse cx="124" cy="151" rx="34" ry="30" fill="#F1B7B5"/>',
    cow:'<ellipse cx="124" cy="154" rx="34" ry="24" fill="#E99B9B"/>',
    pig:'<ellipse cx="124" cy="154" rx="34" ry="24" fill="#F4B5B8"/>',
    owl:'<path d="M113 145 L135 145 L124 162Z" fill="#ECA52D"/>',
    chicken:'<path d="M112 145 L136 145 L124 164Z" fill="#ECA52D"/>',
    capybara:'<ellipse cx="124" cy="153" rx="36" ry="24" fill="#E9C9A8"/>',
  };
  const nose = ["penguin","owl","chicken"].includes(kind)
    ? ""
    : ["pig","cow"].includes(kind)
      ? '<ellipse cx="124" cy="154" rx="17" ry="12" fill="#D98591"/><ellipse cx="117" cy="154" rx="3" ry="4" fill="#A85E68"/><ellipse cx="131" cy="154" rx="3" ry="4" fill="#A85E68"/>'
      : kind === "elephant" || kind === "frog" ? "" : '<ellipse cx="124" cy="151" rx="8" ry="6" fill="'+(kind==="rabbit"||kind==="unicorn"?"#D98E9B":"#29272A")+'"/>';
  const eyes = '<g><ellipse cx="94" cy="130" rx="16" ry="21" fill="#FFFDF8"/><ellipse cx="154" cy="130" rx="16" ry="21" fill="#FFFDF8"/><ellipse cx="98" cy="133" rx="9" ry="13" fill="#242326"/><ellipse cx="150" cy="133" rx="9" ry="13" fill="#242326"/><ellipse cx="101" cy="127" rx="3.8" ry="4.5" fill="#FFFFFF"/><ellipse cx="153" cy="127" rx="3.8" ry="4.5" fill="#FFFFFF"/><circle cx="94" cy="142" r="2" fill="#FFFFFF" opacity=".8"/><circle cx="146" cy="142" r="2" fill="#FFFFFF" opacity=".8"/></g>';
  const lashes = female ? '<path d="M80 119 L73 112 M88 112 L85 104 M107 113 L111 106 M168 119 L175 112 M160 112 L163 104 M141 113 L137 106" stroke="'+stroke+'" stroke-width="3.5" stroke-linecap="round"/>' : "";
  const brows = '<path d="M78 104 Q94 96 108 103 M140 103 Q154 96 170 104" fill="none" stroke="'+(kind==="panda"?"#333333":a.interior)+'" stroke-width="5" stroke-linecap="round"/>';
  const cheeks = '<ellipse cx="75" cy="157" rx="13" ry="7" fill="#F49A9B" opacity=".38"/><ellipse cx="173" cy="157" rx="13" ry="7" fill="#F49A9B" opacity=".38"/>';
  const mouth = '<path d="M124 158 Q119 171 108 165 M124 158 Q129 171 140 165" fill="none" stroke="'+stroke+'" stroke-width="4" stroke-linecap="round"/>';
  const forehead = kind === "tiger" ? '<path d="M111 65 L124 96 L137 65 M124 58 L124 93" fill="none" stroke="#343238" stroke-width="8" stroke-linecap="round"/>' : kind === "cow" ? '<path d="M84 73 Q98 61 110 83 M164 73 Q150 61 138 83" fill="#34343A"/>' : kind === "deer" ? '<circle cx="98" cy="91" r="5" fill="#F7E4C9"/><circle cx="151" cy="91" r="5" fill="#F7E4C9"/>' : "";
  const shirt = '<path d="M17 254 Q20 198 66 181 L91 170 L124 199 L157 170 L182 181 Q228 198 231 254Z" fill="#20262E" stroke="#171C22" stroke-width="5"/><path d="M91 170 L124 199 L157 170 L169 182 L147 216 L124 229 L101 216 L79 182Z" fill="#F7F7F5" stroke="#171C22" stroke-width="4" stroke-linejoin="round"/><path d="M111 186 L124 201 L137 186 L133 254 L115 254Z" fill="#151B22"/><path d="M124 207 L124 246" stroke="#77818C" stroke-width="2.2"/><path d="M148 214 L178 214" stroke="#1685DB" stroke-width="5"/><text x="164" y="231" fill="#FFFFFF" font-family="Arial,sans-serif" font-size="13" font-weight="800" text-anchor="middle">VD</text><text x="164" y="244" fill="#FFFFFF" font-family="Arial,sans-serif" font-size="13" font-weight="800" text-anchor="middle">AMS</text>';
  const headBase = '<path d="'+heads[kind]+'" fill="'+a.cor+'" stroke="'+stroke+'" stroke-width="7" stroke-linejoin="round"/>';
  const furHighlight = '<path d="M76 92 Q94 68 124 68 Q154 68 172 92" fill="none" stroke="#FFFFFF" stroke-width="7" stroke-linecap="round" opacity=".20"/>';
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 248 256"><defs><clipPath id="avatarCircle"><circle cx="124" cy="128" r="126"/></clipPath><linearGradient id="bg" x2="0" y2="1"><stop stop-color="#0878D8"/><stop offset="1" stop-color="#075EB8"/></linearGradient><linearGradient id="fur" x2="0" y2="1"><stop stop-color="#FFFFFF" stop-opacity=".18"/><stop offset="1" stop-color="#000000" stop-opacity=".08"/></linearGradient></defs><g clip-path="url(#avatarCircle)"><rect width="248" height="256" fill="'+(c.background_color||"#0874D1")+'"/>'+shirt+'<g>'+ears[kind]+headBase+furHighlight+forehead+(eyePatches[kind]||"")+eyes+lashes+brows+cheeks+(specialMuzzle[kind]||'<ellipse cx="124" cy="153" rx="34" ry="25" fill="'+a.focinho+'"/>')+nose+mouth+'</g></g></svg>';
}
export async function renderizarAvatar(c:Partial<AvatarConfig>):Promise<string> {
 if(c.dicebear_style) {
  const style = /^[a-z0-9-]+$/.test(c.dicebear_style) ? c.dicebear_style : "adventurer";
  const seed = encodeURIComponent(c.dicebear_seed || "rack-master");
  const background = (c.background_color || "#1769C2").replace("#","");
  const url = `https://api.dicebear.com/10.x/${style}/svg?seed=${seed}&backgroundColor=${background}`;
  const response = await fetch(url);
  if(!response.ok) throw new Error("Não foi possível carregar o avatar DiceBear.");
  return response.text();
 }
 if(c.mascot_id) return mascoteSvg(c);
 const response=await fetch(AVATAR_API,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...AVATAR_PADRAO,...c})});
 if(!response.ok){const result=await response.json().catch(()=>({}));throw new Error(result.error||"Não foi possível gerar o avatar.");}
 return response.text();
}
