import { Button } from "@/components/ui/button";
import { Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { estadoValidade, rotuloValidade, type BlocoCaixa, type PosicaoCaixa } from "@/lib/caixas";
import type { MapaStatusEspacos } from "@/lib/caixas-espacos";

export function RackCaixasVisual({
  bloco,
  selecionada,
  onSelecionar,
  statusEspacos,
  edicao,
  onLimparRack,
  enderecosSugeridos = new Set<string>(),
}: {
  bloco: BlocoCaixa;
  selecionada: string | null;
  onSelecionar: (endereco: string, slot?: number) => void;
  statusEspacos: MapaStatusEspacos;
  edicao: boolean;
  onLimparRack: () => void;
  enderecosSugeridos?: ReadonlySet<string>;
}) {
  const ocupadas = bloco.posicoes.filter((p) => p.espacos.some((e) => e.sku)).length;
  const larguraVao = 15;
  return (
    <section className="rack3-stage">
      <header className="rack3-info">
        <div>
          <div className="rack3-warehouse-plaque"><small>ESTRUTURA DE ARMAZENAGEM</small><strong>RACK {String(bloco.rack).padStart(2, "0")}</strong></div>
          <span>{ocupadas} de {bloco.posicoes.length} posições ocupadas</span>
        </div>
        <div className="flex items-center gap-3">
          <span className="rack3-capacity">{bloco.posicoes.length ? Math.round((ocupadas / bloco.posicoes.length) * 100) : 0}% ocupado</span>
          {edicao && <Button type="button" variant="ghost" size="icon" className="text-destructive" aria-label={`Limpar Rack ${bloco.rack}`} onClick={onLimparRack}><Trash2 className="size-5" /></Button>}
        </div>
      </header>
      <div className="rack3-legend">
        <span><i className="rack3-dot rack3-dot-used" />Posição ocupada</span>
        <span><i className="rack3-dot rack3-dot-free" />Vão livre</span>
        <span><i className="rack3-dot rack3-dot-alert" />Validade em atenção</span>
        <small>Selecione uma carga para consultar ou operar</small>
      </div>
      <div className="rack3-viewport">
        <div className="rack3-scene" style={{ width: `${3.8 + bloco.colunas.length * larguraVao}rem` }}>
          <div className="rack3-uprights" aria-hidden="true">
            {[0, bloco.colunas.length].map((i) => (
              <span key={i} style={{ left: `${3.35 + i * larguraVao}rem` }} />
            ))}
          </div>
          {bloco.linhas.map((linha) => (
            <div className="rack3-level" key={linha.linha}>
              <div className="rack3-level-name"><small>NÍVEL</small><strong>{String(linha.linha).padStart(2, "0")}</strong></div>
              <div className="rack3-bays">
                {bloco.colunas.map((coluna) => {
                  const pos = linha.posicoes.find((p) => p.coluna === coluna);
                  return pos ? (
                    <div className="rack3-bay-slot" key={pos.endereco}>
                      <CelulaCaixa pos={pos} selecionada={selecionada === pos.endereco} onSelecionar={onSelecionar} statusEspacos={statusEspacos} sugerida={enderecosSugeridos.has(pos.endereco)} />
                    </div>
                  ) : <div key={coluna} className="rack3-empty" aria-hidden="true" />;
                })}
              </div>
              <div className="rack3-beam" aria-hidden="true" />
              <div className="rack3-signs" aria-hidden="true">
                {bloco.colunas.map((coluna) => (
                  <div className="rack3-sign-slot" key={coluna}>
                    <span className="rack3-column-sign"><span>{coluna}</span></span>
                  </div>
                ))}
              </div>
            </div>
          ))}
          <div className="rack3-foot" aria-hidden="true"><i /><i /><i /><i /></div>
        </div>
      </div>
      <p className="rack3-hint">Arraste para os lados e para cima ou para baixo para percorrer a estrutura. Toque em uma posição para selecioná-la; toque novamente para abrir.</p>
    </section>
  );
}

function CelulaCaixa({
  pos,
  selecionada,
  onSelecionar,
  statusEspacos,
  sugerida,
}: {
  pos: PosicaoCaixa;
  selecionada: boolean;
  onSelecionar: (endereco: string, slot?: number) => void;
  statusEspacos: MapaStatusEspacos;
  sugerida: boolean;
}) {
  const ocupados = pos.espacos.filter((e) => e.sku);
  const pior = ocupados.reduce<string | null>((acc, e) => {
    const estado = estadoValidade(e.validade);
    const peso = { vencido: 3, critico: 2, atencao: 1, ok: 0 } as Record<string, number>;
    if (!estado) return acc;
    return !acc || (peso[estado] ?? 0) > (peso[acc] ?? 0) ? estado : acc;
  }, null);
  // O rótulo representa a última caixa cadastrada na posição:
  // maior slot ocupado, respeitando a sequência operacional dos seis espaços.
  const ultimaCaixa = [...ocupados].sort((a, b) => b.slot - a.slot)[0];
  const principal = ultimaCaixa;
  const fisicosOcupados = pos.espacos.filter((e) => (statusEspacos[e.sheetRow] ?? "livre") !== "livre").length;
  const validadeEtiqueta = principal ? rotuloValidade(principal.validade) : "";
  return (
    <button
      id={`cx-${pos.endereco}`}
      type="button"
      onClick={() => onSelecionar(pos.endereco)}
      aria-label={`Posição ${pos.endereco}, ${ocupados.length} de 6 espaços com SKU`}
      aria-pressed={selecionada}
      className={cn("rack3-position", ocupados.length ? "rack3-position-used" : "rack3-position-free", pior && pior !== "ok" && `rack3-position-${pior}`, selecionada && "rack3-position-selected", sugerida && "ring-2 ring-emerald-500 ring-offset-2 ring-offset-background shadow-[0_0_18px_rgba(16,185,129,0.35)]")}
    >
      <span className="rack3-address">{pos.endereco}</span>
      {principal ? (
        <span className="rack3-load" aria-label={`Caixa ${principal.sku}, validade ${validadeEtiqueta || "não informada"}`}>
          <span className="rack3-carton-lid" />
          <span className="rack3-carton-flap rack3-carton-flap-left" />
          <span className="rack3-carton-flap rack3-carton-flap-right" />
          <span className="rack3-carton-tape rack3-carton-tape-center" />
          <span className="rack3-carton-tape rack3-carton-tape-left" />
          <span className="rack3-carton-tape rack3-carton-tape-right" />
          <span className="rack3-carton-front">
            <span className="rack3-carton-mark" aria-hidden="true">↑↑</span>
            <span className="rack3-carton-label" aria-hidden="true">
              <span className="rack3-label-top"><b>{validadeEtiqueta || "S/ VAL."}</b><i /></span>
              <strong className="rack3-label-code">{principal.sku}</strong>
              <span className="rack3-label-meta"><span>{principal.descricao || "PRODUTO"}</span></span>
              <span className="rack3-label-sub">200ml</span>
              <i className="rack3-label-barcode" />
            </span>
          </span>
          <span className="rack3-carton-count">{ocupados.length}/6 CAIXAS NA POSIÇÃO</span>
        </span>
      ) : <span className="rack3-open-space"><small>VÃO DISPONÍVEL</small></span>}
      <span className="rack3-pallet" aria-hidden="true"><i /><i /><i /></span>
      <span className="rack3-physical-count">{fisicosOcupados}/6 espaços físicos</span>
    </button>
  );
}

