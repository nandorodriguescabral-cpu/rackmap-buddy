/**
 * PLANILHA 1 — exportação do BANCO OPERACIONAL das Caixas Fechadas.
 *
 * REGRA: o arquivo importado é o MODELO REAL. Aqui ele NÃO é reconstruído.
 * Abrimos os bytes originais (.xlsx é um zip), reescrevemos apenas as células
 * de código, validade, status e responsável e salvamos uma cópia. Estilos,
 * fórmulas, listas suspensas, validações, mesclagens, filtros, larguras,
 * alturas e todas as demais abas permanecem exatamente como estavam.
 *
 * Nada aqui tem relação com a PLANILHA 2 (modelo de endereçamento).
 */
import JSZip from "jszip";
import * as XLSX from "xlsx";
import type { EspacoCaixa } from "./caixas.functions";
import { lerModeloOperacional } from "./caixas-import";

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

const colIndexFromRef = (ref: string) => {
  const letters = ref.replace(/[0-9]/g, "");
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n;
};

type Alteracao = { ref: string; texto?: string | null; numero?: number; pularFormula?: boolean };

/** Reescreve apenas as células indicadas dentro do XML original da aba. */
function aplicarNoXml(xmlOriginal: string, alteracoes: Alteracao[]) {
  let xml = xmlOriginal;
  const prefix = /<(\w+:)?worksheet/.exec(xml)?.[1] ?? "";
  const P = prefix.replace(":", "\\:");
  const esc = (v: string) =>
    v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  // preserva o estilo (s="…") da célula; remove só tipo e referência
  const manterAtributos = (attrs: string) =>
    attrs
      .replace(/\s*\bt="[^"]*"/g, "")
      .replace(/\s*\br="[^"]*"/g, "")
      .trim();

  for (const a of alteracoes) {
    const ref = a.ref;
    const linha = Number(ref.replace(/[A-Z]/g, ""));
    const cellRe = new RegExp(
      `<${P}c\\b([^>]*\\br="${ref}"[^>]*?)(\\/>|>[\\s\\S]*?<\\/${P}c>)`,
    );
    const match = xml.match(cellRe);
    const celula = (attrs: string) => {
      const base = `<${prefix}c r="${ref}"${attrs ? " " + attrs : ""}`;
      if (a.numero != null) return `${base}><${prefix}v>${a.numero}</${prefix}v></${prefix}c>`;
      if (a.texto)
        return `${base} t="inlineStr"><${prefix}is><${prefix}t xml:space="preserve">${esc(a.texto)}</${prefix}t></${prefix}is></${prefix}c>`;
      return `${base}/>`; // vazia, mantendo o estilo original
    };

    if (match) {
      if (a.pularFormula && /<(\w+:)?f[\s>/]/.test(match[2] ?? "")) continue;
      xml = xml.replace(cellRe, celula(manterAtributos(match[1] ?? "")));
      continue;
    }
    if (a.numero == null && !a.texto) continue;

    // célula ainda não existe: insere na linha, em ordem de coluna
    const alvo = colIndexFromRef(ref);
    const nova = celula("");
    const rowRe = new RegExp(`(<${P}row\\b[^>]*\\br="${linha}"[^>]*>)([\\s\\S]*?)(<\\/${P}row>)`);
    const rowMatch = xml.match(rowRe);
    if (rowMatch) {
      const interno = rowMatch[2] ?? "";
      const celulas = [
        ...interno.matchAll(
          new RegExp(`<${P}c\\b[^>]*\\br="([A-Z]+\\d+)"[\\s\\S]*?(?:\\/>|<\\/${P}c>)`, "g"),
        ),
      ];
      const anterior = celulas.filter((c) => colIndexFromRef(c[1]!) < alvo).pop();
      const atualizado = anterior
        ? interno.replace(anterior[0], anterior[0] + nova)
        : nova + interno;
      xml = xml.replace(rowRe, `$1${atualizado}$3`);
      continue;
    }
    const linhaVaziaRe = new RegExp(`<${P}row\\b([^>]*\\br="${linha}"[^>]*)\\/>`);
    if (linhaVaziaRe.test(xml))
      xml = xml.replace(linhaVaziaRe, `<${prefix}row$1>${nova}</${prefix}row>`);
  }
  return xml;
}

