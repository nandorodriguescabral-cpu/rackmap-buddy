import JSZip from "jszip";
import { normalizarSku, skusDaPosicao, codigoArmazenado } from "./sku";
import * as XLSX from "xlsx";
import type { BaseData, Position, Produto } from "./types";

const clean = (v: unknown) => (v == null ? "" : String(v).trim());

const colLetter = (index0: number) => {
  let n = index0 + 1;
  let s = "";
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
};

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "");

/** exact match first, then startsWith, then includes — evita "Linha" casar com "Area Linha Separaçao" */
const findCol = (header: string[], candidates: string[]) => {
  const hs = header.map((h) => norm(h ?? ""));
  for (const c of candidates.map(norm)) {
    const exato = hs.indexOf(c);
    if (exato >= 0) return exato;
  }
  for (const c of candidates.map(norm)) {
    const i = hs.findIndex((h) => h.startsWith(c));
    if (i >= 0) return i;
  }
  for (const c of candidates.map(norm)) {
    const i = hs.findIndex((h) => h.includes(c));
    if (i >= 0) return i;
  }
  return -1;
};

/** Reads the workbook into positions + products, keeping the original row numbers. */
export function parseWorkbook(buffer: ArrayBuffer, fileName: string): BaseData {
  const wb = XLSX.read(buffer, { type: "array", cellText: true, raw: false });
  const sheetName = wb.SheetNames[0]!;
  const ws = wb.Sheets[sheetName]!;
  const rows = XLSX.utils.sheet_to_json<(string | number | null)[]>(ws, {
    header: 1,
    raw: false,
    defval: null,
    blankrows: true,
  });
  const headerRowIdx = rows.findIndex((r) => findCol((r ?? []).map(clean), ["codigomaterial", "codigo"]) >= 0);
  if (headerRowIdx < 0) throw new Error("Não encontrei a coluna de código de material na planilha.");
  const header = (rows[headerRowIdx] ?? []).map(clean);

  const iRack = findCol(header, ["nrrack", "rack"]);
  const iLinha = findCol(header, ["linha"]);
  const iColuna = findCol(header, ["coluna"]);
  const iCodigo = findCol(header, ["codigomaterial", "codigo"]);
  const iEstacao = findCol(header, ["nomeestacao", "estacao"]);
  const iDesc = findCol(header, ["descricao", "material descricao", "produto"]);

  if (iRack < 0 || iLinha < 0 || iColuna < 0)
    throw new Error("A planilha precisa das colunas Nr Rack, Linha e Coluna.");

  const posicoes: Position[] = [];
  const produtosMap = new Map<string, Produto>();

  for (let r = headerRowIdx + 1; r < rows.length; r++) {
    const row = rows[r];
    if (!row) continue;
    const rack = Number(clean(row[iRack]));
    const linha = clean(row[iLinha]);
    const coluna = clean(row[iColuna]).toUpperCase();
    if (!rack || !linha || !coluna) continue;
    // SKU sempre como TEXTO, pela função central de normalização
    const codigo = codigoArmazenado(skusDaPosicao(row[iCodigo] as string)) || null;
    const estacao = iEstacao >= 0 ? clean(row[iEstacao]) : "";
    const label = `${rack}-${linha}-${coluna}`;
    const id = estacao ? `${estacao}|${label}` : label;
    posicoes.push({
      id,
      label,
      rack,
      linha,
      coluna,
      estacao,
      sheetRow: r + 1,
      codigo,
    });
    // a célula pode trazer 2 SKUs separados por ";" — cada um vira um produto
    for (const sku of skusDaPosicao(codigo)) {
      const descricao = iDesc >= 0 ? clean(row[iDesc]) : "";
      const existente = produtosMap.get(sku);
      if (!existente) produtosMap.set(sku, { codigo: sku, descricao, posicaoId: id });
      else if (!existente.descricao && descricao) existente.descricao = descricao;
    }

  }

  return {
    nomeArquivoOriginal: fileName,
    sheetName,
    codigoColLetter: colLetter(iCodigo),
    headerRow: headerRowIdx + 1,
    posicoes,
    produtos: [...produtosMap.values()].sort((a, b) => a.codigo.localeCompare(b.codigo)),
    importadoEm: new Date().toISOString(),
  };
}

const colIndexFromRef = (ref: string) => {
  const letters = ref.replace(/[0-9]/g, "");
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n;
};

