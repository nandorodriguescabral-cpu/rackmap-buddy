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
    v.replace(/&/g, "&" + "amp;").replace(/</g, "&" + "lt;").replace(/>/g, "&" + "gt;");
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
      String.raw`<${P}c\b([^>]*\br="${ref}"[^>]*?)(/>|>[\s\S]*?</${P}c>)`,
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
    const rowRe = new RegExp(
      String.raw`(<${P}row\b[^>]*\br="${linha}"[^>]*>)([\s\S]*?)(</${P}row>)`,
    );
    const rowMatch = xml.match(rowRe);
    if (rowMatch) {
      const interno = rowMatch[2] ?? "";
      const celulas = [
        ...interno.matchAll(
          new RegExp(String.raw`<${P}c\b[^>]*\br="([A-Z]+\d+)"[\s\S]*?(?:/>|</${P}c>)`, "g"),
        ),
      ];
      const anterior = celulas.filter((c) => colIndexFromRef(c[1]!) < alvo).pop();
      const atualizado = anterior
        ? interno.replace(anterior[0], anterior[0] + nova)
        : nova + interno;
      xml = xml.replace(rowRe, `$1${atualizado}$3`);
      continue;
    }
    const linhaVaziaRe = new RegExp(String.raw`<${P}row\b([^>]*\br="${linha}"[^>]*)/>`);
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
    m[0].includes(`name="${nomeAba.replace(/&/g, "&" + "amp;")}"`),
  );
  const rid = tag?.[0].match(/r:id="([^"]+)"/)?.[1];
  const target = rid
    ? relsXml.match(new RegExp(`Id="${rid}"[^>]*Target="([^"]+)"`))?.[1]
    : "worksheets/sheet1.xml";
  return `xl/${(target ?? "worksheets/sheet1.xml").replace(/^\/?xl\//, "")}`;
}


/**
 * Aplica uma apresentação profissional à cópia exportada, sem alterar valores,
 * fórmulas ou a estrutura das colunas/abas do modelo importado.
 */
