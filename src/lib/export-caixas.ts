/**
 * Exportação do ENDEREÇAMENTO DAS CAIXAS FECHADAS no modelo oficial.
 *
 * O modelo é a planilha "LinhaSeparacao" da empresa: mesmas abas, mesmos
 * cabeçalhos, mesma ordem de colunas. Só o "Codigo Material" é preenchido —
 * validade, caixas, responsável e histórico NUNCA são exportados.
 *
 * Agrupamento: uma linha por posição física; códigos diferentes na mesma
 * posição são unidos por ";" e códigos repetidos aparecem uma única vez.
 */
import * as XLSX from "xlsx";
import { normalizarSku } from "./sku";
import { ordemNatural, type EspacoCaixa } from "./caixas";

const CABECALHO = [
  "Nome estacao",
  "Nr Rack",
  "Area Linha Separaçao",
  "Linha",
  "Coluna",
  "Codigo Material",
  "Conferencia Obrigatoria",
] as const;

const LEGENDA: (string | null)[][] = [
  ["Nome", "Descrição", "Obrigatório", "Obs"],
  ["Nome estacao", "Nome estacao", "Sim", null],
  ["Nr Rack", "Nr Rack", "Sim", null],
  [
    "Area Linha Separaçao",
    "Area Linha Separaçao",
    "Não",
    "1 - Alto Giro <br/> 2 - Médio Giro <br/> 3 - Área RF <br/> 4 - Baixo Giro <br/> 5 - Picking by Light",
  ],
  ["Linha", "Linha", "Sim", null],
  ["Coluna", "Coluna", "Sim", null],
  [
    "Codigo Material",
    "Para que o código de material seja considerado válido no processo de endereçamento, é necessário que ele esteja ativo (ou seja, não expirado).",
    "Não",
    null,
  ],
  ["Conferencia Obrigatoria", "Conferencia Obrigatoria", "Sim", null],
];

const NOME_ESTACAO = "porta palet";
const AREA = "4";

const soDigitos = (v: string) => Number(String(v).replace(/\D/g, "")) || 0;

/** Uma linha por posição, com os códigos únicos daquela posição. */
export function linhasModeloCaixas(espacos: EspacoCaixa[]) {
  const porPosicao = new Map<string, { rack: string; linha: string; coluna: string; skus: string[] }>();
  for (const e of espacos) {
    const chave = `${e.rack}|${e.linha}|${e.coluna}`;
    let p = porPosicao.get(chave);
    if (!p) {
      p = { rack: e.rack, linha: e.linha, coluna: e.coluna, skus: [] };
      porPosicao.set(chave, p);
    }
    const sku = normalizarSku(e.sku);
    if (sku && !p.skus.includes(sku)) p.skus.push(sku);
  }

  return [...porPosicao.values()]
    .sort(
      (a, b) =>
        ordemNatural(a.rack, b.rack) ||
        ordemNatural(a.linha, b.linha) ||
        ordemNatural(a.coluna, b.coluna),
    )
    .map((p) => [
      NOME_ESTACAO,
      soDigitos(p.rack),
      AREA,
      ` ${String(p.linha).trim()}`,
      ` ${String(p.coluna).trim()}`,
      p.skus.length ? p.skus.join(";") : null,
      0,
    ]);
}

/** Gera o arquivo no modelo oficial e devolve o Blob pronto para download. */
export function gerarXlsxCaixas(espacos: EspacoCaixa[]): Blob {
  const wb = XLSX.utils.book_new();
  const linhas = XLSX.utils.aoa_to_sheet([[...CABECALHO], ...linhasModeloCaixas(espacos)]);
  XLSX.utils.book_append_sheet(wb, linhas, "LinhaSeparacao");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(LEGENDA), "Legenda");
  const buf = XLSX.write(wb, { bookType: "xlsx", type: "array" }) as ArrayBuffer;
  return new Blob([buf], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}

export function nomeArquivoCaixas() {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `LinhaSeparacao_${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}.xlsx`;
}