/**
 * Duplicates the original .xlsx bytes and rewrites ONLY the code cells that changed.
 * Everything else (styles, widths, formulas, filters, other sheets) is untouched.
 */
export async function patchWorkbook(
  original: ArrayBuffer,
  sheetName: string,
  codigoColLetter: string,
  changes: { sheetRow: number; codigo: string | null }[],
): Promise<Blob> {
  const zip = await JSZip.loadAsync(original);

  // resolve sheet name -> worksheet xml path
  const wbXml = await zip.file("xl/workbook.xml")!.async("string");
  const relsXml = await zip.file("xl/_rels/workbook.xml.rels")!.async("string");
  const sheetTag = [...wbXml.matchAll(/<sheet[^>]*\/?>/g)].find((m) =>
    m[0].includes(`name="${sheetName.replace(/&/g, "&amp;")}"`),
  );
  const rid = sheetTag?.[0].match(/r:id="([^"]+)"/)?.[1];
  const target = rid
    ? relsXml.match(new RegExp(`Id="${rid}"[^>]*Target="([^"]+)"`))?.[1]
    : "worksheets/sheet1.xml";
  const path = `xl/${(target ?? "worksheets/sheet1.xml").replace(/^\/?xl\//, "")}`;
  let xml = (await zip.file(path)!.async("string")) as string;

  const targetColIdx = colIndexFromRef(codigoColLetter + "1");
  // some producers namespace every tag (<x:c ...>); detect and reuse the prefix
  const prefix = /<(\w+:)?worksheet/.exec(xml)?.[1] ?? "";
  const P = prefix.replace(":", "\\:");
  const esc = (v: string) => v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const keepAttrs = (attrs: string) =>
    attrs
      .replace(/\s*\bt="[^"]*"/g, "")
      .replace(/\s*\br="[^"]*"/g, "")
      .trim();

  for (const change of changes) {
    const ref = `${codigoColLetter}${change.sheetRow}`;
    const cellRe = new RegExp(
      `<${P}c\\b([^>]*\\br="${ref}"[^>]*?)(\\/>|>[\\s\\S]*?<\\/${P}c>)`,
    );
    const match = xml.match(cellRe);
    const value = change.codigo;
    const cellFor = (attrs: string) =>
      value
        ? `<${prefix}c r="${ref}"${attrs ? " " + attrs : ""} t="inlineStr"><${prefix}is><${prefix}t>${esc(value)}</${prefix}t></${prefix}is></${prefix}c>`
        : `<${prefix}c r="${ref}"${attrs ? " " + attrs : ""}/>`;
    if (match) {
      xml = xml.replace(cellRe, cellFor(keepAttrs(match[1] ?? "")));
      continue;
    }
    if (!value) continue;
    // cell does not exist yet: insert it inside its row, in column order
    const rowRe = new RegExp(`(<${P}row\\b[^>]*\\br="${change.sheetRow}"[^>]*>)([\\s\\S]*?)(<\\/${P}row>)`);
    const rowMatch = xml.match(rowRe);
    const newCell = cellFor("");
    if (rowMatch) {
      const rowInner = rowMatch[2] ?? "";
      const cells = [
        ...rowInner.matchAll(new RegExp(`<${P}c\\b[^>]*\\br="([A-Z]+\\d+)"[\\s\\S]*?(?:\\/>|<\\/${P}c>)`, "g")),
      ];
      const after = cells.filter((c) => colIndexFromRef(c[1]!) < targetColIdx).pop();
      const inner = after ? rowInner.replace(after[0], after[0] + newCell) : newCell + rowInner;
      xml = xml.replace(rowRe, `$1${inner}$3`);
    } else {
      const emptyRowRe = new RegExp(`<${P}row\\b([^>]*\\br="${change.sheetRow}"[^>]*)\\/>`);
      if (emptyRowRe.test(xml)) {
        xml = xml.replace(emptyRowRe, `<${prefix}row$1>${newCell}</${prefix}row>`);
      }
    }
  }


  zip.file(path, xml);
  return zip.generateAsync({
    type: "blob",
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    compression: "DEFLATE",
  });
}

export function nomeArquivoExportado(original: string) {
  const base = original.replace(/\.xlsx$/i, "");
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${base}_ATUALIZADO_${p(d.getDate())}-${p(d.getMonth() + 1)}-${d.getFullYear()}_${p(d.getHours())}-${p(d.getMinutes())}.xlsx`;
}
