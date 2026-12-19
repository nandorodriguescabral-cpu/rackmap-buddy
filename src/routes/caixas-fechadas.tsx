import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CalendarClock,
  Camera,
  ScanLine,
  Loader2,
  RefreshCw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { EnderecamentoInteligente } from "@/components/EnderecamentoInteligente";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { liberarAudio } from "@/lib/sons";
import { useApp } from "@/lib/store";
import { supabase } from "@/integrations/supabase/client";
import { removerRackDoModeloOperacional } from "@/lib/caixas-import";
import { extrairSku } from "@/lib/sku";
import {
  agruparCaixas,
  aoMudarSyncCaixas,
  carregarCaixas,
  enviarPendentesCaixas,
  excluirRackCaixas,
  estaRetirada,
  estadoValidade,
  iniciarSyncCaixas,
  ouvirMudancasCaixas,
  ordemNatural,
  porValidade,
  rotuloValidade,
  salvarEspacoCaixa,
  STATUS_DISPONIVEL,
  STATUS_RETIRADA,
  type BlocoCaixa,
  type EspacoCaixa,
  type EstadoSync,
  type MudancaCaixa,
  type PosicaoCaixa,
} from "@/lib/caixas";
import { COLABORADORES } from "@/lib/colaboradores";
import { carregarPerfisEmbalagem, salvarPerfilEmbalagem, type PerfilEmbalagem } from "@/lib/perfil-embalagem";
import { AvatarColaborador, type AvatarConfig } from "@/components/AvatarColaborador";
import { listarMovimentacoes, type Movimentacao } from "@/lib/movimentacao";
import {
  carregarStatusEspacosCaixas,
  ouvirStatusEspacosCaixas,
  rotuloStatusEspacoCaixa,
  salvarStatusEspacoCaixa,
  type MapaStatusEspacos,
  type StatusFisicoCaixa,
} from "@/lib/caixas-espacos";


type WorkerOCR = {
  recognize: (imagem: HTMLCanvasElement) => Promise<{ data: { text: string } }>;
  terminate: () => Promise<void>;
};
type TesseractGlobal = { createWorker: (idioma: string) => Promise<WorkerOCR> };
let promessaTesseract: Promise<TesseractGlobal> | null = null;

function carregarTesseractOCR(): Promise<TesseractGlobal> {
  const obter = () => (window as Window & { Tesseract?: TesseractGlobal }).Tesseract;
  if (obter()) return Promise.resolve(obter()!);
  if (!promessaTesseract) {
    promessaTesseract = new Promise<TesseractGlobal>((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js";
      script.async = true;
      script.onload = () => {
        const api = obter();
        if (api) resolve(api);
        else reject(new Error("Não foi possível inicializar o leitor de texto."));
      };
      script.onerror = () => {
        promessaTesseract = null;
        reject(new Error("Falha ao carregar o reconhecimento de texto. Verifique sua conexão."));
      };
      document.head.appendChild(script);
    });
  }
  return promessaTesseract;
}

type Busca = { endereco?: string; edicao?: boolean; sku?: string };

