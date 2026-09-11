/**
 * Caixas Fechadas — ponte com a planilha ONLINE (Google Sheets).
 *
 * A planilha é a fonte oficial. O ROCCO mantém um espelho no banco central
 * (`caixas_fechadas`) apenas para leitura instantânea e uso offline.
 *
 * Estrutura da aba "Endereçamento":
 *   A Código | B Descrição | C Validade | D Endereço | E Status | F Responsável
 * Cada endereço (ex.: Rack3-2C) ocupa 6 linhas consecutivas = 6 espaços.
 * A coluna D (Endereço) NUNCA é escrita pelo sistema.
 */
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const PLANILHA_ID = "1cCQz1s5bTBJRG8uYsS1LAtCYZFCMvqMr18slnhlym6g";
const ABA = "Endereçamento";
const GATEWAY = "https://connector-gateway.lovable.dev/google_sheets/v4";

export type EspacoCaixa = {
  sheetRow: number;
  endereco: string;
  rack: string;
  linha: string;
  coluna: string;
  slot: number;
  sku: string;
  descricao: string;
  /** ISO "AAAA-MM-DD" (dia sempre 01) ou null */
  validade: string | null;
  status: string;
  responsavel: string;
};

function cabecalhos() {
  const lovable = process.env["LOVABLE_API_KEY"];
  const conexao = process.env["GOOGLE_SHEETS_API_KEY"];
  if (!lovable || !conexao) throw new Error("Planilha online não conectada.");
  return {
    Authorization: `Bearer ${lovable}`,
    "X-Connection-Api-Key": conexao,
    "Content-Type": "application/json",
  };
}

async function chamar(caminho: string, init?: RequestInit) {
  const resposta = await fetch(`${GATEWAY}${caminho}`, { ...init, headers: cabecalhos() });
  if (!resposta.ok) {
    const corpo = await resposta.text();
    console.error(`[caixas] planilha ${resposta.status}: ${corpo}`);
    throw new Error(`A planilha online recusou a operação (${resposta.status}).`);
  }
  return resposta.json() as Promise<Record<string, unknown>>;
}

/* ---------------- datas ---------------- */

const EPOCH = Date.UTC(1899, 11, 30);
const DIA = 86400000;

