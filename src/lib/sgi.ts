/**
 * Sincronização SGI/VD+ → ROCCO (SOMENTE LEITURA do SGI).
 *
 * O ROCCO é sistema AUXILIAR. O VD+/SGI continua sendo a fonte oficial.
 * Nada aqui escreve, altera ou movimenta qualquer informação no SGI: o
 * bookmarklet apenas lê a tabela já renderizada na tela que o usuário abriu
 * manualmente, com a sessão que ele mesmo autenticou.
 *
 * Os dados recebidos vivem em tabelas próprias (`sgi_alocacoes`) e NUNCA
 * sobrescrevem o endereçamento, o mapa ou qualquer dado próprio do ROCCO.
 */
import { supabase } from "@/integrations/supabase/client";

export const VERSAO_SYNC = "1.0.0";
export const SGI_HOST = "sgi.e-boticario.com.br";
export const SGI_PAGINA = "consultaralocacaomateriaislinhaseparacao.aspx";

export type TokenSgi = {
  id: string;
  prefixo: string;
  ativo: boolean;
  criadoEm: string;
  revogadoEm: string | null;
  ultimoUsoEm: string | null;
};

export type ExecucaoSgi = {
  id: string;
  status: string;
  recebidos: number;
  importados: number;
  atualizados: number;
  ignorados: number;
  erros: number;
  duracaoMs: number;
  mensagem: string;
  versao: string;
  createdAt: string;
};

export type AlocacaoSgi = {
  sku: string;
  descricao: string;
  endereco: string;
  rua: string | null;
  rack: string | null;
  nivel: string | null;
  posicao: string | null;
  situacao: string | null;
  quantidade: number | null;
  sincronizadoEm: string;
};

/** Metadados do token ativo (o valor completo nunca é armazenado). */
export async function tokenAtivo(): Promise<TokenSgi | null> {
  const { data, error } = await supabase
    .from("sgi_sync_tokens")
    .select("id, prefixo, ativo, criado_em, revogado_em, ultimo_uso_em")
    .eq("ativo", true)
    .order("criado_em", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error || !data) return null;
  return {
    id: data.id,
    prefixo: data.prefixo,
    ativo: data.ativo,
    criadoEm: data.criado_em,
    revogadoEm: data.revogado_em,
    ultimoUsoEm: data.ultimo_uso_em,
  };
}

export async function listarExecucoes(limite = 30): Promise<ExecucaoSgi[]> {
  const { data, error } = await supabase
    .from("sgi_sync_execucoes")
    .select(
      "id, status, recebidos, importados, atualizados, ignorados, erros, duracao_ms, mensagem, versao, created_at",
    )
    .order("created_at", { ascending: false })
    .limit(limite);
  if (error || !data) return [];
  return data.map((e) => ({
    id: e.id,
    status: e.status,
    recebidos: e.recebidos,
    importados: e.importados,
    atualizados: e.atualizados,
    ignorados: e.ignorados,
    erros: e.erros,
    duracaoMs: e.duracao_ms,
    mensagem: e.mensagem,
    versao: e.versao,
    createdAt: e.created_at,
  }));
}

/** Total de alocações recebidas do SGI (dado externo, só de leitura). */
export async function totalAlocacoes(): Promise<number> {
  const { count } = await supabase
    .from("sgi_alocacoes")
    .select("sku", { count: "exact", head: true });
  return count ?? 0;
}

export async function alocacoesPorSku(): Promise<Map<string, AlocacaoSgi[]>> {
  const m = new Map<string, AlocacaoSgi[]>();
  const { data, error } = await supabase
    .from("sgi_alocacoes")
    .select(
      "sku, descricao, endereco, rua, rack, nivel, posicao, situacao, quantidade, sincronizado_em",
    )
    .limit(20000);
  if (error || !data) return m;
  for (const a of data) {
    const arr = m.get(a.sku) ?? [];
    arr.push({
      sku: a.sku,
      descricao: a.descricao,
      endereco: a.endereco,
      rua: a.rua,
      rack: a.rack,
      nivel: a.nivel,
      posicao: a.posicao,
      situacao: a.situacao,
      quantidade: a.quantidade == null ? null : Number(a.quantidade),
      sincronizadoEm: a.sincronizado_em,
    });
    m.set(a.sku, arr);
  }
  return m;
}

/**
 * Código do bookmarklet "Sync ROCCO".
 *
 * Restrições embutidas: só roda no domínio e na página autorizados, lê apenas
 * o DOM já renderizado, não toca em cookies, não faz login, não navega e não
 * envia nada quando a estrutura da página não for reconhecida.
 */