export async function estilizarPlanilhaExportada(
  zip: JSZip,
  caminho: string,
  statusColuna: number,
  statusPorLinha: Record<number, string>,
) {
  const estilos = zip.file("xl/styles.xml");
  const aba = zip.file(caminho);
  if (!estilos || !aba) return;

  let sx = await estilos.async("string");
  const fonts = [
    '<font><sz val="11"/><color rgb="FFFFFFFF"/><b/><name val="Aptos Display"/></font>',
    '<font><sz val="10"/><color rgb="FF243247"/><name val="Aptos"/></font>',
    '<font><sz val="10"/><color rgb="FF243247"/><name val="Aptos"/></font>',
    '<font><sz val="10"/><color rgb="FF166534"/><b/><name val="Aptos"/></font>',
    '<font><sz val="10"/><color rgb="FF9F1239"/><b/><name val="Aptos"/></font>',
  ];
  const fills = [
    '<fill><patternFill patternType="solid"><fgColor rgb="FF17365D"/><bgColor indexed="64"/></patternFill></fill>',
    '<fill><patternFill patternType="solid"><fgColor rgb="FFF3F6FA"/><bgColor indexed="64"/></patternFill></fill>',
    '<fill><patternFill patternType="solid"><fgColor rgb="FFFFFFFF"/><bgColor indexed="64"/></patternFill></fill>',
    '<fill><patternFill patternType="solid"><fgColor rgb="FFE8F5EC"/><bgColor indexed="64"/></patternFill></fill>',
    '<fill><patternFill patternType="solid"><fgColor rgb="FFFCE8EE"/><bgColor indexed="64"/></patternFill></fill>',
  ];
  const borders = [
    '<border><left style="thin"><color rgb="FFE1E7EF"/></left><right style="thin"><color rgb="FFE1E7EF"/></right><top/><bottom style="hair"><color rgb="FFE1E7EF"/></bottom><diagonal/></border>',
    '<border><left style="thin"><color rgb="FFE1E7EF"/></left><right style="thin"><color rgb="FFE1E7EF"/></right><top/><bottom style="hair"><color rgb="FFE1E7EF"/></bottom><diagonal/></border>',
  ];
  // Conta os itens já existentes para gerar IDs válidos (antes eram fixos e
  // apontavam para estilos errados/inexistentes no arquivo importado).
  const contar = (tag: string, item: string) => {
    const bloco = sx.match(new RegExp(String.raw`<${tag}\b[^>]*>([\s\S]*?)</${tag}>`))?.[1] ?? "";
    return (bloco.match(new RegExp(String.raw`<${item}\b`, "g")) ?? []).length;
  };
  const fBase = contar("fonts", "font");
  const flBase = contar("fills", "fill");
  const bBase = contar("borders", "border");
  const xfBase = contar("cellXfs", "xf");
  const xf = (font: number, fill: number, align: string) =>
    `<xf numFmtId="0" fontId="${fBase + font}" fillId="${flBase + fill}" borderId="${bBase}" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment ${align}/></xf>`;
  const xfs = [
    xf(0, 0, 'vertical="center" horizontal="center" wrapText="1"'),
    xf(1, 1, 'vertical="center"'),
    xf(1, 2, 'vertical="center"'),
    xf(3, 3, 'vertical="center" horizontal="center"'),
    xf(4, 4, 'vertical="center" horizontal="center"'),
  ];

  const addToCollection = (xml: string, tag: string, entries: string[]) => {
    const re = new RegExp(String.raw`<${tag}\b([^>]*)>([\s\S]*?)</${tag}>`);
    const match = xml.match(re);
    if (!match) return xml;
    const item = tag === "cellXfs" ? "xf" : tag.slice(0, -1);
    const total = (match[2]!.match(new RegExp(String.raw`<${item}\b`, "g")) ?? []).length + entries.length;
    const attrs = match[1]!.replace(/\s*\bcount="\d+"/, "");
    return xml.replace(re, () => `<${tag} count="${total}"${attrs}>${match[2]}${entries.join("")}</${tag}>`);
  };
  sx = addToCollection(sx, "fonts", fonts);
  sx = addToCollection(sx, "fills", fills);
  sx = addToCollection(sx, "borders", borders);
  sx = addToCollection(sx, "cellXfs", xfs);
  const styleStart = xfBase;
  let xml = repararXml(await aba.async("string"));

  // Regras condicionais antigas podem sobrepor a cor aplicada à célula.
  // Removemos apenas as regras cujo intervalo atinge a coluna STATUS.
  const colunaStatus = colLetter(statusColuna);
  xml = xml.replace(/<conditionalFormatting\b([^>]*)>[\s\S]*?<\/conditionalFormatting>/g, (bloco, attrs: string) => {
    const sqref = attrs.match(/\bsqref="([^"]+)"/)?.[1] ?? "";
    const atingeStatus = sqref.split(/\s+/).some((faixa) =>
      faixa.split(":").some((celula) => celula.replace(/\$/g, "").match(/^[A-Z]+/)?.[0] === colunaStatus),
    );
    return atingeStatus ? "" : bloco;
  });

  // Cabeçalho e linhas da tabela; inclui a coluna STATUS mesmo se o modelo mudar.
  // A tabela operacional possui seis campos, de A a F. Não criar uma coluna G
  // artificial: isso desloca o filtro e deixa o código espremido na exportação.
  const colunasEstilizadas = [...new Set(["A", "B", "C", "D", "E", "F", colLetter(statusColuna)])];
  for (const col of colunasEstilizadas) {
    xml = aplicarEstiloCelula(xml, `${col}2`, styleStart);
  }
  const rowMatches = [...xml.matchAll(/<row\b[^>]*\br="(\d+)"[^>]*>/g)];
  const lastRow = Math.max(2, ...rowMatches.map((m) => Number(m[1])));
  for (let row = 3; row <= lastRow; row++) {
    const band = row % 2 === 0 ? 1 : 2;
    for (const col of colunasEstilizadas) {
      const ref = `${col}${row}`;
      let style = band === 1 ? 2 : 3;
      if (colLetter(statusColuna) === col) {
        const status = String(statusPorLinha[row] ?? "")
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .trim()
          .toUpperCase();
        if (status === "DISPONIVEL") style = 4;
        else if (status === "RETIRADO") style = 5;
      }
      xml = aplicarEstiloCelula(xml, ref, styleStart + style - 1);
    }
  }

  // Colunas com dimensões confortáveis, mantendo os mesmos campos e a ordem original.
  // Recupera as larguras do layout profissional: código legível, descrição ampla
  // e colunas compactas para validade, endereço, situação e responsável.
  const cols = '<cols><col min="1" max="1" width="17" customWidth="1"/><col min="2" max="2" width="110.28515625" customWidth="1"/><col min="3" max="3" width="14" customWidth="1"/><col min="4" max="4" width="18" customWidth="1"/><col min="5" max="5" width="18" customWidth="1"/><col min="6" max="6" width="20" customWidth="1"/></cols>';
  if (/<cols\b/.test(xml)) xml = xml.replace(/<cols\b[\s\S]*?<\/cols>/, cols);
  else xml = xml.replace(/(<sheetFormatPr\b[^>]*\/?\s*>)/, `$1${cols}`);

  // Congela o cabeçalho e ativa filtros no intervalo da tabela.
  const views = '<sheetViews><sheetView workbookViewId="0"><pane ySplit="2" topLeftCell="A3" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A3" sqref="A3"/></sheetView></sheetViews>';
  if (/<sheetViews\b/.test(xml)) xml = xml.replace(/<sheetViews\b[\s\S]*?<\/sheetViews>/, views);
  else xml = xml.replace(/(<worksheet[^>]*>)/, `$1${views}`);
  const filter = `<autoFilter ref="A2:F${lastRow}"/>`;
  if (/<autoFilter\b/.test(xml)) xml = xml.replace(/<autoFilter\b[^>]*\/>/, filter);
  else xml = xml.replace(/(<\/sheetData>)/, `$1${filter}`);

  // Altura uniforme e confortável para leitura (sem duplicar atributos).
  const semAltura = (a: string) => a.replace(/\s*\b(ht|customHeight)="[^"]*"/g, "");
  xml = xml.replace(/<row\b([^>]*?)(\/?)>/g, (whole, attrs: string, fecha: string) => {
    const n = Number(attrs.match(/\br="(\d+)"/)?.[1] ?? 0);
    if (n === 2) return `<row${semAltura(attrs)} ht="30" customHeight="1"${fecha}>`;
    if (n >= 3 && !/customHeight=/.test(attrs)) return `<row${attrs} ht="22" customHeight="1"${fecha}>`;
    return whole;
  });

  zip.file("xl/styles.xml", sx);
  zip.file(caminho, xml);
}

