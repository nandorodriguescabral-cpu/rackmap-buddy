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

/** Serial do Sheets -> "AAAA-MM-01". */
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
    const endereco = String(linha?.[3] ?? "").trim();
    if (!endereco) return;
    const slot = (contador.get(endereco) ?? 0) + 1;
    contador.set(endereco, slot);
    const { rack, linha: l, coluna } = partesEndereco(endereco);
    const bruto = String(linha?.[0] ?? "").replace(/\D/g, "");
    espacos.push({
      sheetRow: i + 2, // a leitura começa na linha 2 da planilha
      endereco,
      rack,
      linha: l,
      coluna,
      slot,
      sku: bruto ? bruto.slice(-5).padStart(5, "0") : "",
      descricao: String(linha?.[1] ?? "").trim(),
      validade: serialParaIso(linha?.[2]),
      status: String(linha?.[4] ?? "").trim() || "Disponivel",
      responsavel: String(linha?.[5] ?? "").trim(),
    });
  });
  return espacos;
}

/** Lê a planilha inteira e atualiza o espelho no banco central. */
export const sincronizarCaixas = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async (): Promise<{ espacos: EspacoCaixa[] }> => {
    const dados = await chamar(
      `/spreadsheets/${PLANILHA_ID}/values/${ABA}!A2:F5000?valueRenderOption=UNFORMATTED_VALUE`,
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
export const listarResponsaveisCaixas = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async (): Promise<{ nomes: string[] }> => {
    const meta = await chamar(
      `/spreadsheets/${PLANILHA_ID}?ranges=${encodeURIComponent(`${ABA}!F2:F1000`)}` +
        `&includeGridData=true&fields=${encodeURIComponent(
          "sheets(data(rowData(values(dataValidation))))",
        )}`,
    );

    const nomes: string[] = [];
    const push = (v: unknown) => {
      const t = String(v ?? "").trim();
      if (t && !t.startsWith("=") && !nomes.some((n) => n.toUpperCase() === t.toUpperCase()))
        nomes.push(t);
    };

    const sheets = (meta["sheets"] as Record<string, unknown>[] | undefined) ?? [];
    const intervalos = new Set<string>();
    for (const sheet of sheets) {
      for (const bloco of (sheet["data"] as Record<string, unknown>[] | undefined) ?? []) {
        for (const linha of (bloco["rowData"] as Record<string, unknown>[] | undefined) ?? []) {
          for (const cel of (linha["values"] as Record<string, unknown>[] | undefined) ?? []) {
            const dv = cel["dataValidation"] as Record<string, unknown> | undefined;
            const cond = dv?.["condition"] as Record<string, unknown> | undefined;
            if (!cond) continue;
            const tipo = String(cond["type"] ?? "");
            const valores = (cond["values"] as Record<string, unknown>[] | undefined) ?? [];
            for (const v of valores) {
              const bruto = String(v["userEnteredValue"] ?? "").trim();
              if (!bruto) continue;
              if (tipo === "ONE_OF_RANGE" || bruto.startsWith("="))
                intervalos.add(bruto.replace(/^=/, ""));
              else push(bruto);
            }
          }
        }
      }
    }

    for (const intervalo of intervalos) {
      try {
        const dados = await chamar(
          `/spreadsheets/${PLANILHA_ID}/values/${encodeURIComponent(intervalo)}`,
        );
        for (const linha of ((dados["values"] as unknown[][]) ?? [])) push(linha?.[0]);
      } catch (e) {
        console.error("[caixas] lista de responsáveis:", e);
      }
    }

    return { nomes: nomes.sort((a, b) => a.localeCompare(b, "pt-BR")) };
  });

/* ---------------- escrita ---------------- */

type Alteracao = {
  sheetRow: number;
  sku: string;
  descricao: string;
  validade: string | null;
  status: string;
  responsavel: string;
};

/**
 * Grava um ou mais espaços na planilha (colunas A:C e E:F — o endereço na
 * coluna D nunca é tocado) e atualiza o espelho no banco central.
 */
export const gravarEspacosCaixas = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { alteracoes: Alteracao[] }) => ({
    alteracoes: (input.alteracoes ?? []).slice(0, 200).map((a) => ({
      sheetRow: Math.max(2, Math.floor(Number(a.sheetRow) || 0)),
      sku: String(a.sku ?? "").replace(/\D/g, "").slice(0, 5),
      descricao: String(a.descricao ?? "").slice(0, 300),
      validade: /^\d{4}-\d{2}-\d{2}$/.test(String(a.validade ?? "")) ? String(a.validade) : null,
      status: String(a.status ?? "Disponivel").slice(0, 40) || "Disponivel",
      responsavel: String(a.responsavel ?? "").slice(0, 80),
    })),
  }))
  .handler(async ({ data, context }) => {
    const alteracoes = data.alteracoes.filter((a) => a.sheetRow >= 2);
    if (!alteracoes.length) return { gravados: 0 };

    // A coluna B (Descrição) é uma FÓRMULA protegida na planilha: nunca é escrita.
    // Código/status/responsável vão como texto puro (RAW) para preservar zeros à
    // esquerda; a validade vai como data real (USER_ENTERED) para a planilha
    // interpretar 01/MM/AAAA em vez de gravar o número de série.
    const dadosRaw = alteracoes.flatMap((a) => [
      { range: `${ABA}!A${a.sheetRow}`, values: [[a.sku]] },
      {
        range: `${ABA}!E${a.sheetRow}:F${a.sheetRow}`,
        values: [[a.status, a.responsavel]],
      },
    ]);
    const dadosData = alteracoes.map((a) => ({
      range: `${ABA}!C${a.sheetRow}`,
      // dia real escolhido no calendário (DD/MM/AAAA)
      values: [
        [
          a.validade
            ? `${a.validade.slice(8, 10)}/${a.validade.slice(5, 7)}/${a.validade.slice(0, 4)}`
            : "",
        ],
      ],
    }));

    await chamar(`/spreadsheets/${PLANILHA_ID}/values:batchUpdate`, {
      method: "POST",
      body: JSON.stringify({ valueInputOption: "RAW", data: dadosRaw }),
    });
    await chamar(`/spreadsheets/${PLANILHA_ID}/values:batchUpdate`, {
      method: "POST",
      body: JSON.stringify({ valueInputOption: "USER_ENTERED", data: dadosData }),
    });


    const agora = new Date().toISOString();
    for (const a of alteracoes) {
      const { error } = await context.supabase
        .from("caixas_fechadas")
        .update({
          sku: a.sku,
          descricao: a.descricao,
          validade: a.validade,
          status: a.status,
          responsavel: a.responsavel,
          updated_by: context.userId,
          updated_at: agora,
        } as never)
        .eq("sheet_row", a.sheetRow);
      if (error) throw new Error(error.message);
    }
    return { gravados: alteracoes.length };
  });