/** Caminho interno da aba dentro do zip, pelo nome. */
async function caminhoDaAba(zip: JSZip, nomeAba: string) {
  const wbXml = await zip.file("xl/workbook.xml")!.async("string");
  const relsXml = await zip.file("xl/_rels/workbook.xml.rels")!.async("string");
  const tag = [...wbXml.matchAll(/<sheet[^>]*\/?>/g)].find((m) =>
    m[0].includes(`name="${nomeAba.replace(/&/g, "&amp;")}"`),
  );
  const rid = tag?.[0].match(/r:id="([^"]+)"/)?.[1];
  const target = rid
    ? relsXml.match(new RegExp(`Id="${rid}"[^>]*Target="([^"]+)"`))?.[1]
    : "worksheets/sheet1.xml";
  return `xl/${(target ?? "worksheets/sheet1.xml").replace(/^\/?xl\//, "")}`;
}

const mesAno = (iso: string | null) => (iso ? `${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "");

/** Serial do Excel (1899-12-30 = 0) para o dia 01 do mês da validade. */
const serialExcel = (iso: string) => {
  const [ano, mes] = iso.split("-").map(Number);
  const base = Date.UTC(1899, 11, 30);
  return Math.round((Date.UTC(ano!, (mes ?? 1) - 1, 1) - base) / 86400000);
};

export type ArquivoGerado = { nome: string; blob: Blob };

/** Gera a Planilha 1: arquivo original + somente as células alteradas. */
export async function gerarPlanilhaOperacional(espacos: EspacoCaixa[]): Promise<ArquivoGerado> {
  const modelo = await lerModeloOperacional();
  if (!modelo)
    throw new Error(
      "Importe a planilha de Caixas Fechadas na aba Importação de Dados antes de exportar.",
    );

  const { codigo, descricao, validade, status, resp } = modelo.cols;

  // descobre se a coluna de validade é data/número no arquivo original
  let validadeNumerica = false;
  if (validade >= 0) {
    const wb = XLSX.read(modelo.buffer, { type: "array", cellDates: false, bookSheets: false });
    const ws = wb.Sheets[modelo.aba];
    for (let r = 2; r <= 30 && ws; r++) {
      const cel = ws[`${colLetter(validade)}${r}`] as XLSX.CellObject | undefined;
      if (cel?.t === "n") {
        validadeNumerica = true;
        break;
      }
      if (cel?.t === "s") break;
    }
  }

  const alteracoes: Alteracao[] = [];
  for (const e of espacos) {
    const linha = e.sheetRow;
    if (linha < 2) continue;
    if (codigo >= 0) alteracoes.push({ ref: `${colLetter(codigo)}${linha}`, texto: e.sku || null });
    if (descricao >= 0)
      alteracoes.push({
        ref: `${colLetter(descricao)}${linha}`,
        texto: e.sku ? e.descricao || null : null,
        pularFormula: true,
      });
    if (validade >= 0) {
      const ref = `${colLetter(validade)}${linha}`;
      if (!e.validade) alteracoes.push({ ref, texto: null });
      else if (validadeNumerica) alteracoes.push({ ref, numero: serialExcel(e.validade) });
      else alteracoes.push({ ref, texto: mesAno(e.validade) });
    }
    if (status >= 0) alteracoes.push({ ref: `${colLetter(status)}${linha}`, texto: e.status || null });
    if (resp >= 0)
      alteracoes.push({ ref: `${colLetter(resp)}${linha}`, texto: e.responsavel || null });
  }

  const zip = await JSZip.loadAsync(modelo.buffer);
  const caminho = await caminhoDaAba(zip, modelo.aba);
  const arquivoAba = zip.file(caminho);
  if (!arquivoAba) throw new Error(`A aba "${modelo.aba}" não existe mais no arquivo importado.`);
  const xml = await arquivoAba.async("string");
  zip.file(caminho, aplicarNoXml(xml, alteracoes));

  const blob = await zip.generateAsync({
    type: "blob",
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    compression: "DEFLATE",
  });

  const base = modelo.nomeArquivo.replace(/\.xlsx?$/i, "");
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return {
    nome: `${base} - atualizado ${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}.xlsx`,
    blob,
  };
}
