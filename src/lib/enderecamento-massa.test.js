import { describe, expect, test } from "bun:test";
import * as XLSX from "xlsx";
import JSZip from "jszip";
import { prepararLote } from "./enderecamento-massa";
import { codigoArmazenado, normalizarSku, skusDaPosicao } from "./sku";
import { indicadoresPorRua, indicadoresProdutos } from "./indicadores";
import { parseWorkbook, patchWorkbook } from "./xlsx-io";
const pos = (codigo, id = "PDV|1-1-A") => ({ id, codigo, label: "1-1-A", estacao: "PDV", rack: 1, linha: "1", coluna: "A", sheetRow: 2 });
const dez = Array.from({ length: 10 }, (_, i) => String(12345 + i));
describe("Regras de endereçamento", () => {
    test("A: dez SKUs em um campo, na ordem e apenas com ponto e vírgula", () => {
        expect(prepararLote(dez.join("\n"), pos(null).id, [pos(null)], dez).codigo).toBe(dez.join(";"));
    });
    test("B: zeros à esquerda não são truncados", () => {
        expect(codigoArmazenado(["0012345", "0006789"])).toBe("0012345;0006789");
        expect(skusDaPosicao("0012345;0006789")).toEqual(["0012345", "0006789"]);
    });
    test("C: acrescenta sem apagar, preservando ordem e removendo repetição", () => {
        expect(prepararLote("21345\n45678\n12345", pos(null).id, [pos("12345;54321")], []).codigo).toBe("12345;54321;21345;45678");
    });
    test("D: PDV conta cada SKU, sem contar o repetido duas vezes", () => {
        const materiais = dez.map((sku) => ({ sku, descricao: "Produto", estoque: 1, extra: {} }));
        expect(indicadoresProdutos(materiais, [pos(dez.join(";")), pos("12345", "PDV|1-1-B")]).emEstoqueEnderecados).toBe(10);
        expect(indicadoresPorRua([pos(dez.join(";")), pos("12345", "PDV|1-1-B")], materiais)[0]?.produtosComEstoque).toBe(10);
    });
    test("H: duplicados, conflitos e códigos inválidos identificados antes da escrita", () => {
        const previa = prepararLote("12345\t12345,54321;12x345", pos(null).id, [pos(null), pos("54321", "MAKE|1-1-A")], ["12345"]);
        expect(previa.duplicados).toBe(1);
        expect(previa.conflitos.map((c) => c.sku)).toEqual(["54321"]);
        expect(previa.invalidos).toEqual(["12x345"]);
        expect(normalizarSku("12345;54321")).toBe("");
    });
    test("F/G/I: exportações repetidas preservam arquivo original, zeros, posições e contadores", async () => {
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["Nr Rack", "Linha", "Coluna", "Codigo Material", "Nome Estacao"], [1, "1", "A", "12345", "PDV"], [2, "1", "B", "54321", "MAKE"]]), "Endereçamento");
        XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["Intacta"], ["=1+1"]]), "Outra aba");
        const original = XLSX.write(wb, { type: "array", bookType: "xlsx" });
        const base = parseWorkbook(original, "original.xlsx");
        const positions = base.posicoes.map((p) => p.estacao === "PDV" ? { ...p, codigo: "0012345;0006789;12345" } : p);
        const antes = JSON.stringify(positions);
        const changes = positions.map((p) => ({ sheetRow: p.sheetRow, codigo: p.codigo }));
        const a = await patchWorkbook(original, base.sheetName, base.codigoColLetter, changes);
        const b = await patchWorkbook(original, base.sheetName, base.codigoColLetter, changes);
        const ra = parseWorkbook(await a.arrayBuffer(), "a.xlsx");
        const rb = parseWorkbook(await b.arrayBuffer(), "b.xlsx");
        expect(ra.posicoes.map((p) => p.codigo)).toEqual(["0012345;0006789;12345", "54321"]);
        expect(rb.posicoes).toEqual(ra.posicoes);
        expect(JSON.stringify(positions)).toBe(antes);
        const za = await JSZip.loadAsync(await a.arrayBuffer());
        const zo = await JSZip.loadAsync(original);
        for (const name of Object.keys(zo.files).filter((n) => n !== "xl/worksheets/sheet1.xml" && !zo.files[n]?.dir)) {
            expect(await za.file(name)?.async("string")).toBe(await zo.file(name)?.async("string"));
        }
    });
});