export function codigoBookmarklet(endpoint: string, token: string): string {
  const script = `
(async function(){
  var HOST=${JSON.stringify(SGI_HOST)}, PAGINA=${JSON.stringify(SGI_PAGINA)};
  var API=${JSON.stringify(endpoint)}, TOKEN=${JSON.stringify(token)}, VERSAO=${JSON.stringify(VERSAO_SYNC)};
  function aviso(m){alert(m)}
  if(location.hostname!==HOST||location.pathname.toLowerCase().indexOf(PAGINA)<0){
    return aviso("Esta ferramenta só pode ser executada na tela Consultar Alocação de Materiais.");
  }
  function texto(el){return (el.innerText||el.textContent||"").replace(/\\s+/g," ").trim()}
  function chave(s){return s.toLowerCase().normalize("NFD").replace(/[\\u0300-\\u036f]/g,"").replace(/[^a-z0-9]+/g,"")}
  var tabelas=[].slice.call(document.querySelectorAll("table"));
  var alvo=null,mapa=null,cabecalhos=null;
  for(var i=0;i<tabelas.length;i++){
    var linhas=tabelas[i].querySelectorAll("tr");
    if(linhas.length<2) continue;
    var cels=[].slice.call(linhas[0].querySelectorAll("th,td")).map(texto);
    if(!cels.length) continue;
    var k=cels.map(chave), m={};
    for(var j=0;j<k.length;j++){
      var c=k[j];
      if(/^(codigo|codigomaterial|material|produto|sku|codmaterial)$/.test(c)&&m.codigo==null)m.codigo=j;
      else if(/descricao|nomematerial|nomeproduto/.test(c)&&m.descricao==null)m.descricao=j;
      else if(/^(endereco|enderecos|localizacao|local)$/.test(c)&&m.endereco==null)m.endereco=j;
      else if(/^rua$/.test(c))m.rua=j;
      else if(/^(rack|estrutura|predio)$/.test(c))m.rack=j;
      else if(/^(nivel|linha|andar)$/.test(c))m.nivel=j;
      else if(/^(posicao|coluna|vaga|apto|apartamento)$/.test(c))m.posicao=j;
      else if(/situacao|status/.test(c))m.situacao=j;
      else if(/quantidade|qtde|qtd|saldo|estoque/.test(c))m.quantidade=j;
    }
    if(m.codigo!=null&&(m.endereco!=null||m.rua!=null||m.rack!=null)){alvo=tabelas[i];mapa=m;cabecalhos=cels;break}
  }
  if(!alvo){
    return aviso("Não foi possível identificar a tabela do SGI. Nenhum dado foi enviado.");
  }
  var linhas=[].slice.call(alvo.querySelectorAll("tr")).slice(1), itens=[];
  for(var r=0;r<linhas.length;r++){
    var td=[].slice.call(linhas[r].querySelectorAll("td")).map(texto);
    if(!td.length) continue;
    function v(n){return mapa[n]==null?"":(td[mapa[n]]||"")}
    var codigo=v("codigo");
    if(!codigo) continue;
    var it={codigo:codigo};
    var campos=["descricao","endereco","rua","rack","nivel","posicao","situacao","quantidade"];
    for(var c2=0;c2<campos.length;c2++){var val=v(campos[c2]); if(val) it[campos[c2]]=val}
    itens.push(it);
    if(itens.length>=20000) break;
  }
  if(!itens.length){
    return aviso("Não foi possível identificar a tabela do SGI. Nenhum dado foi enviado.");
  }
  try{
    var resp=await fetch(API,{method:"POST",headers:{"Content-Type":"application/json","Authorization":"Bearer "+TOKEN},body:JSON.stringify({versao:VERSAO,cabecalhos:cabecalhos,itens:itens})});
    var j=await resp.json();
    if(!resp.ok||!j.success) return aviso("Falha na sincronização: "+((j&&j.error)||resp.status));
    aviso("Sincronização concluída\\n\\nRecebidos: "+j.recebidos+"\\nNovos: "+j.importados+"\\nAtualizados: "+j.atualizados+"\\nIgnorados: "+j.ignorados+"\\nErros: "+j.erros);
  }catch(e){
    aviso("Não consegui falar com o ROCCO. Nenhum dado foi alterado.");
  }
})();`.trim();
  return "javascript:" + encodeURIComponent(script);
}
