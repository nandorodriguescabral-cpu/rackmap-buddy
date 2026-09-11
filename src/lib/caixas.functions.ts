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

/**
 * IMPORTAÇÃO a partir do modelo (planilha online).
 *
 * A planilha é apenas MODELO de importação/exportação: o sistema traz a
 * estrutura (endereço, rack, linha, coluna, espaço, código e descrição) e
 * NUNCA sobrescreve os dados operacionais internos já existentes
 * (status, responsável e validade). A operação diária acontece só no sistema.
 */
export const sincronizarCaixas = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async (): Promise<{ espacos: EspacoCaixa[] }> => {
    const dados = await chamar(
      `/spreadsheets/${PLANILHA_ID}/values/${encodeURIComponent(`${ABA}!A2:F`)}?valueRenderOption=FORMATTED_VALUE&dateTimeRenderOption=FORMATTED_STRING`,
    );
    const espacos = interpretar((dados["values"] as unknown[][]) ?? []);
    if (!espacos.length) return { espacos };

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // Dados operacionais internos já registrados — têm prioridade sobre a planilha.
    const internos = new Map<
      number,
      { status: string; responsavel: string; validade: string | null }
    >();
    for (let de = 0; ; ) {
      const { data, error } = await supabaseAdmin
        .from("caixas_fechadas")
        .select("sheet_row,status,responsavel,validade")
        .order("sheet_row")
        .range(de, de + 999);
      if (error) throw new Error(error.message);
      if (!data?.length) break;
      for (const linha of data)
        internos.set(linha.sheet_row, {
          status: linha.status ?? "",
          responsavel: linha.responsavel ?? "",
          validade: linha.validade ?? null,
        });
      de += data.length;
      if (data.length < 1000) break;
    }

    const agora = new Date().toISOString();
    for (const e of espacos) {
      const interno = internos.get(e.sheetRow);
      if (interno) {
        e.status = interno.status || e.status;
        e.responsavel = interno.responsavel;
        e.validade = interno.validade ?? e.validade;
      }
    }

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
        status: e.status || "Disponivel",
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