/** Serial/valor exibido do Sheets -> data ISO, sem alterar a célula de origem. */
export function serialParaIso(v: unknown): string | null {
  if (typeof v === "number" && v > 1000) {
    const d = new Date(EPOCH + v * DIA);
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-01`;
  }
  const t = String(v ?? "").trim();
  const mm = t.match(/^(\d{1,2})\/(\d{4})$/);
  if (mm) return `${mm[2]}-${mm[1]!.padStart(2, "0")}-01`;
  const dd = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (dd) return `${dd[3]}-${dd[2]!.padStart(2, "0")}-01`;
  const iso = t.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (iso) return `${iso[1]}-${iso[2]}-01`;
  return null;
}

/** "AAAA-MM-DD" -> serial do Sheets (mantém o formato da célula). */
export function isoParaSerial(iso: string | null): number | "" {
  if (!iso) return "";
  const m = iso.match(/^(\d{4})-(\d{2})/);
  if (!m) return "";
  return Math.round((Date.UTC(Number(m[1]), Number(m[2]) - 1, 1) - EPOCH) / DIA);
}

/* ---------------- leitura ---------------- */

function partesEndereco(endereco: string) {
  const m = endereco.trim().match(/^\s*Rack\s*(\w+)\s*-\s*(\w)(\w)\s*$/i);
  if (m) return { rack: m[1]!, linha: m[2]!, coluna: m[3]! };
  const partes = endereco.split("-");
  return {
    rack: (partes[0] ?? endereco).replace(/^rack/i, "").trim() || "—",
    linha: (partes[1] ?? "").slice(0, 1) || "—",
    coluna: (partes[1] ?? "").slice(1) || "—",
  };
}

function interpretar(linhas: unknown[][]): EspacoCaixa[] {
  const espacos: EspacoCaixa[] = [];
  const contador = new Map<string, number>();
  linhas.forEach((linha, i) => {
    const endereco = String(linha?.[3] ?? "");
    if (!endereco.trim()) return;
    const slot = (contador.get(endereco) ?? 0) + 1;
    contador.set(endereco, slot);
    const { rack, linha: l, coluna } = partesEndereco(endereco);
    espacos.push({
      sheetRow: i + 2, // a leitura começa na linha 2 da planilha
      endereco,
      rack,
      linha: l,
      coluna,
      slot,
      sku: String(linha?.[0] ?? ""),
      descricao: String(linha?.[1] ?? ""),
      validade: serialParaIso(linha?.[2]),
      status: String(linha?.[4] ?? ""),
      responsavel: String(linha?.[5] ?? ""),
    });
  });
  return espacos;
}

/** Lê a planilha inteira e atualiza o espelho no banco central. */
export const sincronizarCaixas = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async (): Promise<{ espacos: EspacoCaixa[] }> => {
    const dados = await chamar(
      `/spreadsheets/${PLANILHA_ID}/values/${encodeURIComponent(`${ABA}!A2:F`)}?valueRenderOption=FORMATTED_VALUE&dateTimeRenderOption=FORMATTED_STRING`,
    );
    const espacos = interpretar((dados["values"] as unknown[][]) ?? []);
    if (!espacos.length) return { espacos };

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const agora = new Date().toISOString();
    for (let i = 0; i < espacos.length; i += 500) {
      const lote = espacos.slice(i, i + 500).map((e) => ({
        sheet_row: e.sheetRow,
        endereco: e.endereco,
        rack: e.rack,
        linha: e.linha,
        coluna: e.coluna,
        slot: e.slot,
        sku: e.sku,
        descricao: e.descricao,
        validade: e.validade,
        status: e.status,
        responsavel: e.responsavel,
        updated_at: agora,
      }));
      const { error } = await supabaseAdmin
        .from("caixas_fechadas")
        .upsert(lote as never, { onConflict: "sheet_row" });
      if (error) throw new Error(error.message);
    }
    return { espacos };
  });

/* ---------------- lista oficial de responsáveis ---------------- */

/**
 * Lê a LISTA DE NOMES já existente na planilha (validação de dados da coluna F).
 * Nada é criado nem alterado: apenas leitura. Se a validação apontar para um
 * intervalo (ex.: `=Nomes!$A$2:$A$9`), esse intervalo é lido na íntegra.
 */
async function valoresValidacao(coluna: "E" | "F"): Promise<string[]> {
  const meta = await chamar(
    `/spreadsheets/${PLANILHA_ID}?ranges=${encodeURIComponent(`${ABA}!${coluna}2:${coluna}`)}` +
      `&includeGridData=true&fields=${encodeURIComponent(
        "sheets(data(rowData(values(dataValidation))))",
      )}`,
  );

  let valoresDiretos: string[] | null = null;
  let intervalo: string | null = null;
  const sheets = (meta["sheets"] as Record<string, unknown>[] | undefined) ?? [];
  busca: for (const sheet of sheets) {
    for (const bloco of (sheet["data"] as Record<string, unknown>[] | undefined) ?? []) {
      for (const linha of (bloco["rowData"] as Record<string, unknown>[] | undefined) ?? []) {
        for (const celula of (linha["values"] as Record<string, unknown>[] | undefined) ?? []) {
          const validacao = celula["dataValidation"] as Record<string, unknown> | undefined;
          const condicao = validacao?.["condition"] as Record<string, unknown> | undefined;
          if (!condicao) continue;
          const tipo = String(condicao["type"] ?? "");
          const itens = (condicao["values"] as Record<string, unknown>[] | undefined) ?? [];
          const originais = itens.map((item) => String(item["userEnteredValue"] ?? ""));
          const referencia = originais.find((item) => item.startsWith("="));
          if (tipo === "ONE_OF_RANGE" || referencia) intervalo = (referencia ?? originais[0] ?? "").replace(/^=/, "");
          else valoresDiretos = originais.filter((item) => item.trim());
          if (intervalo || valoresDiretos?.length) break busca;
        }
      }
    }
  }

  if (intervalo) {
    const dados = await chamar(
      `/spreadsheets/${PLANILHA_ID}/values/${encodeURIComponent(intervalo)}?valueRenderOption=FORMATTED_VALUE`,
    );
    return ((dados["values"] as unknown[][]) ?? [])
      .map((linha) => String(linha?.[0] ?? ""))
      .filter((item) => item.trim());
  }
  if (valoresDiretos?.length) return valoresDiretos;

  // Algumas versões da planilha oficial não possuem regra de validação
  // publicada nessas colunas. Nesse caso, a própria coluna continua sendo a
  // única fonte válida: preservamos exatamente a grafia e a ordem da primeira
  // ocorrência, sem ordenar, normalizar ou acrescentar nomes/status externos.
  const dados = await chamar(
    `/spreadsheets/${PLANILHA_ID}/values/${encodeURIComponent(`${ABA}!${coluna}2:${coluna}`)}?valueRenderOption=FORMATTED_VALUE`,
  );
  const unicos: string[] = [];
  for (const linha of ((dados["values"] as unknown[][]) ?? [])) {
    const valor = String(linha?.[0] ?? "");
    if (valor.trim() && !unicos.includes(valor)) unicos.push(valor);
  }
  if (unicos.length) return unicos;

  // O conector pode responder uma faixa de coluna aberta sem `values` durante
  // atualizações da planilha. Uma releitura da tabela inteira evita interpretar
  // essa resposta transitória como se as listas oficiais tivessem sido apagadas.
  const tabela = await chamar(
    `/spreadsheets/${PLANILHA_ID}/values/${encodeURIComponent(`${ABA}!A2:F`)}?valueRenderOption=FORMATTED_VALUE`,
  );
  const indice = coluna === "E" ? 4 : 5;
  for (const linha of ((tabela["values"] as unknown[][]) ?? [])) {
    const valor = String(linha?.[indice] ?? "");
    if (valor.trim() && !unicos.includes(valor)) unicos.push(valor);
  }
  return unicos;
}

const semAcento = (valor: string) =>
  valor
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Z]/gi, "")
    .toUpperCase();

/**
 * Carrega as duas listas em uma única operação sequencial. Isso evita que o
 * conector devolva respostas vazias quando a tela dispara consultas paralelas.
 * Os textos retornam sem normalização, exatamente como estão na planilha.
 */
function nomesSemRepeticao(lista: string[]): string[] {
  const porChave = new Map<string, string>();
  for (const nome of lista) {
    const chave = semAcento(nome);
    const atual = porChave.get(chave);
    if (atual === undefined) porChave.set(chave, nome);
    else if (atual === atual.toUpperCase() && nome !== nome.toUpperCase()) porChave.set(chave, nome);
  }
  return [...porChave.values()];
}

export const listarOpcoesCaixas = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async (): Promise<{
    nomes: string[];
    status: { disponivel: string; retirada: string } | null;
    erro: string | null;
  }> => {
    const nomes = nomesSemRepeticao(await valoresValidacao("F"));
    const opcoes = await valoresValidacao("E");
    const disponivel = opcoes.find((v) => semAcento(v).startsWith("DISPON"));
    const retirada = opcoes.find((v) => semAcento(v).startsWith("RETIR"));
    const erros: string[] = [];
    if (!nomes.length) erros.push("A lista oficial de responsáveis não foi encontrada na planilha.");
    if (!disponivel || !retirada)
      erros.push("Os status oficiais DISPONÍVEL e RETIRADA não foram encontrados na planilha.");
    return {
      nomes,
      status: disponivel && retirada ? { disponivel, retirada } : null,
      erro: erros.length ? erros.join(" ") : null,
    };
  });

/* ---------------- escrita ---------------- */

type Alteracao = {
  sheetRow: number;
  esperado: { sku: string; descricao: string; endereco: string; slot: number };
  status?: string;
  responsavel?: string;
  /** ISO "AAAA-MM-DD"; só é gravada quando o campo é enviado. */
  validade?: string | null;
};

/**
 * Altera somente E:F da linha confirmada. Código, descrição e endereço
 * são relidos e validados antes da escrita e jamais são modificados.
 */
export const gravarEspacosCaixas = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { alteracoes: Alteracao[] }) => ({
    alteracoes: (input.alteracoes ?? []).slice(0, 200).map((a) => ({
      sheetRow: Math.max(2, Math.floor(Number(a.sheetRow) || 0)),
      esperado: {
        sku: String(a.esperado?.sku ?? ""),
        descricao: String(a.esperado?.descricao ?? ""),
        endereco: String(a.esperado?.endereco ?? ""),
        slot: Math.max(1, Math.floor(Number(a.esperado?.slot) || 1)),
      },
      ...(Object.prototype.hasOwnProperty.call(a, "status") ? { status: String(a.status ?? "") } : {}),
      ...(Object.prototype.hasOwnProperty.call(a, "responsavel")
        ? { responsavel: String(a.responsavel ?? "") }
        : {}),
      ...(Object.prototype.hasOwnProperty.call(a, "validade")
        ? { validade: a.validade ? String(a.validade) : null }
        : {}),
    })),
  }))
  .handler(async ({ data, context }) => {
    const alteracoes = data.alteracoes.filter((a) => a.sheetRow >= 2);
    if (!alteracoes.length) return { gravados: 0 };

    const nomes = await valoresValidacao("F");
    const statusOficiais = await valoresValidacao("E");
    const agora = new Date().toISOString();
    const confirmados: EspacoCaixa[] = [];
    for (const a of alteracoes) {
      const atual = await chamar(
        `/spreadsheets/${PLANILHA_ID}/values/${encodeURIComponent(`${ABA}!A${a.sheetRow}:F${a.sheetRow}`)}?valueRenderOption=FORMATTED_VALUE&dateTimeRenderOption=FORMATTED_STRING`,
      );
      const linha = ((atual["values"] as unknown[][] | undefined) ?? [])[0] ?? [];
      if (
        String(linha[0] ?? "") !== a.esperado.sku ||
        String(linha[1] ?? "") !== a.esperado.descricao ||
        String(linha[3] ?? "") !== a.esperado.endereco
      ) throw new Error("A linha da caixa mudou na planilha. Sincronize e tente novamente.");
      if (a.status !== undefined && !statusOficiais.includes(a.status))
        throw new Error("O status escolhido não pertence à lista oficial da planilha.");
      if (a.responsavel && !nomes.includes(a.responsavel))
        throw new Error("O responsável escolhido não pertence à lista oficial da planilha.");

      const dados: { range: string; values: unknown[][] }[] = [];
      // Validade: apenas a célula C, mantendo o formato de data da planilha.
      if (a.validade !== undefined)
        dados.push({
          range: `${ABA}!C${a.sheetRow}`,
          values: [[isoParaSerial(a.validade)]],
        });
      if (a.status !== undefined || a.responsavel !== undefined)
        dados.push({
          range: `${ABA}!E${a.sheetRow}:F${a.sheetRow}`,
          values: [[a.status ?? String(linha[4] ?? ""), a.responsavel ?? String(linha[5] ?? "")]],
        });
      if (dados.length) await chamar(`/spreadsheets/${PLANILHA_ID}/values:batchUpdate`, {
        method: "POST",
        body: JSON.stringify({ valueInputOption: "RAW", data: dados }),
      });

      const confirmado = await chamar(
        `/spreadsheets/${PLANILHA_ID}/values/${encodeURIComponent(`${ABA}!A${a.sheetRow}:F${a.sheetRow}`)}?valueRenderOption=FORMATTED_VALUE&dateTimeRenderOption=FORMATTED_STRING`,
      );
      const valor = ((confirmado["values"] as unknown[][] | undefined) ?? [])[0] ?? [];
      if (a.status !== undefined && String(valor[4] ?? "") !== a.status)
        throw new Error("A planilha não confirmou a alteração de status.");
      if (a.responsavel !== undefined && String(valor[5] ?? "") !== a.responsavel)
        throw new Error("A planilha não confirmou o responsável selecionado.");
      if (a.validade !== undefined && serialParaIso(valor[2]) !== (a.validade || null))
        throw new Error("A planilha não confirmou a alteração de validade.");

      const confirmadoInterpretado = interpretar([valor])[0];
      if (!confirmadoInterpretado) throw new Error("A linha confirmada não pôde ser relida.");
      confirmadoInterpretado.sheetRow = a.sheetRow;
      confirmadoInterpretado.slot = a.esperado.slot;
      confirmados.push(confirmadoInterpretado);
      const { error } = await context.supabase.from("caixas_fechadas").upsert({
        sheet_row: confirmadoInterpretado.sheetRow,
        endereco: confirmadoInterpretado.endereco,
        rack: confirmadoInterpretado.rack,
        linha: confirmadoInterpretado.linha,
        coluna: confirmadoInterpretado.coluna,
        slot: confirmadoInterpretado.slot,
        sku: confirmadoInterpretado.sku,
        descricao: confirmadoInterpretado.descricao,
        validade: confirmadoInterpretado.validade,
        status: confirmadoInterpretado.status,
        responsavel: confirmadoInterpretado.responsavel,
        updated_by: context.userId,
        updated_at: agora,
      } as never, { onConflict: "sheet_row" });
      if (error) throw new Error(error.message);
    }
    return { gravados: alteracoes.length, espacos: confirmados };
  });