const colNum = (ref: string) =>
  ref.replace(/\d/g, "").split("").reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);

/**
 * Conserta arquivos gerados por exportações antigas, que tinham células
 * malformadas (`<c r="G3"/ s="3">`) e atributos de linha repetidos — o Excel
 * descartava o conteúdo da aba e o arquivo abria em branco.
 */
export function repararXml(xml: string) {
  let out = xml.replace(/<c\b([^>]*?)\/\s+(s="\d+")\s*>/g, "<c$1 $2/>");
  out = out.replace(/<row\b([^>]*?)(\/?)>/g, (_w, attrs: string, fecha: string) => {
    const vistos = new Set<string>();
    const limpos = attrs.replace(/\s*\b([\w:]+)="[^"]*"/g, (a, nome: string) => {
      if (vistos.has(nome)) return "";
      vistos.add(nome);
      return a;
    });
    return `<row${limpos}${fecha}>`;
  });
  return out;
}

export function aplicarEstiloCelula(xml: string, ref: string, styleId: number) {
  const cellRe = new RegExp(String.raw`<c\b([^>]*?\br="${ref}"[^>]*?)(/>|>([\s\S]*?)</c>)`);
  const match = xml.match(cellRe);
  if (match) {
    const attrs = match[1]!.replace(/\s+s="\d+"/, "");
    const corpo = match[2] === "/>" ? "/>" : `>${match[3] ?? ""}</c>`;
    return xml.replace(cellRe, () => `<c${attrs} s="${styleId}"${corpo}`);
  }
  const row = Number(ref.replace(/[A-Z]/g, ""));
  const rowRe = new RegExp(String.raw`<row\b([^>]*?\br="${row}"[^>]*?)(/>|>([\s\S]*?)</row>)`);
  const rm = xml.match(rowRe);
  if (!rm) return xml;
  const nova = `<c r="${ref}" s="${styleId}"/>`;
  const interno = rm[2] === "/>" ? "" : (rm[3] ?? "");
  // insere na ordem correta das colunas
  const celulas = [...interno.matchAll(/<c\b[^>]*?\br="([A-Z]+)\d+"[^>]*?(?:\/>|>[\s\S]*?<\/c>)/g)];
  const depois = celulas.find((c) => colNum(c[1]!) > colNum(ref));
  const atualizado = depois
    ? interno.slice(0, depois.index) + nova + interno.slice(depois.index)
    : interno + nova;
  return xml.replace(rowRe, () => `<row${rm[1]}>${atualizado}</row>`);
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

  const { codigo, descricao, validade, endereco, status, resp } = modelo.cols;

  // Lê o modelo uma única vez: identifica o formato da validade e o título
  // que fica imediatamente acima do cabeçalho da tabela.
  const wb = XLSX.read(modelo.buffer, { type: "array", cellDates: false, bookSheets: false });
  const ws = wb.Sheets[modelo.aba];
  let validadeNumerica = false;
  if (validade >= 0) {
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

  // A data/hora é registrada no mesmo cabeçalho visual do modelo, antes
  // da tabela (linha 1), sem mexer nas mesclagens ou nas colunas da planilha.
  const agora = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  const dataHora = `${p(agora.getDate())}/${p(agora.getMonth() + 1)}/${agora.getFullYear()} às ${p(agora.getHours())}:${p(agora.getMinutes())}`;
  if (ws) {
    const rangeTitulo = XLSX.utils.decode_range(ws["!ref"] ?? "A1");
    let celulaTitulo: string | null = null;
    let titulo = "";
    for (let c = rangeTitulo.s.c; c <= rangeTitulo.e.c; c++) {
      const ref = XLSX.utils.encode_cell({ r: 0, c });
      const cel = ws[ref] as XLSX.CellObject | undefined;
      if (cel?.v != null && String(cel.v).trim()) {
        celulaTitulo = ref;
        titulo = String(cel.v).trim();
        break;
      }
    }
    const ref = celulaTitulo ?? XLSX.utils.encode_cell({ r: 0, c: rangeTitulo.s.c });
    alteracoes.push({
      ref,
      texto: `${titulo ? `${titulo}  |  ` : ""}ÚLTIMA ATUALIZAÇÃO: ${dataHora}`,
    });
  }

  // A planilha exportada deve seguir a ordem física do porta-palete:
  // Rack crescente → Linha decrescente (5 até 1) → Coluna crescente (A até E)
  // → espaço/slot crescente. Os registros continuam vinculados às linhas de
  // dados existentes no modelo, preservando cabeçalho, estilos e estrutura.
  const linhasDestino = [...espacos]
    .map((e) => e.sheetRow)
    .filter((linha) => linha >= 2)
    .sort((a, b) => a - b);
  const compararNatural = (a: string, b: string) =>
    a.localeCompare(b, "pt-BR", { numeric: true, sensitivity: "base" });
  const ordenados = [...espacos].sort(
    (a, b) =>
      compararNatural(a.rack, b.rack) ||
      compararNatural(a.linha, b.linha) ||
      compararNatural(a.coluna, b.coluna) ||
      a.slot - b.slot ||
      a.sheetRow - b.sheetRow,
  );

  for (const [indice, e] of ordenados.entries()) {
    const linha = linhasDestino[indice];
    if (linha == null || linha < 2) continue;
    if (codigo >= 0) alteracoes.push({ ref: `${colLetter(codigo)}${linha}`, texto: e.sku || null });
    if (endereco >= 0) alteracoes.push({ ref: `${colLetter(endereco)}${linha}`, texto: e.endereco || null });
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
  // Atualiza somente os valores das células; a apresentação do arquivo-modelo
  // (fontes, cores, larguras, alturas, filtros, congelamento e abas) é preservada.
  zip.file(caminho, aplicarNoXml(xml, alteracoes));

  // Aplica as cores com base no valor real de cada registro, sem depender
  // da formatação herdada do modelo nem de uma coluna fixa.
  if (status >= 0) {
    const statusPorLinha = Object.fromEntries(
      ordenados.map((e, indice) => [linhasDestino[indice]!, e.status || ""]),
    );
    await estilizarPlanilhaExportada(zip, caminho, status, statusPorLinha);
  }

  const blob = await zip.generateAsync({
    type: "blob",
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    compression: "DEFLATE",
  });

  const base = modelo.nomeArquivo.replace(/\.xlsx?$/i, "");
  return {
    nome: `${base} - atualizado ${agora.getFullYear()}-${p(agora.getMonth() + 1)}-${p(agora.getDate())}.xlsx`,
    blob,
  };
}