export const Route = createFileRoute("/caixas-fechadas")({
  validateSearch: (search: Record<string, unknown>): Busca => ({
    ...(typeof search["endereco"] === "string" ? { endereco: search["endereco"] } : {}),
    ...(search["sku"] != null && String(search["sku"]).trim() ? { sku: String(search["sku"]).trim() } : {}),
    ...(search["edicao"] === true || search["edicao"] === "true" ? { edicao: true } : {}),
  }),
  head: () => ({
    meta: [
      { title: "Porta-Palete — VD ROCCO" },
      {
        name: "description",
        content:
          "Mapa visual das caixas fechadas: 6 racks, 25 posições por rack e 6 espaços por posição, com bipagem e controle de validade em tempo real.",
      },
      { property: "og:title", content: "Porta-Palete — VD ROCCO" },
      {
        property: "og:description",
        content: "Endereçamento e controle de validade das caixas fechadas.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: CaixasFechadas,
});

/** Módulo temporariamente interditado: estrutura preservada, acesso bloqueado. */
function CaixasFechadasInterditado() {
  return (
    <AppShell title="Caixas Fechadas">
      <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-border bg-card p-10 text-center">
        <AlertTriangle className="h-10 w-10 text-warning" />
        <h1 className="text-lg font-semibold">Módulo interditado</h1>
        <p className="max-w-sm text-sm text-muted-foreground">
          As Caixas Fechadas estão temporariamente indisponíveis. Todos os dados e
          a estrutura do módulo continuam preservados.
        </p>
      </div>
    </AppShell>
  );
}

const CORES: Record<string, string> = {
  vencido: "border-destructive bg-destructive/15",
  critico: "border-destructive/60 bg-destructive/5",
  atencao: "border-warning bg-warning/10",
  ok: "border-success/60 bg-success/5",
};

function corEspaco(e: EspacoCaixa) {
  const status = e.status.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  // Status operacional tem prioridade sobre a validade.
  if (status.startsWith("retir")) return "border-destructive/60 bg-destructive/10";
  if (!e.sku || status.startsWith("dispon")) return "border-success/60 bg-success/5";
  return CORES[estadoValidade(e.validade) ?? "ok"] ?? "border-success/60 bg-success/5";
}

function CaixasFechadas() {
  const { endereco: enderecoBuscado, sku: skuBuscado } = Route.useSearch();
  const pronto = useApp((s) => s.pronto);
  const carregar = useApp((s) => s.carregar);
  const produtos = useApp((s) => s.produtos);
  const materiais = useApp((s) => s.materiais);
  const [espacos, setEspacos] = useState<EspacoCaixa[]>([]);
  const [enderecosSugeridos, setEnderecosSugeridos] = useState<string[]>([]);
  const [avatarPorColaborador, setAvatarPorColaborador] = useState<Record<string, Partial<AvatarConfig>>>({});
  const [movimentacoes, setMovimentacoes] = useState<Movimentacao[]>([]);
  const [carregandoMovimentacoes, setCarregandoMovimentacoes] = useState(true);
  const [filtroRelatorio, setFiltroRelatorio] = useState<"todos" | "mais" | "menos">("todos");
  const [buscaRelatorio, setBuscaRelatorio] = useState("");
  const [carregando, setCarregando] = useState(true);
  const [sincronizando, setSincronizando] = useState(false);
  const [termo, setTermo] = useState("");
  const [rackAtual, setRackAtual] = useState<string | null>(null);
  const [rackParaExcluir, setRackParaExcluir] = useState<string | null>(null);
  const [excluindoRack, setExcluindoRack] = useState(false);
  const [selecionada, setSelecionada] = useState<string | null>(null);
  /** Dois toques: o 1º só seleciona, o 2º abre a bipagem/edição da posição. */
  const [aberta, setAberta] = useState<string | null>(null);
  const edicao = true;
  const [statusEspacos, setStatusEspacos] = useState<MapaStatusEspacos>({});
  const [slotAberto, setSlotAberto] = useState<number | null>(null);
  const cliqueSugestaoRef = useRef<{ endereco: string; instante: number } | null>(null);
  const [sync, setSync] = useState<EstadoSync>("sincronizado");
  const gravacoes = useRef<Promise<unknown>>(Promise.resolve());
  const espacosRef = useRef<EspacoCaixa[]>([]);
  espacosRef.current = espacos;

  useEffect(() => {
    if (!pronto) void carregar();
  }, [pronto, carregar]);

  useEffect(() => aoMudarSyncCaixas(setSync), []);

  useEffect(() => {
    void supabase.rpc("listar_avatares_colaboradores").then(({ data, error }) => {
      if (error) { console.warn("[avatares] Não foi possível carregar avatares", error); return; }
      setAvatarPorColaborador(Object.fromEntries((data ?? []).map(item => [item.nome, item.avatar_config as Partial<AvatarConfig>])));
    });
  }, []);

  const atualizarMovimentacoes = useCallback(async () => {
    setCarregandoMovimentacoes(true);
    try {
      // O histórico é o mesmo registro central usado em Análise de Saídas.
      const lista = await listarMovimentacoes(1000);
      setMovimentacoes(lista);
    } catch (erro) {
      console.warn("[relatório do Porta-Palete] Falha ao carregar movimentações", erro);
      toast.error("Não foi possível atualizar o histórico de saídas do relatório.");
    } finally {
      setCarregandoMovimentacoes(false);
    }
  }, []);

  useEffect(() => {
    void atualizarMovimentacoes();
  }, [atualizarMovimentacoes]);

  useEffect(() => {
    iniciarSyncCaixas();
    let vivo = true;

    const atualizarLista = (lista: EspacoCaixa[]) => {
      if (!vivo) return;
      setEspacos(lista);
      setCarregando(false);
    };

    void carregarCaixas().then(atualizarLista);

    // Atualização em tempo real: quando alguém marca uma caixa como Retirada
    // em outro celular, a sugestão FEFO muda sem precisar recarregar a página.
    const pararRealtime = ouvirMudancasCaixas((atualizado) => {
      setEspacos((lista) => lista.map((item) =>
        item.sheetRow === atualizado.sheetRow ? atualizado : item,
      ));
    });

    // Recuperação adicional ao voltar para a aba, inclusive se o Realtime
    // ficou desconectado enquanto o dispositivo estava em segundo plano.
    const atualizarAoVoltar = () => {
      if (document.visibilityState === "visible") {
        void carregarCaixas().then(atualizarLista);
      }
    };
    window.addEventListener("focus", atualizarAoVoltar);
    document.addEventListener("visibilitychange", atualizarAoVoltar);

    return () => {
      vivo = false;
      pararRealtime();
      window.removeEventListener("focus", atualizarAoVoltar);
      document.removeEventListener("visibilitychange", atualizarAoVoltar);
      void enviarPendentesCaixas().catch(() => {});
    };
  }, []);

  /**
   * Lista fixa de colaboradores do sistema.
   * A CONTA LOGADA NUNCA define o responsável: o nome é escolhido manualmente.
   */
  const nomesResponsaveis = COLABORADORES as readonly string[];


  const blocos = useMemo(() => agruparCaixas(espacos), [espacos]);
  const bloco = blocos.find((b) => b.rack === rackAtual) ?? blocos[0];

  const etiquetaRack = (rack: string) => {
    const valor = rack.trim().toUpperCase();
    return valor.startsWith("RACK") ? valor : `RACK ${valor}`;
  };
  const indice = blocos.findIndex((b) => b.rack === bloco?.rack);

  const trilhoRacksRef = useRef<HTMLDivElement>(null);

  const navegarParaRack = (rack: string) => {
    const trilho = trilhoRacksRef.current;
    const alvo = trilho?.querySelector<HTMLElement>(`[data-rack-continuo="${CSS.escape(rack)}"]`);
    if (!trilho || !alvo) return;
    const trilhoRect = trilho.getBoundingClientRect();
    const alvoRect = alvo.getBoundingClientRect();
    trilho.scrollTo({
      left: trilho.scrollLeft + alvoRect.left - trilhoRect.left,
      behavior: "smooth",
    });
    setRackAtual(rack);
  };

  // Mantém o indicador sincronizado com o rack mais próximo do centro da área visível.
  useEffect(() => {
    const trilho = trilhoRacksRef.current;
    if (!trilho) return;
    const atualizarRackEmFoco = () => {
      const centro = trilho.getBoundingClientRect().left + trilho.clientWidth / 2;
      const racks = Array.from(trilho.querySelectorAll<HTMLElement>("[data-rack-continuo]"));
      const maisProximo = racks
        .map((elemento) => ({ elemento, distancia: Math.abs(elemento.getBoundingClientRect().left + elemento.offsetWidth / 2 - centro) }))
        .sort((a, b) => a.distancia - b.distancia)[0]?.elemento;
      const rack = maisProximo?.dataset['rackContinuo'];
      if (rack) setRackAtual((atual) => atual === rack ? atual : rack);
    };
    trilho.addEventListener("scroll", atualizarRackEmFoco, { passive: true });
    window.addEventListener("resize", atualizarRackEmFoco);
    atualizarRackEmFoco();
    return () => {
      trilho.removeEventListener("scroll", atualizarRackEmFoco);
      window.removeEventListener("resize", atualizarRackEmFoco);
    };
  }, [blocos]);
  const statusDisponivel =
    espacos.find((e) => e.status.trim().toLowerCase().startsWith("dispon"))?.status ||
    STATUS_DISPONIVEL;
  const statusRetirado =
    espacos.find((e) => e.status.trim().toLowerCase().startsWith("retir"))?.status ||
    STATUS_RETIRADA;
  const descricoesPorSku = useMemo(() => {
    const mapa = new Map<string, string>();
    for (const p of produtos) if (p.codigo && p.descricao) mapa.set(p.codigo.trim(), p.descricao);
    for (const espaco of espacos) {
      const sku = espaco.sku.trim();
      if (sku && espaco.descricao && !mapa.has(sku)) mapa.set(sku, espaco.descricao);
    }
    return mapa;
  }, [espacos, produtos]);

  const unidadesPorCaixaPorSku = useMemo(() => {
    const mapa = new Map<string, number>();
    for (const material of materiais) {
      if (material.sku && material.unidades_por_caixa != null) mapa.set(material.sku.trim(), material.unidades_por_caixa);
    }
    return mapa;
  }, [materiais]);

  const relatorioProdutos = useMemo(() => {
    const porSku = new Map<string, { sku: string; descricao: string; caixas: number; saidas: number; unidadesSaida: number; unidadesPorCaixa: number | null }>();
    // Considera apenas caixas que continuam disponíveis fisicamente no Porta-Palete.
    for (const espaco of espacos) {
      const sku = espaco.sku.trim();
      if (!sku || estaRetirada(espaco.status)) continue;
      const atual = porSku.get(sku) ?? {
        sku,
        descricao: espaco.descricao || descricoesPorSku.get(sku) || "",
        caixas: 0,
        saidas: 0,
        unidadesSaida: 0,
        unidadesPorCaixa: materiais.find((material) => material.sku === sku)?.unidades_por_caixa ?? null,
      };
      atual.caixas += 1;
      if (!atual.descricao) atual.descricao = espaco.descricao || descricoesPorSku.get(sku) || "";
      porSku.set(sku, atual);
    }
    // Reduções da Base Geral: cada registro representa uma ocorrência de saída;
    // quantidade é o total de unidades reduzidas naquele registro.
    for (const mov of movimentacoes) {
      if (mov.tipo !== "reducao") continue;
      const atual = porSku.get(mov.sku);
      if (!atual) continue;
      atual.saidas += 1;
      atual.unidadesSaida += Math.max(0, mov.quantidade);
    }
    return [...porSku.values()].sort((a, b) =>
      b.caixas - a.caixas || a.sku.localeCompare(b.sku),
    );
  }, [espacos, movimentacoes, descricoesPorSku, materiais]);

  const relatorioFiltrado = useMemo(() => {
    const termo = buscaRelatorio.trim().toLocaleLowerCase("pt-BR");
    const lista = relatorioProdutos.filter((item) =>
      !termo || item.sku.toLocaleLowerCase("pt-BR").includes(termo) ||
      item.descricao.toLocaleLowerCase("pt-BR").includes(termo),
    );
    if (filtroRelatorio === "mais") {
      return lista.sort((a, b) => b.unidadesSaida - a.unidadesSaida || b.saidas - a.saidas || a.sku.localeCompare(b.sku));
    }
    if (filtroRelatorio === "menos") {
      return lista.sort((a, b) => a.unidadesSaida - b.unidadesSaida || a.saidas - b.saidas || a.sku.localeCompare(b.sku));
    }
    return lista;
  }, [relatorioProdutos, buscaRelatorio, filtroRelatorio]);


  /** Capacidade física de CADA espaço; carrega uma vez e depois só recebe deltas. */
  const totalEspacos = espacos.length;
  useEffect(() => {
    if (!totalEspacos) return undefined;
    let vivo = true;
    void carregarStatusEspacosCaixas(espacosRef.current).then((mapa) => {
      if (vivo) setStatusEspacos(mapa);
    });
    const parar = ouvirStatusEspacosCaixas((linha, status) =>
      setStatusEspacos((atual) => (atual[linha] === status ? atual : { ...atual, [linha]: status })),
    );
    return () => {
      vivo = false;
      parar();
    };
  }, [totalEspacos]);


  /** Altera a capacidade de um único espaço, sem tocar na caixa nem nos vizinhos. */
  const alterarStatusEspaco = useCallback((espaco: EspacoCaixa, status: StatusFisicoCaixa) => {
    setStatusEspacos((atual) => ({ ...atual, [espaco.sheetRow]: status }));
    void salvarStatusEspacoCaixa(espaco, status).catch((erro: unknown) =>
      toast.error(erro instanceof Error ? erro.message : "Falha ao salvar o status do espaço"),
    );
  }, []);

  // Abertura guiada vinda da Pesquisa: primeiro posiciona o rack no centro,
  // depois centraliza a página na estrutura e só então abre os detalhes.
  useEffect(() => {
    if (!enderecoBuscado || !blocos.length) return;
    const alvo = blocos.find((b) => b.posicoes.some((p) => p.endereco === enderecoBuscado));
    if (!alvo) return;

    let cancelado = false;
    let timer: number | undefined;
    setRackAtual(alvo.rack);
    setSelecionada(enderecoBuscado);
    setAberta(null);

    const posicaoAlvo = alvo.posicoes.find((p) => p.endereco === enderecoBuscado);
    const espacoAlvo = skuBuscado
      ? posicaoAlvo?.espacos.find((e) => e.sku.trim() === skuBuscado)
      : undefined;
    setSlotAberto(espacoAlvo?.slot ?? null);

    const prepararFoco = () => {
      if (cancelado) return;
      const trilho = trilhoRacksRef.current;
      const rackElemento = trilho?.querySelector<HTMLElement>(
        `[data-rack-continuo="${CSS.escape(alvo.rack)}"]`,
      );
      const posicaoElemento = document.getElementById(`cx-${enderecoBuscado}`);
      if (!trilho || !rackElemento || !posicaoElemento) {
        timer = window.setTimeout(() => {
          if (!cancelado) setAberta(enderecoBuscado);
        }, 250);
        return;
      }

      // Centraliza verticalmente o mapa na janela, sem depender do scrollIntoView
      // horizontal automático, que antes deixava o rack na borda do trilho.
      const trilhoRect = trilho.getBoundingClientRect();
      const destinoVertical = window.scrollY + trilhoRect.top - (window.innerHeight - trilhoRect.height) / 2;
      window.scrollTo({ top: Math.max(0, destinoVertical), behavior: "smooth" });

      // Centraliza o rack inteiro dentro da área horizontal rolável.
      const rackRect = rackElemento.getBoundingClientRect();
      const trilhoAtual = trilho.getBoundingClientRect();
      const centroRack = rackRect.left + rackRect.width / 2;
      const centroTrilho = trilhoAtual.left + trilho.clientWidth / 2;
      trilho.scrollTo({
        left: trilho.scrollLeft + centroRack - centroTrilho,
        behavior: "smooth",
      });

      // Dá tempo para a rolagem principal terminar sem acelerar a sequência.
      timer = window.setTimeout(() => {
        if (cancelado) return;
        posicaoElemento.scrollIntoView({ block: "center", inline: "center", behavior: "smooth" });
        // A janela só entra depois que o rack e a posição assentarem na tela.
        timer = window.setTimeout(() => {
          if (!cancelado) setAberta(enderecoBuscado);
        }, 520);
      }, 820);
    };

    const frame = requestAnimationFrame(() => requestAnimationFrame(prepararFoco));
    return () => {
      cancelado = true;
      cancelAnimationFrame(frame);
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [enderecoBuscado, skuBuscado, blocos]);

  /**
   * Grava SOMENTE os campos da operação atual e atualiza apenas o registro
   * afetado — nada de recarregar planilha, mapa ou índices inteiros.
   */
  const aplicar = useCallback(
    (espaco: EspacoCaixa, mudanca: MudancaCaixa, acao: string) => {
      setEspacos((lista) =>
        lista.map((item) => (item.sheetRow === espaco.sheetRow ? { ...item, ...mudanca } : item)),
      );
      gravacoes.current = gravacoes.current
        .then(() =>
          salvarEspacoCaixa(espaco, mudanca, {
            acao,
            de: espaco.sku || null,
            unidadesPorCaixa: materiais.find((material) => material.sku === (mudanca.sku || espaco.sku))?.unidades_por_caixa ?? null,
          }).then(
            (confirmado) => {
              setEspacos((lista) =>
                lista.map((item) => (item.sheetRow === confirmado.sheetRow ? confirmado : item)),
              );
            },
          ),
        )
        .catch((e: unknown) => {
          setEspacos((lista) =>
            lista.map((item) => (item.sheetRow === espaco.sheetRow ? espaco : item)),
          );
          toast.error(e instanceof Error ? e.message : "Falha ao salvar no banco");
        });
    },
    [materiais],
  );

  /** Gravação aguardável usada pelo Endereçamento Inteligente: rejeita em caso de falha para nunca exibir sucesso falso. */
  const aplicarEConfirmar = useCallback(
    (espaco: EspacoCaixa, mudanca: MudancaCaixa, acao: string): Promise<void> => {
      setEspacos((lista) =>
        lista.map((item) => (item.sheetRow === espaco.sheetRow ? { ...item, ...mudanca } : item)),
      );
      const operacao = gravacoes.current.then(async () => {
        const confirmado = await salvarEspacoCaixa(espaco, mudanca, {
          acao,
          de: espaco.sku || null,
          unidadesPorCaixa: materiais.find((material) => material.sku === (mudanca.sku || espaco.sku))?.unidades_por_caixa ?? null,
        });
        setEspacos((lista) =>
          lista.map((item) => (item.sheetRow === confirmado.sheetRow ? confirmado : item)),
        );
      });
      gravacoes.current = operacao.catch((erro: unknown) => {
        setEspacos((lista) =>
          lista.map((item) => (item.sheetRow === espaco.sheetRow ? espaco : item)),
        );
        toast.error(erro instanceof Error ? erro.message : "Falha ao salvar no banco");
      });
      return operacao;
    },
    [materiais],
  );

  const sincronizar = async () => {
    setSincronizando(true);
    try {
      const [lista] = await Promise.all([carregarCaixas(), atualizarMovimentacoes()]);
      setEspacos(lista);
      toast.success(`Atualizado — ${lista.length} espaços e histórico de saídas.`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao atualizar os dados");
    } finally {
      setSincronizando(false);
    }
  };

  const confirmarExclusaoRack = async () => {
    const rackExato = rackParaExcluir;
    if (!rackExato) return;

    setExcluindoRack(true);
    try {
      await gravacoes.current;
      const resultado = await excluirRackCaixas(rackExato);
      try {
        const linhasModelo = await removerRackDoModeloOperacional(rackExato);
        if (!linhasModelo) {
          toast.warning("SKUs limpos no banco, mas não encontrei linhas na planilha-modelo. Uma importação antiga pode trazer os códigos de volta.");
        }
      } catch (erroModelo) {
        toast.warning(
          erroModelo instanceof Error
            ? erroModelo.message
            : "SKUs limpos no banco, mas a planilha-modelo não foi atualizada.",
        );
      }
      setEspacos((lista) =>
        lista.map((item) =>
          item.rack === rackExato
            ? { ...item, sku: "", descricao: "", validade: null, status: STATUS_DISPONIVEL, responsavel: "" }
            : item,
        ),
      );
      setSelecionada(null);
      setAberta(null);
      setSlotAberto(null);
      toast.success(
        `${etiquetaRack(rackExato)} mantido. ${resultado.skus} SKUs e ${resultado.validades} validades limpos em ${resultado.posicoes} posições.`,
      );
    } catch (erro) {
      toast.error(erro instanceof Error ? erro.message : "Não foi possível limpar os produtos deste rack.");
    } finally {
      setExcluindoRack(false);
      setRackParaExcluir(null);
    }
  };

  const busca = termo.trim().toLowerCase();
  const resultados = useMemo(() => {
    if (!busca) return [];
    return espacos
      .filter(
        (e) =>
          e.endereco.toLowerCase().includes(busca) ||
          e.sku.includes(busca.replace(/\D/g, "")) ||
          e.descricao.toLowerCase().includes(busca),
      )
      .slice(0, 40);
  }, [espacos, busca]);

  // Sugestão FEFO: SKU exato, caixa disponível e validade cadastrada mais próxima.
  const sugestaoRetirada = useMemo(() => {
    const skuPesquisado = busca.replace(/\D/g, "");
    if (!skuPesquisado) return null;
    return espacos
      .filter(
        (e) =>
          e.sku.replace(/\D/g, "") === skuPesquisado &&
          Boolean(e.validade) &&
          !estaRetirada(e.status),
      )
      .sort((a, b) => (a.validade ?? "").localeCompare(b.validade ?? ""))[0] ?? null;
  }, [espacos, busca]);

  const irPara = (endereco: string) => {
    const alvo = blocos.find((b) => b.posicoes.some((p) => p.endereco === endereco));
    setTermo("");
    if (alvo) setRackAtual(alvo.rack);
    setSelecionada(endereco);
    setAberta(endereco);
    requestAnimationFrame(() =>
      document.getElementById(`cx-${endereco}`)?.scrollIntoView({ block: "center" }),
    );
  };

  /** 1º toque seleciona; 2º toque na MESMA posição abre. Tocar num espaço abre direto nele. */
  const tocar = (endereco: string, slot?: number) => {
    if (slot !== undefined) {
      setSelecionada(endereco);
      setAberta(endereco);
      setSlotAberto(slot);
      return;
    }
    if (selecionada === endereco) setAberta(endereco);
    else {
      setSelecionada(endereco);
      setAberta(null);
    }
    setSlotAberto(null);
  };

  const posSel = bloco?.posicoes.find((p) => p.endereco === aberta) ?? null;

  return (
    <AppShell title="Porta-Palete">
      <EnderecamentoInteligente
        mostrarMapa={false}
        onSugestoesChange={setEnderecosSugeridos}
        espacos={espacos}
        carregando={carregando}
        descricoesPorSku={descricoesPorSku}
        unidadesPorCaixaPorSku={unidadesPorCaixaPorSku}
        onAlocar={async (espaco, sku, validade, descricao, detalhe) => {
          await aplicarEConfirmar(
            espaco,
            {
              sku,
              descricao,
              validade,
              status: statusDisponivel,
              responsavel: "",
              reembalada: detalhe?.reembalada ?? false,
              quantidadeUnidadesCaixa: detalhe?.reembalada ? detalhe.quantidadeUnidadesCaixa : null,
            },
            detalhe?.reembalada ? "Endereçamento de caixa reembalada" : "Endereçamento inteligente",
          );
        }}
      />

      <section className="mb-3 rounded-xl border border-border/60 bg-card/70 p-2.5 sm:p-3" onPointerDown={liberarAudio}>
        <div className="flex flex-col gap-2">
          <div className="relative min-w-0">
            <Search className="absolute top-1/2 left-3.5 size-[18px] -translate-y-1/2 text-muted-foreground" />
            <Input
              value={termo}
              onChange={(e) => setTermo(e.target.value)}
              placeholder="Buscar SKU, descrição ou endereço..."
              aria-label="Buscar SKU, descrição ou endereço"
              className="h-10 rounded-lg border-border/60 bg-background pl-10 text-sm shadow-none focus-visible:ring-primary/20"
            />
          </div>

          <div className="flex items-center justify-end gap-2">
            <span className={cn(
              "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-semibold",
              sync === "sincronizado" ? "bg-success/8 text-success" : sync === "sincronizando" ? "bg-warning/10 text-warning-foreground" : "bg-destructive/8 text-destructive",
            )}>
              <span className={cn("size-1.5 rounded-full", sync === "sincronizado" ? "bg-success" : sync === "sincronizando" ? "animate-pulse bg-warning" : "bg-destructive")} />
              {sync === "sincronizado" ? "Sincronizado" : sync === "sincronizando" ? "Sincronizando" : "Pendente"}
            </span>
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label="Atualizar dados"
              title="Atualizar dados"
              onClick={() => void sincronizar()}
              disabled={sincronizando}
              className="size-9 shrink-0 rounded-lg border-border/70 bg-background"
            >
              {sincronizando ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
            </Button>
          </div>
        </div>



        {blocos.length > 0 && (
          <div className="mt-2 border-t border-border/50 pt-2">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[9px] font-bold uppercase tracking-[0.12em] text-muted-foreground">Rack em foco</p>
                <p className="font-mono text-sm font-extrabold text-foreground">RACK {String(bloco?.rack ?? blocos[0]?.rack).padStart(2, "0")}</p>
              </div>
              <span className="shrink-0 text-[10px] font-semibold tabular-nums text-muted-foreground">{indice + 1} de {blocos.length} racks</span>
            </div>
            <div className="rack3-rack-nav mt-2" aria-label="Ir diretamente para um rack">
              {blocos.map((rackBloco, rackIndex) => (
                <Button
                  key={rackBloco.rack}
                  type="button"
                  size="sm"
                  variant={rackBloco.rack === bloco?.rack ? "default" : "outline"}
                  aria-current={rackBloco.rack === bloco?.rack ? "true" : undefined}
                  onClick={() => navegarParaRack(rackBloco.rack)}
                  className="rack3-rack-nav-sign h-9 shrink-0 px-3 text-[11px] font-bold"
                >
                  Rack {rackIndex + 1}
                </Button>
              ))}
            </div>
          </div>
        )}
      </section>

      {sugestaoRetirada && (
        <div className="mt-3 flex flex-wrap items-center gap-3 rounded-xl border border-primary/40 bg-primary/5 p-3">
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-bold uppercase tracking-wide text-primary">Sugestão de retirada · FEFO</p>
            <p className="mt-0.5 font-semibold">Posição {sugestaoRetirada.endereco} · espaço {sugestaoRetirada.slot}</p>
            <p className="text-xs text-muted-foreground">
              Validade mais próxima: {rotuloValidade(sugestaoRetirada.validade)}
            </p>
          </div>
          <Button size="sm" onClick={() => irPara(sugestaoRetirada.endereco)}>Abrir posição</Button>
        </div>
      )}

      {resultados.length > 0 && (
        <ul className="mt-3 divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
          {resultados.map((e) => (
            <li key={e.sheetRow}>
              <button
                type="button"
                onClick={() => irPara(e.endereco)}
                className={cn(
                  "flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-accent",
                  sugestaoRetirada?.sheetRow === e.sheetRow && "bg-primary/5",
                )}
              >
                <span className="font-mono text-sm font-semibold">{e.sku || "—"}</span>
                <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
                  {e.descricao || "espaço vazio"}
                </span>
                {e.validade && (
                  <span className="shrink-0 text-[11px] text-muted-foreground">
                    {rotuloValidade(e.validade)}
                  </span>
                )}
                <span className="shrink-0 text-[11px] font-medium text-primary">
                  {e.endereco} • {e.slot}
                </span>
                {sugestaoRetirada?.sheetRow === e.sheetRow && (
                  <span className="shrink-0 rounded-md bg-primary px-2 py-1 text-[9px] font-bold text-primary-foreground">
                    RETIRAR
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}

      {carregando ? (
        <div className="mt-10 flex justify-center">
          <Loader2 className="size-5 animate-spin text-muted-foreground" />
        </div>
      ) : !espacos.length ? (
        <div className="mt-10 rounded-xl border border-dashed border-border bg-card p-8 text-center">
          <AlertTriangle className="mx-auto size-8 text-muted-foreground" />
          <p className="mt-3 text-sm font-medium">Nenhum espaço carregado ainda</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Importe a planilha do Porta-Palete na aba Importações.
          </p>
          <Button className="mt-4" onClick={() => void sincronizar()} disabled={sincronizando}>
            {sincronizando ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
            Atualizar
          </Button>
        </div>
      ) : (
        <>


          {blocos.length > 0 && (
            <div id="mapa-porta-palete" ref={trilhoRacksRef} className="rack3-rack-track" aria-label="Fileira contínua de racks; deslize para os lados">
              <div className="rack3-line-rail" aria-hidden="true">
                {blocos[0]?.linhas.map((linha) => (
                  <div className="rack3-line-marker" key={linha.linha}>
                    <small>NÍVEL</small>
                    <strong>{String(linha.linha).padStart(2, "0")}</strong>
                  </div>
                ))}
              </div>
              {blocos.map((rackBloco, rackIndex) => (
                <div key={rackBloco.rack} data-rack-continuo={rackBloco.rack} data-rack-index={rackIndex} className="rack3-rack-unit">
                  <RackCaixas
                    bloco={rackBloco}
                    selecionada={selecionada}
                    enderecosSugeridos={new Set(enderecosSugeridos)}
                    onSelecionar={(endereco, slot) => {
                      if (enderecosSugeridos.includes(endereco)) {
                        const agora = Date.now();
                        const anterior = cliqueSugestaoRef.current;
                        const confirmar = anterior?.endereco === endereco && agora - anterior.instante <= 900;
                        setSelecionada(endereco);
                        setAberta(null);
                        setSlotAberto(null);
                        cliqueSugestaoRef.current = confirmar ? null : { endereco, instante: agora };
                        window.dispatchEvent(new CustomEvent("rackmap:selecionar-sugestao", { detail: { endereco, confirmar } }));
                        if (confirmar) toast.info(`Confirmando endereçamento em ${endereco}...`);
                      } else {
                        cliqueSugestaoRef.current = null;
                        tocar(endereco, slot);
                      }
                    }}
                    statusEspacos={statusEspacos}
                    edicao={edicao}
                    onLimparRack={() => {
                      setRackAtual(rackBloco.rack);
                      setRackParaExcluir(rackBloco.rack);
                    }}
                  />
                </div>
              ))}
            </div>
          )}
        </>
      )}

      <section className="mt-5 overflow-hidden rounded-xl border border-border bg-card">
        <div className="border-b border-border px-3 py-3 sm:px-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.12em] text-muted-foreground">Consolidado do estoque</p>
              <h2 className="mt-0.5 text-base font-bold">Caixas por produto</h2>
              <p className="mt-1 text-[11px] text-muted-foreground">Somente caixas disponíveis no Porta-Palete · saídas cruzadas com o histórico da Base Geral.</p>
            </div>
            <div className="text-right">
              <p className="font-mono text-xl font-bold tabular-nums">{relatorioProdutos.reduce((s, item) => s + item.caixas, 0)}</p>
              <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Caixas disponíveis</p>
            </div>
          </div>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <Input
              value={buscaRelatorio}
              onChange={(evento) => setBuscaRelatorio(evento.target.value)}
              placeholder="Pesquisar SKU ou descrição..."
              aria-label="Pesquisar no relatório de caixas por produto"
              className="h-9 min-w-0 flex-1 text-xs"
            />
            <div className="flex flex-wrap gap-1.5">
              <Button type="button" size="sm" variant={filtroRelatorio === "todos" ? "default" : "outline"} className="h-9 flex-1 text-[11px] sm:flex-none" onClick={() => setFiltroRelatorio("todos")}>Todos</Button>
              <Button type="button" size="sm" variant={filtroRelatorio === "mais" ? "default" : "outline"} className="h-9 flex-1 text-[11px] sm:flex-none" onClick={() => setFiltroRelatorio("mais")}>Mais saem</Button>
              <Button type="button" size="sm" variant={filtroRelatorio === "menos" ? "default" : "outline"} className="h-9 flex-1 text-[11px] sm:flex-none" onClick={() => setFiltroRelatorio("menos")}>Menos saem</Button>
            </div>
          </div>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[10px] text-muted-foreground">
            <span>Saídas: ocorrências de redução registradas</span>
            <span>Unidades: soma das quantidades reduzidas</span>
          </div>
        </div>
        {carregandoMovimentacoes && (
          <div className="flex items-center justify-center gap-2 px-3 py-5 text-xs text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> Atualizando histórico de saídas...
          </div>
        )}
        {!carregandoMovimentacoes && !relatorioProdutos.length ? (
          <p className="px-4 py-8 text-center text-xs text-muted-foreground">Nenhuma caixa disponível cadastrada no Porta-Palete.</p>
        ) : relatorioProdutos.length > 0 && !relatorioFiltrado.length ? (
          <p className="px-4 py-6 text-center text-xs text-muted-foreground">Nenhum produto encontrado para esse filtro.</p>
        ) : (
          <div className="max-h-[520px] overflow-auto">
            <table className="w-full min-w-[560px] text-left text-xs">
              <thead className="sticky top-0 z-10 bg-muted/90 text-[10px] uppercase tracking-wide text-muted-foreground backdrop-blur">
                <tr>
                  <th className="px-3 py-2.5 font-semibold">Produto</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Caixas</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Unid./caixa</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Unidades em estoque</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Saídas</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Unid. saída</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {relatorioFiltrado.map((item) => (
                  <tr key={item.sku} className="hover:bg-accent/40">
                    <td className="max-w-[360px] px-3 py-2.5">
                      <p className="font-mono font-bold">{item.sku}</p>
                      <p className="truncate text-[10px] text-muted-foreground">{item.descricao || "Descrição não cadastrada"}</p>
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono text-sm font-bold tabular-nums">{item.caixas}</td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums">{item.unidadesPorCaixa?.toLocaleString("pt-BR") ?? "—"}</td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums">{item.unidadesPorCaixa ? (item.caixas * item.unidadesPorCaixa).toLocaleString("pt-BR") : "—"}</td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums">{item.saidas}</td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums">{item.unidadesSaida}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <Dialog
        open={Boolean(posSel)}
        onOpenChange={(aberta) => {
          if (!aberta) {
            setAberta(null);
            setSlotAberto(null);
          }
        }}
      >
        {posSel && (
          <DialogContent
            className="rack-position-dialog fixed left-1/2 top-1/2 z-50 max-h-[86dvh] w-[calc(100vw_-_32px)] max-w-none -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-none border-0 p-0 shadow-2xl"
            onOpenAutoFocus={(evento) => evento.preventDefault()}
          >
            <div className="grid max-h-[86dvh] min-h-0 grid-cols-1 overflow-y-auto lg:h-[min(78dvh,48rem)] lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:divide-x lg:divide-border/70 lg:overflow-hidden">
              <VisualizacaoZoomPosicao pos={posSel} statusEspacos={statusEspacos} />
              <div className="min-w-0 space-y-4 bg-card p-4 sm:p-6 md:max-h-[min(90dvh,54rem)] md:overflow-y-auto">
                <div className="vd-position-header">
                  <DialogHeader className="pr-8 text-left">
                    <DialogDescription className="vd-position-eyebrow">
                      Rack {posSel.rack} · Linha {posSel.linha} · Coluna {posSel.coluna}
                    </DialogDescription>
                    <DialogTitle className="vd-position-title">Posição {posSel.endereco}</DialogTitle>
                  </DialogHeader>
                  <div className="vd-position-location">
                    <span>Rack {posSel.rack}</span>
                    <span>Linha {posSel.linha}</span>
                    <span>Coluna {posSel.coluna}</span>
                  </div>
                </div>
                <div className="vd-position-summary">
                  <div className="vd-position-metric">
                    <strong>{posSel.espacos.filter((e) => e.sku).length}/6</strong>
                    <span>SKUs cadastrados</span>
                  </div>
                  <div className="vd-position-metric">
                    <strong>{Math.round((posSel.espacos.filter((e) => e.sku).length / 6) * 100)}%</strong>
                    <span>Capacidade utilizada</span>
                  </div>
                  <div className="vd-position-status">
                    <span className={posSel.espacos.some((e) => e.sku) ? "is-occupied" : "is-free"}>
                      {posSel.espacos.some((e) => e.sku) ? "Ocupada" : "Livre"}
                    </span>
                  </div>
                </div>
                <PainelPosicaoCaixa
                  key={posSel.endereco}
                  pos={posSel}
                  todosEspacos={espacos}
                  edicao={edicao}
                  nomes={nomesResponsaveis}
                  avatarPorColaborador={avatarPorColaborador}
                  descricoesPorSku={descricoesPorSku}
                  statusDisponivel={statusDisponivel}
                  statusRetirado={statusRetirado}
                  statusEspacos={statusEspacos}
                  slotAberto={slotAberto}
                  onStatusEspaco={alterarStatusEspaco}
                  onAplicar={aplicar}
                />
              </div>
            </div>
          </DialogContent>
        )}
      </Dialog>

      <Dialog
        open={rackParaExcluir !== null}
        onOpenChange={(aberto) => {
          if (!aberto && !excluindoRack) setRackParaExcluir(null);
        }}
      >
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Trash2 className="size-5 text-destructive" />
              Limpar produtos do {rackParaExcluir ? etiquetaRack(rackParaExcluir) : "rack"}?
            </DialogTitle>
            <DialogDescription>
              Serão apagados os SKUs, descrições e validades deste rack. O rack, as linhas,
              as colunas, as posições e os estados físicos permanecerão no mapa.
              Os demais racks não serão alterados.
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2">
            <Button variant="outline" disabled={excluindoRack} onClick={() => setRackParaExcluir(null)}>
              Cancelar
            </Button>
            <Button
              variant="destructive"
              disabled={excluindoRack}
              onClick={() => void confirmarExclusaoRack()}
            >
              {excluindoRack ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
              {excluindoRack ? "Limpando..." : "Confirmar exclusão"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

    </AppShell>
  );
}

function PainelValidade({
  espacos,
  onIr,
}: {
  espacos: EspacoCaixa[];
  onIr: (endereco: string) => void;
}) {
  const [rack, setRack] = useState("");
  const racks = useMemo(
    () => [...new Set(espacos.map((e) => e.rack))].sort(ordemNatural),
    [espacos],
  );
  const lista = useMemo(
    () => porValidade(espacos).filter((e) => !rack || e.rack === rack).slice(0, 80),
    [espacos, rack],
  );
  return (
    <section className="mt-3 rounded-xl border border-border bg-card">
      <header className="flex flex-wrap items-center gap-1 border-b border-border px-3 py-2">
        <h2 className="mr-2 text-sm font-semibold">Controle de validade</h2>
        <button
          onClick={() => setRack("")}
          className={cn(
            "rounded-full border border-border px-2 py-0.5 text-[11px] font-semibold",
            !rack && "border-primary text-primary",
          )}
        >
          todos
        </button>
        {racks.map((r) => (
          <button
            key={r}
            onClick={() => setRack(r)}
            className={cn(
              "rounded-full border border-border px-2 py-0.5 text-[11px] font-semibold",
              rack === r && "border-primary text-primary",
            )}
          >
            {r}
          </button>
        ))}
      </header>
      <ul className="max-h-80 divide-y divide-border overflow-y-auto">
        {lista.map((e) => {
          const estado = estadoValidade(e.validade);
          return (
            <li key={e.sheetRow}>
              <button
                type="button"
                onClick={() => onIr(e.endereco)}
                className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-accent"
              >
                <span
                  className={cn(
                    "shrink-0 rounded-md px-1.5 py-0.5 font-mono text-[11px] font-bold",
                    estado === "vencido"
                      ? "bg-destructive/15 text-destructive"
                      : estado === "critico"
                        ? "bg-destructive/10 text-destructive"
                        : estado === "atencao"
                          ? "bg-warning/15 text-warning-foreground"
                          : "bg-muted text-muted-foreground",
                  )}
                >
                  {rotuloValidade(e.validade)}
                </span>
                <span className="font-mono text-sm font-semibold">{e.sku}</span>
                <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
                  {e.descricao}
                </span>
                <span className="shrink-0 text-[11px] font-medium text-primary">
                  {e.endereco} • {e.slot}
                </span>
              </button>
            </li>
          );
        })}
        {!lista.length && (
          <li className="px-3 py-4 text-center text-xs text-muted-foreground">
            Nenhum produto com validade informada.
          </li>
        )}
      </ul>
    </section>
  );
}

function RackCaixas({
  bloco,
  selecionada,
  enderecosSugeridos,
  onSelecionar,
  statusEspacos,
  edicao,
  onLimparRack,
}: {
  bloco: BlocoCaixa;
  selecionada: string | null;
  enderecosSugeridos: ReadonlySet<string>;
  onSelecionar: (endereco: string, slot?: number) => void;
  statusEspacos: MapaStatusEspacos;
  edicao: boolean;
  onLimparRack: () => void;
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
                      <CelulaCaixa pos={pos} selecionada={selecionada === pos.endereco} sugerida={enderecosSugeridos.has(pos.endereco)} onSelecionar={onSelecionar} statusEspacos={statusEspacos} />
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
  sugerida,
  onSelecionar,
  statusEspacos,
}: {
  pos: PosicaoCaixa;
  selecionada: boolean;
  sugerida: boolean;
  onSelecionar: (endereco: string, slot?: number) => void;
  statusEspacos: MapaStatusEspacos;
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
      className={cn("rack3-position", ocupados.length ? "rack3-position-used" : "rack3-position-free", pior && pior !== "ok" && `rack3-position-${pior}`, selecionada && "rack3-position-selected", sugerida && "ring-4 ring-emerald-400 ring-offset-2 ring-offset-background animate-pulse")}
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
            <span className="rack3-carton-label rack3-carton-label-vdams" aria-hidden="true">
              <span className="rack3-label-date">{validadeEtiqueta || "S/ VAL."}</span>
              <strong className="rack3-label-sku">{principal.sku}</strong>
              <span className="rack3-label-description" title={principal.descricao || "PRODUTO"}>{principal.descricao || "PRODUTO"}</span>
              <i className="rack3-label-barcode" />
              <i className="rack3-label-sidebarcode" />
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

/** Ampliação visual da posição selecionada, reutilizando o mesmo desenho da caixa do mapa. */
function VisualizacaoZoomPosicao({
  pos,
  statusEspacos,
}: {
  pos: PosicaoCaixa;
  statusEspacos: MapaStatusEspacos;
}) {
  const ocupados = [...pos.espacos]
    .filter((e) => String(e.sku ?? "").trim().length > 0)
    .sort((a, b) => a.slot - b.slot);
  const [caixasSaindo, setCaixasSaindo] = useState<EspacoCaixa[]>([]);
  const espacosAnteriores = useRef<EspacoCaixa[]>(pos.espacos);
  useLayoutEffect(() => {
    const atuais = new Map(pos.espacos.map((espaco) => [espaco.sheetRow, espaco]));
    const removidas = espacosAnteriores.current.filter((anterior) => {
      const atual = atuais.get(anterior.sheetRow);
      return Boolean(anterior.sku?.trim()) && (!atual || !atual.sku?.trim());
    });
    espacosAnteriores.current = pos.espacos;
    if (!removidas.length) return;
    setCaixasSaindo((anteriores) => [
      ...anteriores.filter((caixa) => !removidas.some((removida) => removida.sheetRow === caixa.sheetRow)),
      ...removidas,
    ]);
    const ids = new Set(removidas.map((caixa) => caixa.sheetRow));
    const timer = window.setTimeout(() => {
      setCaixasSaindo((anteriores) => anteriores.filter((caixa) => !ids.has(caixa.sheetRow)));
    }, 520);
    return () => window.clearTimeout(timer);
  }, [pos.espacos]);
  const caixasRenderizadas = [
    ...ocupados.map((caixa) => ({ caixa, saindo: false })),
    ...caixasSaindo
      .filter((caixa) => !ocupados.some((atual) => atual.sheetRow === caixa.sheetRow))
      .map((caixa) => ({ caixa, saindo: true })),
  ];
  const fisicosOcupados = pos.espacos.filter((e) => (statusEspacos[e.sheetRow] ?? "livre") !== "livre").length;

  return (
    <div className="rack-position-zoom relative flex min-h-[300px] flex-col items-center justify-center overflow-hidden p-6 sm:min-h-[380px] md:min-h-[540px]">
      <div className="rack-position-zoom-grid" aria-hidden="true" />
      <div className="relative z-[1] flex w-full items-center justify-between gap-3">
        <span className="text-[10px] font-extrabold tracking-[0.18em] text-slate-500 uppercase">Visualização da posição</span>
        <span className="rounded-md border border-slate-300/80 bg-white/80 px-2.5 py-1 font-mono text-xs font-bold text-slate-700 shadow-sm">{pos.endereco}</span>
      </div>
      <div className="rack-slot-depth-legend relative z-[1] mt-3 flex w-full flex-wrap items-center gap-2 text-[10px] font-bold">
        <span className="rack-slot-depth-tag rack-slot-back">TRÁS · 1–3</span>
        <span className="rack-slot-depth-tag rack-slot-front">FRENTE · 4–6</span>
      </div>
      <div className="rack-position-zoom-object relative z-[1] mt-5 flex w-full flex-1 flex-col items-center justify-end">
      </div>
      <div className="rack-position-zoom-object relative z-[1] mt-5 flex w-full flex-1 flex-col items-center justify-end">
        {ocupados.length ? (
          <div className="rack-position-box-stack" role="img" aria-label={ocupados.map((e) => `Caixa ${e.sku}, validade ${rotuloValidade(e.validade) || "não informada"}`).join("; ")}>
            {caixasRenderizadas.map(({ caixa, saindo }, indiceVisual) => {
              const validade = rotuloValidade(caixa.validade);
              const retirada = estaRetirada(caixa.status);
              return (
                <div
                  className={cn("rack-position-stack-item", caixa.slot <= 3 ? "rack-slot-back" : "rack-slot-front", retirada && "is-withdrawn", saindo && "is-exiting")}
                  key={caixa.sheetRow}
                  style={{
                    gridColumn: Math.floor(indiceVisual / 3) + 1,
                    gridRow: 3 - (indiceVisual % 3),
                  }}
                >
                  <span className={cn("rack3-load rack-position-stack-carton", retirada && "rack-position-stack-carton-withdrawn")}>
                    <span className="rack3-carton-lid" />
                    <span className="rack3-carton-flap rack3-carton-flap-left" />
                    <span className="rack3-carton-flap rack3-carton-flap-right" />
                    <span className="rack3-carton-tape rack3-carton-tape-center" />
                    <span className="rack3-carton-tape rack3-carton-tape-left" />
                    <span className="rack3-carton-tape rack3-carton-tape-right" />
                    <span className="rack3-carton-front">
                      <span className="rack3-carton-mark" aria-hidden="true">↑↑</span>
                      <span className="rack3-carton-label rack3-carton-label-vdams" aria-hidden="true">
                        <span className="rack3-label-date">{validade || "S/ VAL."}</span>
                        <strong className="rack3-label-sku">{caixa.sku}</strong>
                        <span className="rack3-label-description" title={caixa.descricao || "PRODUTO"}>{caixa.descricao || "PRODUTO"}</span>
                        <i className="rack3-label-barcode" />
                        <i className="rack3-label-sidebarcode" />
                      </span>
                    </span>
                  </span>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="rack-position-zoom-empty">
            <span className="text-xs font-extrabold tracking-[0.2em]">VÃO DISPONÍVEL</span>
          </div>
        )}
        <span className="rack3-pallet rack-position-zoom-pallet" aria-hidden="true"><i /><i /><i /></span>
      </div>
      <div className="relative z-[1] mt-4 flex w-full flex-wrap items-center justify-between gap-2 border-t border-slate-300/70 pt-4 text-[11px] font-semibold text-slate-600">
        <span>{ocupados.length} de 6 caixas cadastradas</span>
        <span>{fisicosOcupados} de 6 espaços físicos ocupados</span>
      </div>
    </div>
  );
}

/** Painel de operação: cada espaço com validade, status próprio e retirada/reposição. */
function PainelPosicaoCaixa({
  pos,
  todosEspacos,
  edicao,
  nomes,
  avatarPorColaborador,
  descricoesPorSku,
  statusDisponivel,
  statusRetirado,
  statusEspacos,
  slotAberto,
  onStatusEspaco,
  onAplicar,
}: {
  pos: PosicaoCaixa;
  todosEspacos: EspacoCaixa[];
  edicao: boolean;
  /** lista fixa de colaboradores do sistema */
  nomes: readonly string[];
  avatarPorColaborador: Readonly<Record<string, Partial<AvatarConfig>>>;
  descricoesPorSku: ReadonlyMap<string, string>;
  statusDisponivel: string;
  statusRetirado: string;
  statusEspacos: MapaStatusEspacos;
  slotAberto: number | null;
  onStatusEspaco: (espaco: EspacoCaixa, status: StatusFisicoCaixa) => void;
  onAplicar: (espaco: EspacoCaixa, mudanca: MudancaCaixa, acao: string) => void;
}) {
  const materiais = useApp((s) => s.materiais);
  const ocupados = pos.espacos.filter((e) => e.sku).length;
  const primeiroSlotVazio = pos.espacos.find((e) => e.slot <= 6 && !e.sku)?.slot ?? null;
  /** A identificação é solicitada somente quando alguém inicia uma retirada. */
  const [caixaParaRetirar, setCaixaParaRetirar] = useState<EspacoCaixa | null>(null);
  const [responsavelSelecionado, setResponsavelSelecionado] = useState("");

  return (
    <div className="space-y-3">
      {caixaParaRetirar ? (
      <section key="selecao-colaborador" className="rack-withdrawal-screen" aria-label="Selecionar colaborador para retirada">
        <header className="rack-withdrawal-header">
          <button type="button" className="rack-withdrawal-back" onClick={() => { setCaixaParaRetirar(null); setResponsavelSelecionado(""); }}>
            <span aria-hidden="true">←</span> Voltar à posição
          </button>
          <span className="rack-withdrawal-step">REGISTRO DE RETIRADA</span>
          <h3>Quem está retirando?</h3>
          <p>Selecione o colaborador responsável. A retirada será registrada imediatamente.</p>
        </header>
        <div className="rack-withdrawal-product">
          <span className="rack-withdrawal-product-label">CAIXA SELECIONADA</span>
          <strong>{caixaParaRetirar.sku}</strong>
          <span>{caixaParaRetirar.descricao || "Produto sem descrição cadastrada"} · Espaço {caixaParaRetirar.slot}</span>
        </div>
        <div className="rack-withdrawal-people">
          {nomes.map((nome) => (
            <button key={nome} type="button" onClick={() => {
              onAplicar(caixaParaRetirar, { status: statusRetirado, responsavel: nome }, "Retirada em Caixas Fechadas");
              setCaixaParaRetirar(null);
              setResponsavelSelecionado("");
              toast.success(`Retirada registrada por ${nome}.`);
            }} className="rack-withdrawal-person">
              <AvatarColaborador config={avatarPorColaborador[nome] ?? null} tamanho={46} className="rounded-none" />
              <span>{nome}</span>
              <span className="rack-withdrawal-person-action">Selecionar <span aria-hidden="true">→</span></span>
            </button>
          ))}
          {!nomes.length && <p className="rack-withdrawal-empty">Nenhum colaborador cadastrado.</p>}
        </div>
        <p className="rack-withdrawal-footnote">Ao selecionar, o sistema salva o responsável e retorna automaticamente aos detalhes da posição.</p>
      </section>
    ) : (
      <>
<p className="text-xs text-muted-foreground">
        {ocupados}/6 SKUs cadastrados nesta posição
      </p>

      <ul className="mt-2 max-h-[45vh] space-y-1.5 overflow-y-auto">
        {pos.espacos.map((e) => {
          const estado = estadoValidade(e.validade);
          const fisico = statusEspacos[e.sheetRow] ?? "livre";
          const retirado = estaRetirada(e.status);
          return (
            <li
              key={e.sheetRow}
              id={`cx-slot-${pos.endereco}-${e.slot}`}
              className={cn(
                "rack-slot-row rounded-lg border px-2 py-1.5",
                e.slot <= 3 ? "rack-slot-back" : "rack-slot-front",
                corEspaco(e),
                slotAberto === e.slot && "ring-2 ring-primary",
              )}
            >
              <div className="flex items-center gap-2">
                <span className={cn("rack-slot-number grid size-6 shrink-0 place-items-center rounded-md text-[10px] font-bold", e.slot <= 3 ? "rack-slot-back" : "rack-slot-front")}>
                  {e.slot}
                </span>
                <div className="min-w-0 flex-1">
                  {e.sku ? (
                    <>
                      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                        <p className="flex items-center gap-1.5 font-mono text-sm font-semibold">
                          {e.sku}
                          {retirado && (
                            <span className="bg-muted px-1 text-[9px] font-semibold uppercase">
                              retirado
                            </span>
                          )}
                        </p>
                        <span className="text-[10px] font-semibold tabular-nums text-muted-foreground">
                          {(e.quantidadeUnidadesCaixa ?? materiais.find((material) => material.sku === e.sku)?.unidades_por_caixa) != null
                            ? `${(e.quantidadeUnidadesCaixa ?? materiais.find((material) => material.sku === e.sku)?.unidades_por_caixa)?.toLocaleString("pt-BR")} un./caixa`
                            : "Un./caixa —"}
                        </span>
                        {e.reembalada && <span className="rounded-sm bg-amber-500/10 px-1.5 py-0.5 text-[9px] font-bold uppercase text-amber-700">Reembalada</span>}
                      </div>
                      <p className="truncate text-[11px] text-muted-foreground">
                        {e.descricao || "Produto"}
                      </p>
                      {e.responsavel && (
                        <p className="text-[10px] text-muted-foreground">Por {e.responsavel}</p>
                      )}
                    </>
                  ) : (
                    <span className="text-[11px] text-muted-foreground">sem caixa</span>
                  )}
                </div>
                {e.sku && edicao && (
                  <Button
                    size="sm"
                    variant={retirado ? "secondary" : "default"}
                    className="h-8 shrink-0 px-3 text-[11px]"
                    onClick={() => {
                      // reposição não registra responsável — o nome só existe na retirada
                      if (retirado) {
                        onAplicar(
                          e,
                          { status: statusDisponivel, responsavel: "" },
                          "Reposição em Caixas Fechadas",
                        );
                        return;
                      }
                      setResponsavelSelecionado("");
                      setCaixaParaRetirar(e);
                    }}
                  >
                    {retirado ? "Repor" : "Retirar"}
                  </Button>
                )}
                {e.sku && edicao && (
                  <Button
                    size="icon"
                    variant="ghost"
                    className="size-8 shrink-0 text-destructive hover:bg-destructive/10 hover:text-destructive"
                    aria-label={`Excluir caixa do espaço ${e.slot}`}
                    title="Excluir caixa deste espaço"
                    onClick={() => {
                      onAplicar(
                        e,
                        { sku: "", descricao: "", validade: null, status: statusDisponivel, responsavel: "" },
                        "Exclusão rápida no Porta-Palete",
                      );
                      toast.success(`Espaço ${e.slot} esvaziado.`, {
                        action: { label: "Desfazer", onClick: () => onAplicar({ ...e, sku: "" }, { sku: e.sku, descricao: e.descricao, validade: e.validade, status: e.status, responsavel: e.responsavel }, "Desfazer exclusão no Porta-Palete") },
                      });
                    }}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                )}
              </div>

              {edicao && (e.sku || (e.slot <= 6 && ocupados < 6)) && (
                <EditorSku
                  espaco={e}
                  descricaoConhecida={(sku) => descricoesPorSku.get(sku) ?? ""}
                  onAplicar={onAplicar}
                  autoFocus={e.slot === primeiroSlotVazio}
                  proximoSlot={pos.espacos.find((item) => item.slot > e.slot && item.slot <= 6 && !item.sku)?.slot ?? null}
                  espacosPosicao={pos.espacos}
                />
              )}

              <div className="mt-1.5 flex flex-wrap items-center gap-2">
                {edicao ? (
                  e.sku ? <EditorValidade espaco={e} onAplicar={onAplicar} /> : null
                ) : (
                  <span className="font-mono text-[11px] font-semibold text-muted-foreground">
                    Validade {rotuloValidade(e.validade) || "—"}
                  </span>
                )}
              </div>
              {edicao && e.sku && (
                <ClassificacaoManualSku sku={e.sku} espaco={e} todosEspacos={todosEspacos} onAplicar={onAplicar} />
              )}
            </li>
          );
        })}
      </ul>

      <p className="mt-2 text-[11px] text-muted-foreground">
        Cada operação altera somente o espaço escolhido. O endereço permanece vinculado à linha
        da planilha importada.
      </p>


      </>
    )}
    </div>
  );
}


/** Permite classificar a embalagem no fluxo manual do Porta-Palete.
 * A classificação é a mesma memória por SKU usada pelo Endereçamento Inteligente. */
function ClassificacaoManualSku({
  sku,
  espaco,
  todosEspacos,
  onAplicar,
}: {
  sku: string;
  espaco: EspacoCaixa;
  todosEspacos: EspacoCaixa[];
  onAplicar: (espaco: EspacoCaixa, mudanca: MudancaCaixa, acao: string) => void;
}) {
  const [perfil, setPerfil] = useState<PerfilEmbalagem | null>(null);
  const [altura, setAltura] = useState<PerfilEmbalagem["altura"] | null>(null);
  const [peso, setPeso] = useState<PerfilEmbalagem["peso"] | null>(null);
  const [editando, setEditando] = useState(false);
  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    let ativo = true;
    setCarregando(true);
    setPerfil(null);
    setAltura(null);
    setPeso(null);
    setEditando(false);
    void carregarPerfisEmbalagem()
      .then((perfis) => {
        if (!ativo) return;
        const encontrado = perfis.find((item) => item.sku === sku);
        setPerfil(encontrado ?? null);
      })
      .catch((erro) => {
        if (ativo) toast.error(erro instanceof Error ? erro.message : "Não foi possível consultar a classificação.");
      })
      .finally(() => { if (ativo) setCarregando(false); });
    return () => { ativo = false; };
  }, [sku]);

  const salvar = async () => {
    if (!altura || !peso || salvando) return;
    setSalvando(true);
    try {
      const salvo = await salvarPerfilEmbalagem({ sku, altura, peso });

      // Se a classificação tornar a linha atual incompatível, reposiciona a caixa
      // antes de encerrar a operação. Primeiro tenta a outra face da mesma posição;
      // depois procura a próxima posição livre da mesma coluna.
      const unidades = (valor: PerfilEmbalagem["altura"]) => valor === "alta" ? 1.5 : 0.75;
      const perfis = await carregarPerfisEmbalagem();
      const porSku = new Map(perfis.map((item) => [item.sku.trim(), item]));
      porSku.set(sku.trim(), salvo);
      const linhas = [
        espaco.slot <= 3 ? [1, 2, 3] : [4, 5, 6],
        espaco.slot <= 3 ? [4, 5, 6] : [1, 2, 3],
      ];
      const ocupacaoDaLinha = (itens: EspacoCaixa[], slots: number[]) => {
        let total = 0;
        for (const caixa of itens.filter((item) => slots.includes(item.slot) && item.sku.trim() && !estaRetirada(item.status))) {
          const perfilCaixa = porSku.get(caixa.sku.trim());
          if (!perfilCaixa) return null;
          total += unidades(perfilCaixa.altura);
        }
        return total;
      };
      const atualizados = todosEspacos.map((item) => item.sheetRow === espaco.sheetRow ? { ...item, sku } : item);
      const atuaisDaPosicao = atualizados.filter((item) => item.endereco === espaco.endereco);
      const linhaAtual = espaco.slot <= 3 ? [1, 2, 3] : [4, 5, 6];
      const ocupacaoAtual = ocupacaoDaLinha(atuaisDaPosicao, linhaAtual);
      let destino: EspacoCaixa | null = null;

      if (ocupacaoAtual !== null && ocupacaoAtual > 3) {
        // A outra face da mesma posição tem prioridade.
        for (const slots of linhas.slice(1)) {
          const ocupacao = ocupacaoDaLinha(atuaisDaPosicao, slots);
          const vaga = slots.map((n) => atuaisDaPosicao.find((item) => item.slot === n)).find((item) => item && !item.sku.trim());
          if (ocupacao !== null && vaga && ocupacao + unidades(salvo.altura) <= 3) {
            destino = vaga;
            break;
          }
        }

        // Se nenhuma face comportar, procura a próxima posição da mesma coluna.
        if (!destino) {
          const posicoes = [...new Map(todosEspacos
            .filter((item) => item.rack === espaco.rack && item.coluna === espaco.coluna && item.endereco !== espaco.endereco)
            .map((item) => [item.endereco, item])).values()]
            .sort((a, b) => ordemNatural(a.linha, b.linha));
          for (const posicao of posicoes) {
            const itens = todosEspacos.filter((item) => item.endereco === posicao.endereco);
            for (const slots of linhas) {
              const ocupacao = ocupacaoDaLinha(itens, slots);
              const vaga = slots.map((n) => itens.find((item) => item.slot === n)).find((item) => item && !item.sku.trim());
              if (ocupacao !== null && vaga && ocupacao + unidades(salvo.altura) <= 3) {
                destino = vaga;
                break;
              }
            }
            if (destino) break;
          }
        }

        if (destino) {
          onAplicar(espaco, { sku: "", descricao: "", validade: null, status: STATUS_DISPONIVEL, responsavel: "" }, "Reposicionamento após classificação da embalagem");
          onAplicar(destino, { sku, descricao: espaco.descricao, validade: espaco.validade, status: STATUS_DISPONIVEL, responsavel: "" }, "Reposicionamento após classificação da embalagem");
          toast.success(`SKU ${sku} classificado e movido para ${destino.endereco} · espaço ${destino.slot}.`);
        } else {
          toast.warning(`SKU ${sku} classificado, mas não encontrei vaga compatível na mesma coluna. A caixa permaneceu no endereço atual; ajuste o endereço manualmente.`);
        }
      } else {
        toast.success(`Classificação do SKU ${sku} salva.`);
      }

      setPerfil(salvo);
      setEditando(false);
    } catch (erro) {
      toast.error(erro instanceof Error ? erro.message : "Não foi possível salvar a classificação.");
    } finally {
      setSalvando(false);
    }
  };

  if (carregando) return <p className="mt-2 text-[10px] text-muted-foreground">Consultando classificação da embalagem…</p>;
  if (perfil && !editando) {
    return (
      <div className="mt-2 flex flex-wrap items-center gap-2 text-[10px]">
        <span className="font-semibold text-emerald-700">Classificado</span>
        <span className="text-muted-foreground">Altura {perfil.altura} · Peso {perfil.peso}</span>
        <button type="button" className="font-semibold text-primary underline-offset-2 hover:underline" onClick={() => {
          setAltura(perfil.altura);
          setPeso(perfil.peso);
          setEditando(true);
        }}>Alterar</button>
      </div>
    );
  }

  return (
    <section className="mt-2 space-y-2 border border-amber-500/30 bg-amber-500/5 p-2.5" aria-label={`Classificação da embalagem do SKU ${sku}`}>
      <div>
        <p className="text-[10px] font-bold uppercase tracking-wide text-amber-800">Classificação pendente</p>
        <p className="mt-0.5 text-[10px] text-muted-foreground">Defina altura e peso para que o Endereçamento Inteligente considere este produto nas próximas entradas.</p>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div>
          <p className="mb-1 text-[9px] font-bold uppercase text-muted-foreground">Altura</p>
          <div className="grid grid-cols-2 gap-1">
            {(["alta", "baixa"] as const).map((opcao) => (
              <button key={opcao} type="button" onClick={() => setAltura(opcao)} className={cn("border px-2 py-2 text-[10px] font-bold capitalize", altura === opcao ? "border-primary bg-primary/10 text-primary" : "border-border bg-background hover:bg-accent")}>{opcao}</button>
            ))}
          </div>
        </div>
        <div>
          <p className="mb-1 text-[9px] font-bold uppercase text-muted-foreground">Peso</p>
          <div className="grid grid-cols-2 gap-1">
            {(["pesada", "leve"] as const).map((opcao) => (
              <button key={opcao} type="button" onClick={() => setPeso(opcao)} className={cn("border px-2 py-2 text-[10px] font-bold capitalize", peso === opcao ? "border-primary bg-primary/10 text-primary" : "border-border bg-background hover:bg-accent")}>{opcao}</button>
            ))}
          </div>
        </div>
      </div>
      <div className="flex items-center justify-end gap-2">
        {perfil && <Button type="button" size="sm" variant="ghost" className="h-8 text-[10px]" onClick={() => setEditando(false)}>Cancelar</Button>}
        <Button type="button" size="sm" className="h-8 text-[10px]" disabled={!altura || !peso || salvando} onClick={() => void salvar()}>
          {salvando ? <Loader2 className="mr-1 size-3 animate-spin" /> : null}
          Salvar classificação
        </Button>
      </div>
    </section>
  );
}

function EditorSku({
  espaco,
  descricaoConhecida,
  onAplicar,
  autoFocus = false,
  proximoSlot,
  espacosPosicao,
}: {
  espaco: EspacoCaixa;
  descricaoConhecida: (sku: string) => string;
  onAplicar: (espaco: EspacoCaixa, mudanca: MudancaCaixa, acao: string) => void;
  autoFocus?: boolean;
  proximoSlot: number | null;
  espacosPosicao: EspacoCaixa[];
}) {
  const [sku, setSku] = useState(espaco.sku);
  const [validade, setValidade] = useState(rotuloValidade(espaco.validade));
  const [etapaValidade, setEtapaValidade] = useState(false);
  const [validandoSku, setValidandoSku] = useState(false);
  const [anoSeletor, setAnoSeletor] = useState(new Date().getFullYear());
  const [cameraAberta, setCameraAberta] = useState(false);
  const [processandoOCR, setProcessandoOCR] = useState(false);
  const [erroCamera, setErroCamera] = useState("");
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamCamera = useRef<MediaStream | null>(null);
  const workerOCR = useRef<WorkerOCR | null>(null);
  const validadeRef = useRef<HTMLInputElement>(null);
  const skuRef = useRef<HTMLInputElement>(null);
  const timerBipagem = useRef<ReturnType<typeof setTimeout> | null>(null);
  const confirmacaoAutomatica = useRef(false);
  useEffect(() => {
    setSku(espaco.sku);
    setValidade(rotuloValidade(espaco.validade));
    setEtapaValidade(false);
  }, [espaco.sku, espaco.validade]);
  useEffect(() => {
    if (!cameraAberta) return;
    let ativo = true;
    setErroCamera("");
    if (!navigator.mediaDevices?.getUserMedia) {
      setErroCamera("Este navegador não disponibiliza acesso à câmera. Use HTTPS ou digite a validade.");
      return;
    }
    void navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false })
      .then((stream) => {
        if (!ativo) { stream.getTracks().forEach((track) => track.stop()); return; }
        streamCamera.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play().catch(() => setErroCamera("Toque na imagem para iniciar a câmera."));
        }
      })
      .catch(() => setErroCamera("Não foi possível acessar a câmera. Verifique a permissão do navegador."));
    return () => {
      ativo = false;
      streamCamera.current?.getTracks().forEach((track) => track.stop());
      streamCamera.current = null;
    };
  }, [cameraAberta]);

  useEffect(() => () => {
    if (timerBipagem.current) clearTimeout(timerBipagem.current);
    if (workerOCR.current) void workerOCR.current.terminate();
  }, []);

  const valor = sku.trim();
  const abrirValidade = () => {
    if (!sku.trim() || etapaValidade) return;
    if (timerBipagem.current) clearTimeout(timerBipagem.current);
    setEtapaValidade(true);
    requestAnimationFrame(() => validadeRef.current?.focus());
  };
  const digitarSku = (texto: string) => {
    const limpo = texto.replace(/\D/g, "").slice(0, 30);
    setSku(limpo);
    if (timerBipagem.current) clearTimeout(timerBipagem.current);
    if (!espaco.sku && limpo.length >= 5) {
      timerBipagem.current = setTimeout(() => {
        setEtapaValidade(true);
        requestAnimationFrame(() => validadeRef.current?.focus());
      }, 280);
    }
  };
  const formatarValidade = (texto: string) => {
    const digitos = texto.replace(/\D/g, "").slice(0, 4);
    return digitos.length > 2 ? `${digitos.slice(0, 2)}/${digitos.slice(2)}` : digitos;
  };
  const validarSkuNaBase = async (entrada: string) => {
    // Leitor pode enviar o código de barras completo; no sistema, a chave é o SKU extraído.
    const sku = extrairSku(entrada);
    if (!sku) throw new Error("Código inválido. Não foi possível identificar o SKU.");
    const { data: fonte, error: erroFonte } = await supabase
      .from("fontes")
      .select("ativa")
      .eq("id", "base_geral")
      .maybeSingle();
    if (erroFonte) throw new Error(`Falha ao consultar a Base Geral: ${erroFonte.message}`);
    if (!fonte?.ativa)
      throw new Error("A Base Geral não está ativa. Importe a Base Geral antes de cadastrar SKUs.");
    const { data: produto, error } = await supabase
      .from("produtos")
      .select("sku")
      .eq("sku", sku)
      .limit(1)
      .maybeSingle();
    if (error) throw new Error(`Falha ao consultar o SKU na Base Geral: ${error.message}`);
    if (!produto)
      throw new Error(`SKU ${sku} não existe na Base Geral. Cadastro bloqueado.`);
    return sku;
  };

  const fecharCamera = () => setCameraAberta(false);

  const reconhecerValidade = async () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || !video.videoWidth) {
      setErroCamera("A câmera ainda está iniciando. Aguarde um instante e tente novamente.");
      return;
    }
    setProcessandoOCR(true);
    setErroCamera("");
    try {
      const largura = Math.min(video.videoWidth, 1800);
      const escala = largura / video.videoWidth;
      canvas.width = largura;
      canvas.height = Math.round(video.videoHeight * escala);
      const contexto = canvas.getContext("2d");
      if (!contexto) throw new Error("Não foi possível processar a foto.");
      contexto.drawImage(video, 0, 0, canvas.width, canvas.height);

      if (!workerOCR.current) {
        const api = await carregarTesseractOCR();
        workerOCR.current = await api.createWorker("por");
      }
      const resultado = await workerOCR.current.recognize(canvas);
      const texto = resultado.data.text
        .replace(/[Oo]/g, "0")
        .replace(/[Il|]/g, "1");
      // Primeiro interpreta datas completas (DD/MM/AAAA), descartando o dia.
      // Depois aceita o formato de validade já reduzido (MM/AAAA).
      const datasComDia = [...texto.matchAll(/(?:^|\D)(?:0?[1-9]|[12]\d|3[01])\s*[./-]\s*(0?[1-9]|1[0-2])\s*[./-]\s*(20\d{2}|\d{2})(?!\d)/g)]
        .map((item) => ({ mes: item[1], ano: item[2] }));
      const datasMesAno = [...texto.matchAll(/(?:^|\D)(0?[1-9]|1[0-2])\s*[./-]\s*(20\d{2}|\d{2})(?!\d)/g)]
        .map((item) => ({ mes: item[1], ano: item[2] }));
      const datas = [...datasComDia, ...datasMesAno].map(({ mes, ano: anoBruto }) => {
        if (!mes || !anoBruto) return "";
        const mesFormatado = mes.padStart(2, "0");
        const ano = anoBruto.slice(-2);
        return `${mesFormatado}/${ano}`;
      }).filter((data) => {
        const ano = 2000 + Number(data.slice(3));
        return ano >= new Date().getFullYear() - 1 && ano <= new Date().getFullYear() + 15;
      });
      const detectada = datas[0];
      if (!detectada) throw new Error("Não encontrei uma validade no formato MM/AA. Tente aproximar a câmera e melhorar a iluminação.");
      setValidade(detectada);
      setAnoSeletor(2000 + Number(detectada.slice(3)));
      fecharCamera();
      toast.success(`Validade reconhecida: ${detectada}. Confirmando automaticamente...`);
    } catch (erro) {
      setErroCamera(erro instanceof Error ? erro.message : "Não foi possível reconhecer a validade.");
    } finally {
      setProcessandoOCR(false);
    }
  };

  const salvarNovo = async () => {
    const match = validade.match(/^(0[1-9]|1[0-2])\/(\d{2})$/);
    if (!valor) { toast.error("Bipe ou informe o SKU."); return; }
    if (!match) { toast.error("Validade inválida. Use MM/AA."); return; }
    if (confirmacaoAutomatica.current || validandoSku) return;
    confirmacaoAutomatica.current = true;
    setValidandoSku(true);
    try {
      const skuConfirmado = await validarSkuNaBase(valor);
      const iso = `20${match[2]}-${match[1]}-01`;
      let espacoDestino = espaco;

      // Altura alta ocupa 1,5 unidade; baixa ocupa 0,75.
      // Assim cabem: 2 altas ou 1 alta + 2 baixas ou 4 baixas,
      // respeitando os três espaços físicos de cada lado.
      try {
        const perfis = await carregarPerfisEmbalagem();
        const porSku = new Map(perfis.map((item) => [item.sku.trim(), item]));
        const perfilNovo = porSku.get(skuConfirmado.trim());
        if (perfilNovo) {
          const unidades = (altura: PerfilEmbalagem["altura"]) => altura === "alta" ? 1.5 : 0.75;
          const linhas = [
            espaco.slot <= 3 ? [1, 2, 3] : [4, 5, 6],
            espaco.slot <= 3 ? [4, 5, 6] : [1, 2, 3],
          ];
          let encontrouDestino = false;
          let classificacoesCompletas = true;

          for (const slots of linhas) {
            const caixasLinha = espacosPosicao.filter((item) =>
              slots.includes(item.slot) && item.sku.trim() && !estaRetirada(item.status),
            );
            const vagasLinha = slots
              .map((numero) => espacosPosicao.find((item) => item.slot === numero))
              .filter((item): item is EspacoCaixa => Boolean(item && (!item.sku.trim() || item.sheetRow === espaco.sheetRow)));
            if (!vagasLinha.length) continue;

            let ocupacao = 0;
            for (const caixa of caixasLinha) {
              const perfilCaixa = porSku.get(caixa.sku.trim());
              if (!perfilCaixa) {
                classificacoesCompletas = false;
                break;
              }
              ocupacao += unidades(perfilCaixa.altura);
            }
            if (!classificacoesCompletas) break;

            if (ocupacao + unidades(perfilNovo.altura) <= 3) {
              espacoDestino = vagasLinha[0]!;
              encontrouDestino = true;
              break;
            }
          }

          if (classificacoesCompletas && !encontrouDestino) {
            throw new Error("Não há capacidade disponível nem na parte de trás nem na frente desta posição. Escolha outra posição.");
          }
        }
      } catch (erro) {
        if (erro instanceof Error && erro.message.startsWith("Não há capacidade disponível")) throw erro;
        console.warn("[Porta-Palete] Validação de capacidade indisponível; mantendo inclusão manual.", erro);
      }

      onAplicar(
        espacoDestino,
        { sku: skuConfirmado, descricao: descricaoConhecida(skuConfirmado), validade: iso },
        "Inclusão de SKU com validade no Porta-Palete",
      );
      setSku("");
      setValidade("");
      setEtapaValidade(false);
      // Libera o mesmo campo para uma nova bipagem após remoção/reutilização.
      confirmacaoAutomatica.current = false;

      // Depois de cada inclusão, recalcula a próxima vaga por capacidade:
      // trás (1–3) primeiro, depois frente (4–6). Uma caixa alta não
      // bloqueia a linha de trás se ainda houver espaço para uma caixa baixa.
      let proximoSlotCompatível: number | null = null;
      let calculoConfiavel = false;
      try {
        const perfis = await carregarPerfisEmbalagem();
        const porSku = new Map(perfis.map((item) => [item.sku.trim(), item]));
        const perfilNovo = porSku.get(skuConfirmado.trim());
        if (perfilNovo) {
          const atualizados = espacosPosicao.map((item) =>
            item.sheetRow === espacoDestino.sheetRow
              ? { ...item, sku: skuConfirmado, status: STATUS_DISPONIVEL }
              : item,
          );
          const unidades = (altura: PerfilEmbalagem["altura"]) => altura === "alta" ? 1.5 : 0.75;
          calculoConfiavel = true;
          for (const slots of [[1, 2, 3], [4, 5, 6]]) {
            const caixasLinha = atualizados.filter((item) =>
              slots.includes(item.slot) && item.sku.trim() && !estaRetirada(item.status),
            );
            const vagasLinha = slots
              .map((numero) => atualizados.find((item) => item.slot === numero))
              .filter((item): item is EspacoCaixa => Boolean(item && !item.sku.trim()));
            if (!vagasLinha.length) continue;
            let ocupacao = 0;
            for (const caixa of caixasLinha) {
              const perfilCaixa = porSku.get(caixa.sku.trim());
              if (!perfilCaixa) {
                calculoConfiavel = false;
                break;
              }
              ocupacao += unidades(perfilCaixa.altura);
            }
            if (!calculoConfiavel) break;
            if (ocupacao + unidades(perfilNovo.altura) <= 3) {
              proximoSlotCompatível = vagasLinha[0]!.slot;
              break;
            }
          }
        }
      } catch (erro) {
        console.warn("[Porta-Palete] Não foi possível recalcular a próxima vaga por altura.", erro);
      }

      requestAnimationFrame(() => {
        // Nunca volta ao avanço sequencial quando a classificação diz que a
        // linha não comporta a caixa. O fallback sequencial só é usado se
        // ainda não existe perfil para o SKU recém-cadastrado.
        const destino = calculoConfiavel ? proximoSlotCompatível : null;
        const enderecoSeguro = CSS.escape(espacoDestino.endereco);
        const proximo = destino
          ? document.querySelector<HTMLInputElement>(`[data-bipagem-endereco="${enderecoSeguro}"][data-bipagem-slot="${destino}"]`)
          : null;
        proximo?.focus({ preventScroll: false });
        proximo?.select();
        if (!proximo) {
          if (!calculoConfiavel) {
            toast.warning("Não foi possível confirmar a classificação de todas as caixas. Classifique os SKUs antes de continuar a bipagem automática.");
          } else {
            toast.success("Não há outra vaga compatível nesta posição.");
          }
        }
      });
    } catch (erro) {
      confirmacaoAutomatica.current = false;
      toast.error(erro instanceof Error ? erro.message : "Falha ao validar o SKU na Base Geral.");
    } finally {
      setValidandoSku(false);
    }
  };

  useEffect(() => {
    if (!etapaValidade || !/^(0[1-9]|1[0-2])\/\d{2}$/.test(validade)) return;
    if (confirmacaoAutomatica.current || validandoSku) return;
    void salvarNovo();
  }, [validade, etapaValidade]);

  const salvarEdicao = async () => {
    if (!valor) {
      onAplicar(espaco, { sku: "", descricao: "" }, "Remoção de SKU no Porta-Palete");
      return;
    }
    if (valor === espaco.sku) return;
    setValidandoSku(true);
    try {
      const skuConfirmado = await validarSkuNaBase(valor);
      onAplicar(espaco, { sku: skuConfirmado, descricao: descricaoConhecida(skuConfirmado) }, "Alteração de SKU no Porta-Palete");
    } catch (erro) {
      toast.error(erro instanceof Error ? erro.message : "Falha ao validar o SKU na Base Geral.");
    } finally {
      setValidandoSku(false);
    }
  };

  return (
    <div className="mt-2 grid grid-cols-[minmax(0,1fr)_minmax(110px,0.8fr)_auto] items-center gap-2">
      <Input
        ref={skuRef}
        value={sku}
        inputMode="numeric"
        data-bipagem-slot={espaco.slot}
        data-bipagem-endereco={espaco.endereco}
        autoFocus={autoFocus && !espaco.sku}
        onChange={(evento) => digitarSku(evento.target.value)}
        onKeyDown={(evento) => {
          if (evento.key !== "Enter") return;
          evento.preventDefault();
          if (espaco.sku) {
            if (valor !== espaco.sku) void salvarEdicao();
            return;
          }
          if (!valor) return;
          abrirValidade();
        }}
        className="h-9 font-mono text-xs"
        placeholder="Bipe o SKU"
        disabled={validandoSku || (!espaco.sku && etapaValidade)}
      />
      {!espaco.sku ? (
        <span className="truncate text-[11px] text-muted-foreground">
          {etapaValidade ? "Validade pendente" : "Aguardando SKU"}
        </span>
      ) : (
        <span className="truncate text-[11px] text-muted-foreground">Validade {rotuloValidade(espaco.validade) || "—"}</span>
      )}
      {!espaco.sku ? (
        <span className="text-[10px] text-muted-foreground">Obrigatória</span>
      ) : (
        <span className="text-[10px] text-muted-foreground">Edição automática</span>
      )}
      {!espaco.sku && etapaValidade && (
        <div className="fixed inset-0 z-[90] flex items-end justify-center bg-black/50 p-4 sm:items-center">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby={`validade-titulo-${espaco.slot}`}
            className="relative w-full max-w-sm rounded-2xl border border-border bg-card p-4 shadow-xl"
          >
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="absolute right-2 top-2 h-9 w-9 rounded-full"
              aria-label="Cancelar cadastro e fechar validade"
              title="Sair sem cadastrar este SKU"
              disabled={validandoSku}
              onClick={() => {
                if (timerBipagem.current) clearTimeout(timerBipagem.current);
                setEtapaValidade(false);
                setSku("");
                setValidade("");
                requestAnimationFrame(() => skuRef.current?.focus());
                toast.info("Cadastro cancelado. Nenhum SKU foi salvo.");
              }}
            >
              <X className="h-4 w-4" />
            </Button>
            <h3 id={`validade-titulo-${espaco.slot}`} className="pr-10 text-base font-semibold">Validade do produto</h3>
            <p className="mt-1 text-xs text-muted-foreground">
              SKU {valor} • informe o mês e o ano para continuar a bipagem
            </p>
            <div className="mt-4 flex items-center gap-2">
              <Input
                ref={validadeRef}
                value={validade}
              inputMode="numeric"
              onChange={(evento) => {
                const formatada = formatarValidade(evento.target.value);
                setValidade(formatada);
                const partes = formatada.match(/^\d{2}\/(\d{2})$/);
                if (partes) setAnoSeletor(2000 + Number(partes[1]));
              }}
              onKeyDown={(evento) => {
                if (evento.key === "Enter") {
                  evento.preventDefault();
                  void salvarNovo();
                }
              }}
              className="mt-4 h-12 text-center font-mono text-lg font-semibold"
              placeholder="MM/AA"
                aria-label="Validade MM/AA"
              />
              <Button type="button" variant="outline" className="h-12 shrink-0 px-3" onClick={() => setCameraAberta(true)} disabled={validandoSku || processandoOCR}>
                <Camera className="mr-1.5 size-4" />
                <span className="text-xs">Ler pela câmera</span>
              </Button>
            </div>
            <div className="mt-4">
              <label className="block text-[11px] font-semibold uppercase text-muted-foreground">
                Ou selecione pelos números
                <select
                  value={anoSeletor}
                  onChange={(evento) => {
                    const novoAno = Number(evento.target.value);
                    setAnoSeletor(novoAno);
                    const mesAtual = validade.match(/^(0[1-9]|1[0-2])\//)?.[1];
                    if (mesAtual) setValidade(`${mesAtual}/${String(novoAno).slice(-2)}`);
                  }}
                  className="mt-1 h-10 w-full rounded-md border border-border bg-background px-2 text-sm font-semibold text-foreground"
                >
                  {Array.from({ length: 12 }, (_, i) => new Date().getFullYear() - 1 + i).map((ano) => (
                    <option key={ano} value={ano}>{ano}</option>
                  ))}
                </select>
              </label>
              <div className="mt-2 grid grid-cols-4 gap-1.5">
                {MESES.map((mes) => (
                  <button
                    key={mes}
                    type="button"
                    onClick={() => setValidade(`${mes}/${String(anoSeletor).slice(-2)}`)}
                    className={cn(
                      "rounded-md border py-2 font-mono text-sm font-semibold",
                      validade.startsWith(`${mes}/`) ? "border-primary bg-primary/10 text-primary" : "border-border hover:bg-accent",
                    )}
                  >
                    {mes}
                  </button>
                ))}
              </div>
            </div>
            <Button className="mt-4 h-11 w-full" onClick={() => void salvarNovo()} disabled={validandoSku}>
              {validandoSku ? "Validando SKU..." : "Confirmar validade"}
            </Button>
            {cameraAberta && (
              <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/90 p-3">
                <section className="w-full max-w-lg rounded-2xl bg-card p-3 shadow-2xl">
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <div>
                      <h4 className="text-sm font-semibold">Fotografar validade</h4>
                      <p className="text-[11px] text-muted-foreground">Enquadre somente o mês e o ano, se possível.</p>
                    </div>
                    <Button type="button" size="icon" variant="ghost" aria-label="Fechar câmera" onClick={fecharCamera} disabled={processandoOCR}><X className="size-4" /></Button>
                  </div>
                  <video ref={videoRef} autoPlay playsInline muted className="aspect-[4/3] w-full rounded-xl bg-black object-cover" />
                  <canvas ref={canvasRef} className="hidden" />
                  {erroCamera && <p role="alert" className="mt-2 rounded-lg bg-destructive/10 p-2 text-xs text-destructive">{erroCamera}</p>}
                  <div className="mt-3 flex gap-2">
                    <Button type="button" variant="outline" className="flex-1" onClick={fecharCamera} disabled={processandoOCR}>Cancelar</Button>
                    <Button type="button" className="flex-1" onClick={() => void reconhecerValidade()} disabled={processandoOCR || Boolean(erroCamera)}>
                      {processandoOCR ? <><Loader2 className="mr-2 size-4 animate-spin" />Lendo...</> : <><ScanLine className="mr-2 size-4" />Fotografar e ler</>}
                    </Button>
                  </div>
                  <p className="mt-2 text-center text-[10px] text-muted-foreground">O reconhecimento é processado no navegador. Confira o resultado antes de salvar.</p>
                </section>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

/** Meses apenas em número: 01 a 12. */
const MESES = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, "0"));

/** Validade em MÊS + ANO — sem dia, sem calendário; grava só a validade. */
function EditorValidade({
  espaco,
  onAplicar,
}: {
  espaco: EspacoCaixa;
  onAplicar: (espaco: EspacoCaixa, mudanca: MudancaCaixa, acao: string) => void;
}) {
  const [aberto, setAberto] = useState(false);
  const anoAtual = new Date().getFullYear();
  const anos = Array.from({ length: 12 }, (_, i) => anoAtual - 1 + i);
  const [ano, setAno] = useState(() => Number(espaco.validade?.slice(0, 4)) || anoAtual);

  const escolher = (mes: number) => {
    setAberto(false);
    const iso = `${ano}-${String(mes + 1).padStart(2, "0")}-01`;
    if (iso === espaco.validade) return;
    onAplicar(espaco, { validade: iso }, "Alteração de validade em Caixas Fechadas");
  };

  return (
    <span className="flex items-center gap-1">
      <CalendarClock className="size-3.5 text-muted-foreground" />
      <button
        type="button"
        onClick={() => setAberto(true)}
        aria-label={`Validade do espaço ${espaco.slot}`}
        className="h-8 rounded-md border border-border bg-background px-2 font-mono text-xs font-semibold"
      >
        {rotuloValidade(espaco.validade) || "MM/AAAA"}
      </button>
      {/* diálogo em tela cheia: nunca é cortado pelo container que rola */}
      {aberto && (
        <div
          className="fixed inset-0 z-[80] flex items-end justify-center bg-black/50 p-4 sm:items-center"
          onClick={() => setAberto(false)}
        >
          <div
            className="w-full max-w-xs rounded-2xl border border-border bg-card p-4 shadow-xl"
            onClick={(ev) => ev.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold">Validade (mês/ano)</p>
              <Button variant="ghost" size="icon" onClick={() => setAberto(false)} aria-label="Fechar">
                <X className="size-4" />
              </Button>
            </div>
            <label className="mt-3 block text-[11px] font-semibold text-muted-foreground uppercase">
              Ano
              <select
                value={ano}
                onChange={(ev) => setAno(Number(ev.target.value))}
                className="mt-1 h-10 w-full rounded-md border border-border bg-background px-2 text-sm font-semibold text-foreground"
              >
                {anos.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
            </label>
            <p className="mt-3 text-[11px] font-semibold text-muted-foreground uppercase">Mês</p>
            <div className="mt-1 grid grid-cols-4 gap-1.5">
              {MESES.map((m, i) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => escolher(i)}
                  className="rounded-md border border-border py-2 font-mono text-sm font-semibold hover:bg-accent"
                >
                  {m}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </span>
  );
}


