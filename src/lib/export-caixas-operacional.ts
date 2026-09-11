/**
 * PLANILHA 1 — exportação do BANCO OPERACIONAL das Caixas Fechadas.
 *
 * Reabre o arquivo original importado na aba Importação e regrava, linha a
 * linha, apenas os campos operacionais: código, validade, status/disponibilidade
 * e responsável pela retirada. Abas, cabeçalhos, colunas e demais células
 * permanecem exatamente como estavam.
 *
 * Nada aqui tem relação com a PLANILHA 2 (modelo de endereçamento).
 */
import * as XLSX from "xlsx";
import type { EspacoCaixa } from "./caixas.functions";
import { lerModeloOperacional } from "./caixas-import";

const endereco = (col: number, row: number) => XLSX.utils.encode_cell({ c: col, r: row });

/** Escreve mantendo o tipo original da célula (data, número ou texto). */
function gravar(ws: XLSX.WorkSheet, ref: string, valor: string | null, comoData: boolean) {
  const atual = ws[ref] as XLSX.CellObject | undefined;
  if (valor == null || valor === "") {
    if (atual) delete (ws as Record<string, unknown>)[ref];
    return;
  }
  if (comoData) {
    const m = valor.match(/^(\d{4})-(\d{2})/);
    if (m) {
      const cel: XLSX.CellObject = {
        t: "d",
        v: new Date(Number(m[1]), Number(m[2]) - 1, 1),
        z: (atual?.z as string) ?? "mm/yyyy",
      };
      (ws as Record<string, unknown>)[ref] = cel;
      return;
    }
  }
  (ws as Record<string, unknown>)[ref] = { ...(atual ?? {}), t: "s", v: valor, w: valor };
}

const mesAno = (iso: string | null) => (iso ? `${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "");

export type ArquivoGerado = { nome: string; blob: Blob };

/** Gera a Planilha 1 atualizada com os dados do banco interno. */
export async function gerarPlanilhaOperacional(espacos: EspacoCaixa[]): Promise<ArquivoGerado> {
  const modelo = await lerModeloOperacional();
  if (!modelo)
    throw new Error(
      "Importe a planilha de Caixas Fechadas na aba Importação de Dados antes de exportar.",
    );

  const wb = XLSX.read(modelo.buffer, { type: "array", cellDates: true, cellStyles: true });
  const ws = wb.Sheets[modelo.aba];
  if (!ws) throw new Error(`A aba "${modelo.aba}" não existe mais no arquivo importado.`);

  const { codigo, validade, status, resp } = modelo.cols;
  const validadeComoData = (() => {
    if (validade < 0) return false;
    const ref = endereco(validade, 1);
    const cel = ws[ref] as XLSX.CellObject | undefined;
    return cel?.t === "d" || cel?.t === "n";
  })();

  for (const e of espacos) {
    const linha = e.sheetRow - 1; // sheetRow é 1-based com cabeçalho na linha 1
    if (linha < 1) continue;
    if (codigo >= 0) gravar(ws, endereco(codigo, linha), e.sku || null, false);
    if (validade >= 0)
      gravar(
        ws,
        endereco(validade, linha),
        validadeComoData ? e.validade : mesAno(e.validade),
        validadeComoData,
      );
    if (status >= 0) gravar(ws, endereco(status, linha), e.status || null, false);
    if (resp >= 0) gravar(ws, endereco(resp, linha), e.responsavel || null, false);
  }

  const buf = XLSX.write(wb, { bookType: "xlsx", type: "array", cellStyles: true }) as ArrayBuffer;
  const blob = new Blob([buf], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const base = modelo.nomeArquivo.replace(/\.xlsx?$/i, "");
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return {
    nome: `${base} - atualizado ${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}.xlsx`,
    blob,
  };
}
