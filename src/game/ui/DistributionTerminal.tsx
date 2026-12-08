import {
  Boxes,
  CheckCircle2,
  Clock,
  Coins,
  Flashlight,
  Gamepad2,
  HelpCircle,
  Minus,
  Monitor,
  Plane,
  Plus,
  Radio,
  RotateCcw,
  Send,
  Ship,
  TrainFront,
  TriangleAlert,
  Truck,
  X,
  Zap,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { reportTerminalPreview } from "../input";
import { MODAL_NAMES } from "../levels";
import {
  PRODUCT_BLOCK_LETTER,
  PRODUCT_COLORS,
  PRODUCT_LABEL,
  PRODUCT_SYMBOL,
  PRODUCTS,
} from "../sim/items";
import {
  MODAL_COLORS,
  MODAL_ORDER,
  MODAL_SPECS,
  type WarehouseStockSummary,
} from "../sim/logistics";
import type { DispatchLine, ProductKind, TransportModal } from "../sim/types";
import {
  estimateTerminalDispatch,
  formatShipmentCargoLabel,
  orderCargoValue,
  type WarehouseOrder,
} from "../sim/warehouse";
import { useUI, type ModalShipmentHud } from "../store";
import { DistributionGuideOverlay } from "./DistributionGuide";

function ModalGlyph({
  modal,
  className = "h-3.5 w-3.5",
}: {
  modal: TransportModal;
  className?: string;
}) {
  const color = MODAL_COLORS[modal];
  if (modal === "rodoviario") return <Truck className={className} style={{ color }} />;
  if (modal === "ferroviario") return <TrainFront className={className} style={{ color }} />;
  if (modal === "aeroviario") return <Plane className={className} style={{ color }} />;
  return <Ship className={className} style={{ color }} />;
}

function ProductGlyph({
  product,
  className = "h-3.5 w-3.5",
}: {
  product: ProductKind;
  className?: string;
}) {
  const color = PRODUCT_COLORS[product];
  if (product === "lanterna") return <Flashlight className={className} style={{ color }} />;
  if (product === "radio") return <Radio className={className} style={{ color }} />;
  return <Gamepad2 className={className} style={{ color }} />;
}

export interface DistributionTerminalProps {
  player: number;
  playerName?: string;
  compact?: boolean;
  twoPlayerLocal?: boolean;
  stockSummary: WarehouseStockSummary;
  orders: WarehouseOrder[];
  activeShipments: ModalShipmentHud[];
  initialModal: TransportModal;
  onClose: () => void;
  onDispatch: (lines: DispatchLine[], modal: TransportModal) => void;
}

type BasketMap = Record<ProductKind, number>;

export function DistributionTerminal({
  player,
  playerName,
  compact = false,
  twoPlayerLocal = false,
  stockSummary,
  orders,
  activeShipments,
  initialModal,
  onClose,
  onDispatch,
}: DistributionTerminalProps) {
  const initialFocus = useMemo<ProductKind>(() => {
    const urgent = [...orders].sort(
      (a, b) => (b.vip ? 1 : 0) - (a.vip ? 1 : 0) || a.timeLeft - b.timeLeft,
    )[0];
    if (urgent && stockSummary[urgent.product].total > 0) return urgent.product;
    for (const p of PRODUCTS) {
      if (stockSummary[p].total > 0) return p;
    }
    return urgent?.product ?? "lanterna";
  }, [orders, stockSummary]);

  const initialBasket = useMemo<BasketMap>(() => {
    const b: BasketMap = { lanterna: 0, radio: 0, controle: 0 };
    const urgent = [...orders].sort(
      (a, b) => (b.vip ? 1 : 0) - (a.vip ? 1 : 0) || a.timeLeft - b.timeLeft,
    )[0];
    if (urgent && stockSummary[urgent.product].total > 0) {
      const need = Math.max(1, urgent.quantity - urgent.fulfilled);
      b[urgent.product] = Math.min(need, stockSummary[urgent.product].total);
      return b;
    }
    for (const p of PRODUCTS) {
      if (stockSummary[p].total > 0) {
        b[p] = 1;
        return b;
      }
    }
    return b;
  }, [orders, stockSummary]);

  const [cursorProduct, setCursorProduct] = useState<ProductKind>(initialFocus);
  const [basket, setBasket] = useState<BasketMap>(initialBasket);
  const [modal, setModal] = useState<TransportModal>(initialModal);
  const [selectedOrderId, setSelectedOrderId] = useState<number | null>(null);
  const [dismissedFirstNotice, setDismissedFirstNotice] = useState(false);

  const guideOpen = useUI((s) => s.distributionGuideOpen);
  const openGuide = useUI((s) => s.openDistributionGuide);
  const closeGuide = useUI((s) => s.closeDistributionGuide);
  const markGuideSeen = useUI((s) => s.markDistributionGuideSeen);
  const distributionGuideSeen = useUI((s) => Boolean(s.progress.distributionGuideSeen));
  const tut = useUI((s) => s.hud.tutorial);
  const trainingMode = useUI((s) => s.trainingMode || Boolean(s.hud.tutorial));
  const activeTutorialStep = tut && !tut.done ? tut.steps[tut.stepIndex] : undefined;

  useEffect(() => {
    return () => {
      if (useUI.getState().distributionGuideOpen) {
        useUI.getState().closeDistributionGuide();
      }
    };
  }, []);

  const clampedBasket = useMemo<BasketMap>(
    () => ({
      lanterna: Math.max(0, Math.min(basket.lanterna, stockSummary.lanterna.total)),
      radio: Math.max(0, Math.min(basket.radio, stockSummary.radio.total)),
      controle: Math.max(0, Math.min(basket.controle, stockSummary.controle.total)),
    }),
    [basket, stockSummary],
  );

  const lines = useMemo<DispatchLine[]>(
    () =>
      PRODUCTS.filter((p) => clampedBasket[p] > 0).map((p) => ({
        product: p,
        quantity: clampedBasket[p],
      })),
    [clampedBasket],
  );

  const totalSelected = useMemo(() => lines.reduce((sum, l) => sum + l.quantity, 0), [lines]);

  const stagedAvailable = useMemo(
    () =>
      PRODUCTS.reduce(
        (sum, p) => sum + Math.min(clampedBasket[p], stockSummary[p]?.embarque ?? 0),
        0,
      ),
    [clampedBasket, stockSummary],
  );

  // Simula o vínculo real das unidades selecionadas aos pedidos (VIP primeiro, menor prazo primeiro).
  const orderPreview = useMemo(() => {
    if (totalSelected <= 0) {
      const urgent = [...orders].sort(
        (a, b) => (b.vip ? 1 : 0) - (a.vip ? 1 : 0) || a.timeLeft - b.timeLeft,
      )[0];
      return {
        estimatedGrossCoins: 28,
        deadlineLeft: urgent ? urgent.timeLeft : null,
        matchedOrderIds: new Set<number>(),
      };
    }

    const simulated = orders.map((o) => ({ ...o }));
    let gross = 0;
    let minDeadline: number | null = null;
    const matchedOrderIds = new Set<number>();

    for (const line of lines) {
      for (let i = 0; i < line.quantity; i++) {
        const match = simulated
          .filter((o) => o.product === line.product && o.fulfilled < o.quantity)
          .sort((a, b) => (b.vip ? 1 : 0) - (a.vip ? 1 : 0) || a.timeLeft - b.timeLeft)[0];
        if (match) {
          match.fulfilled++;
          matchedOrderIds.add(match.id);
          const unitVal = Math.max(
            1,
            Math.round(orderCargoValue(match) / Math.max(1, match.quantity)),
          );
          gross += unitVal;
          minDeadline =
            minDeadline === null ? match.timeLeft : Math.min(minDeadline, match.timeLeft);
        } else {
          gross += 22;
        }
      }
    }
    return { estimatedGrossCoins: gross, deadlineLeft: minDeadline, matchedOrderIds };
  }, [lines, orders, totalSelected]);

  const estimates = useMemo(() => {
    const qtyForEst = Math.max(1, totalSelected);
    const grossForEst = orderPreview.estimatedGrossCoins;
    const dl = orderPreview.deadlineLeft;
    return {
      rodoviario: estimateTerminalDispatch(
        "rodoviario",
        qtyForEst,
        dl,
        grossForEst,
        stagedAvailable,
      ),
      ferroviario: estimateTerminalDispatch(
        "ferroviario",
        qtyForEst,
        dl,
        grossForEst,
        stagedAvailable,
      ),
      aeroviario: estimateTerminalDispatch(
        "aeroviario",
        qtyForEst,
        dl,
        grossForEst,
        stagedAvailable,
      ),
      maritimo: estimateTerminalDispatch("maritimo", qtyForEst, dl, grossForEst, stagedAvailable),
    };
  }, [orderPreview, stagedAvailable, totalSelected]);

  const selectedEstimate = estimates[modal];

  // Sincroniza prévia de remessa/modal com a simulação (tutorial passo a passo e avisos).
  useEffect(() => {
    reportTerminalPreview(player, { lines, modal, selectedOrderId });
  }, [lines, modal, player, selectedOrderId]);

  const setProductQty = (p: ProductKind, nextQty: number) => {
    const avail = stockSummary[p]?.total ?? 0;
    const clamped = Math.max(0, Math.min(avail, Math.floor(nextQty)));
    setBasket((prev) => ({ ...prev, [p]: clamped }));
  };

  const handleSelectOrder = (order: WarehouseOrder) => {
    setSelectedOrderId(order.id);
    setCursorProduct(order.product);
    const avail = stockSummary[order.product]?.total ?? 0;
    const need = Math.max(1, order.quantity - order.fulfilled);
    setBasket((prev) => {
      const cur = Math.min(prev[order.product], avail);
      const next = cur >= need ? cur : Math.min(avail, need);
      return { ...prev, [order.product]: next };
    });
  };

  const handleConfirm = () => {
    if (totalSelected <= 0) return;
    if (!trainingMode && !distributionGuideSeen) markGuideSeen();
    onDispatch(lines, modal);
  };

  const handleClose = () => {
    if (!trainingMode && !distributionGuideSeen) markGuideSeen();
    onClose();
  };

  // Navegação por teclado isolada por jogador no modo 2P local; 1P/online mantém 1-4 + Enter.
  useEffect(() => {
    const stepProduct = (delta: number) => {
      const idx = PRODUCTS.indexOf(cursorProduct);
      const next = PRODUCTS[(idx + PRODUCTS.length + delta) % PRODUCTS.length] ?? PRODUCTS[0]!;
      setCursorProduct(next);
    };
    const adjustCursorQty = (delta: number) => {
      const avail = stockSummary[cursorProduct]?.total ?? 0;
      setBasket((prev) => ({
        ...prev,
        [cursorProduct]: Math.max(0, Math.min(avail, prev[cursorProduct] + delta)),
      }));
    };
    const stepModal = (delta: number) => {
      const idx = MODAL_ORDER.indexOf(modal);
      const next = MODAL_ORDER[(idx + MODAL_ORDER.length + delta) % MODAL_ORDER.length];
      if (next) setModal(next);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (guideOpen) return;
      if (e.key === "?" || e.code === "KeyH" || e.code === "F1") {
        e.preventDefault();
        if (!e.repeat) openGuide(true);
        return;
      }
      if (twoPlayerLocal) {
        if (player === 0) {
          if (e.code === "KeyW") {
            e.preventDefault();
            if (!e.repeat) stepProduct(-1);
          } else if (e.code === "KeyS") {
            e.preventDefault();
            if (!e.repeat) stepProduct(1);
          } else if (e.code === "KeyA") {
            e.preventDefault();
            adjustCursorQty(-1);
          } else if (e.code === "KeyD") {
            e.preventDefault();
            adjustCursorQty(1);
          } else if (e.code === "Digit1") {
            e.preventDefault();
            setModal("rodoviario");
          } else if (e.code === "Digit2") {
            e.preventDefault();
            setModal("ferroviario");
          } else if (e.code === "Digit3") {
            e.preventDefault();
            setModal("aeroviario");
          } else if (e.code === "Digit4") {
            e.preventDefault();
            setModal("maritimo");
          } else if (e.code === "KeyE") {
            e.preventDefault();
            if (!e.repeat && totalSelected > 0) handleConfirm();
          } else if (e.code === "KeyQ" || e.code === "Backspace") {
            e.preventDefault();
            if (!e.repeat) handleClose();
          }
          return;
        }
        if (player === 1) {
          if (e.code === "ArrowUp") {
            e.preventDefault();
            if (!e.repeat) stepProduct(-1);
          } else if (e.code === "ArrowDown") {
            e.preventDefault();
            if (!e.repeat) stepProduct(1);
          } else if (e.code === "ArrowLeft") {
            e.preventDefault();
            adjustCursorQty(-1);
          } else if (e.code === "ArrowRight") {
            e.preventDefault();
            adjustCursorQty(1);
          } else if (e.code === "Numpad4" || e.code === "Comma") {
            e.preventDefault();
            if (!e.repeat) stepModal(-1);
          } else if (e.code === "Numpad6" || e.code === "Period") {
            e.preventDefault();
            if (!e.repeat) stepModal(1);
          } else if (
            e.code === "Numpad1" ||
            e.code === "KeyK" ||
            e.code === "NumpadEnter" ||
            (e.code === "Enter" && !(e.target instanceof HTMLButtonElement))
          ) {
            e.preventDefault();
            if (!e.repeat && totalSelected > 0) handleConfirm();
          } else if (e.code === "Numpad2" || e.code === "KeyL" || e.code === "Backspace") {
            e.preventDefault();
            if (!e.repeat) handleClose();
          }
          return;
        }
      }

      if (compact) return;
      if (e.key === "1") {
        e.preventDefault();
        setModal("rodoviario");
      } else if (e.key === "2") {
        e.preventDefault();
        setModal("ferroviario");
      } else if (e.key === "3") {
        e.preventDefault();
        setModal("aeroviario");
      } else if (e.key === "4") {
        e.preventDefault();
        setModal("maritimo");
      } else if (e.key === "Enter" && !(e.target instanceof HTMLButtonElement)) {
        if (totalSelected > 0) {
          e.preventDefault();
          handleConfirm();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    compact,
    cursorProduct,
    distributionGuideSeen,
    guideOpen,
    lines,
    markGuideSeen,
    modal,
    onClose,
    onDispatch,
    openGuide,
    player,
    stockSummary,
    totalSelected,
    trainingMode,
    twoPlayerLocal,
  ]);

  const totalStock =
    stockSummary.lanterna.total + stockSummary.radio.total + stockSummary.controle.total;
  const j1KeyboardOnly = twoPlayerLocal && player === 0;

  return (
    <div
      className={`${j1KeyboardOnly ? "pointer-events-none" : "pointer-events-auto"} plate flex flex-col overflow-hidden rounded-lg border-2 border-primary/80 bg-background/95 shadow-2xl backdrop-blur-sm ${
        compact
          ? "absolute inset-2 z-20 max-h-[calc(100%-1rem)] text-[11px]"
          : "fixed left-1/2 top-1/2 z-30 max-h-[90vh] w-[min(95vw,49rem)] -translate-x-1/2 -translate-y-1/2 text-xs"
      }`}
      role="dialog"
      aria-label="Terminal de Distribuição"
    >
      {/* Cabeçalho */}
      <div className="flex items-center justify-between gap-2 border-b border-border bg-secondary/70 px-3 py-2">
        <div className="flex items-center gap-2">
          <Monitor className="h-4 w-4 text-primary" />
          <span className="font-display text-base font-black uppercase tracking-wider text-primary">
            Terminal de Distribuição
          </span>
          {playerName && (
            <span className="text-[11px] font-bold text-foreground">· {playerName}</span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <span className="hidden text-[10px] font-semibold text-muted-foreground sm:inline">
            {twoPlayerLocal
              ? player === 0
                ? "W/S prod · A/D qtd · 1–4 modal · E expedir · Q/⌫ fecha"
                : "Mouse/↑↓ prod · ←→ qtd · N4/N6 modal · N1/Enter expedir"
              : "Monte a carga mista · 1–4 modal · Esc fecha"}
          </span>
          <button
            type="button"
            onClick={() => openGuide(true)}
            aria-label="Abrir guia de distribuição"
            title="Guia de Distribuição (?)"
            className="btn-steel flex items-center gap-1 rounded px-2 py-1 text-[11px] font-bold text-primary"
          >
            <HelpCircle className="h-3.5 w-3.5" />
            <span>?</span>
          </button>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Fechar terminal"
            className="btn-steel flex items-center gap-1 rounded px-2 py-1 text-[11px] font-bold"
          >
            <X className="h-3.5 w-3.5" />
            <span>{j1KeyboardOnly ? "Q / Esc" : "Esc"}</span>
          </button>
        </div>
      </div>

      {/* Passo ativo do treino guiado sempre visível dentro do Terminal */}
      {tut && activeTutorialStep && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-primary/50 bg-primary/15 px-3 py-1.5 text-[11px]">
          <div className="min-w-0 flex-1">
            <span className="font-display font-black uppercase text-primary">
              Passo {Math.min(tut.stepIndex + 1, tut.totalSteps)}/{tut.totalSteps} ·{" "}
              {activeTutorialStep.title}:
            </span>{" "}
            <span className="font-semibold text-foreground">{activeTutorialStep.text}</span>
          </div>
        </div>
      )}

      {/* Aviso discreto na primeira abertura no jogo normal */}
      {!trainingMode && !distributionGuideSeen && !dismissedFirstNotice && (
        <div className="flex items-center justify-between gap-2 border-b border-primary/40 bg-primary/10 px-3 py-1.5 text-[11px]">
          <span className="font-semibold text-foreground">
            Primeira vez aqui? Aperte <b className="text-primary">?</b> para o guia
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => openGuide(true)}
              className="btn-steel rounded px-2 py-0.5 text-[10px] font-bold text-primary"
            >
              Ver guia
            </button>
            <button
              type="button"
              aria-label="Dispensar dica do guia"
              onClick={() => {
                setDismissedFirstNotice(true);
                markGuideSeen();
              }}
              className="text-[10px] font-semibold text-muted-foreground hover:text-foreground"
            >
              Fechar
            </button>
          </div>
        </div>
      )}

      {/* Corpo */}
      <div className={`flex flex-1 flex-col gap-2.5 overflow-y-auto ${compact ? "p-2" : "p-3"}`}>
        {/* Remessa Mista (Estoque) + Pedidos Ativos */}
        <div className={`grid gap-2 ${compact ? "grid-cols-1" : "grid-cols-1 md:grid-cols-2"}`}>
          <section className="rounded-md border border-border/80 bg-secondary/35 p-2">
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <span className="flex items-center gap-1 font-display text-xs font-black uppercase tracking-wide text-foreground">
                <Boxes className="h-3.5 w-3.5 text-primary" /> Montar Remessa ({totalStock} disp.)
              </span>
              {totalSelected > 0 && (
                <button
                  type="button"
                  onClick={() => setBasket({ lanterna: 0, radio: 0, controle: 0 })}
                  className="flex items-center gap-0.5 text-[10px] font-bold text-muted-foreground hover:text-foreground"
                >
                  <RotateCcw className="h-2.5 w-2.5" /> Limpar
                </button>
              )}
            </div>
            <div className="flex flex-col gap-1">
              {PRODUCTS.map((p) => {
                const st = stockSummary[p];
                const qty = clampedBasket[p];
                const focused = cursorProduct === p;
                const pColor = PRODUCT_COLORS[p];
                return (
                  <div
                    key={p}
                    onClick={() => setCursorProduct(p)}
                    className={`flex items-center justify-between gap-2 rounded border px-2 py-1.5 transition ${
                      focused
                        ? "border-primary bg-secondary ring-1 ring-primary"
                        : qty > 0
                          ? "border-primary/60 bg-background/80"
                          : "border-border/70 bg-background/70"
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span
                          className="flex h-4 w-4 shrink-0 items-center justify-center rounded-sm text-[10px] font-black text-slate-950"
                          style={{ background: pColor }}
                        >
                          {PRODUCT_BLOCK_LETTER[p]}
                        </span>
                        <ProductGlyph product={p} />
                        <span className="font-display text-xs font-black uppercase text-foreground">
                          {PRODUCT_SYMBOL[p]} {PRODUCT_LABEL[p]}
                        </span>
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] text-muted-foreground">
                        <span className="tabular">
                          Bloco <b className="text-foreground">{st.bloco}</b>
                        </span>
                        <span>·</span>
                        <span className="tabular">
                          Porta-p. <b className="text-foreground">{st.portaPaletes}</b>
                        </span>
                        {st.embarque > 0 && (
                          <>
                            <span>·</span>
                            <span
                              className="tabular font-bold text-success"
                              title="Pronto no embarque (AGV 2)"
                            >
                              Emb {st.embarque}
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        aria-label={`Diminuir ${PRODUCT_LABEL[p]}`}
                        disabled={qty <= 0}
                        onClick={(e) => {
                          e.stopPropagation();
                          setCursorProduct(p);
                          setProductQty(p, qty - 1);
                        }}
                        className="btn-steel rounded px-1.5 py-1 disabled:opacity-40"
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <span className="tabular min-w-6 text-center font-display text-sm font-black text-primary">
                        {qty}
                      </span>
                      <button
                        type="button"
                        aria-label={`Aumentar ${PRODUCT_LABEL[p]}`}
                        disabled={qty >= st.total || st.total === 0}
                        onClick={(e) => {
                          e.stopPropagation();
                          setCursorProduct(p);
                          setProductQty(p, qty + 1);
                        }}
                        className="btn-steel rounded px-1.5 py-1 disabled:opacity-40"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        disabled={st.total === 0 || qty === st.total}
                        onClick={(e) => {
                          e.stopPropagation();
                          setCursorProduct(p);
                          setProductQty(p, st.total);
                        }}
                        className="btn-steel rounded px-1.5 py-1 text-[10px] font-bold uppercase disabled:opacity-40"
                        title={`Usar todos (${st.total})`}
                      >
                        Máx
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Pedidos Ativos */}
          <section className="rounded-md border border-border/80 bg-secondary/35 p-2">
            <div className="mb-1.5 flex items-center justify-between">
              <span className="flex items-center gap-1 font-display text-xs font-black uppercase tracking-wide text-foreground">
                <Clock className="h-3.5 w-3.5 text-primary" /> Pedidos Ativos
              </span>
              <span className="text-[10px] text-muted-foreground">Clique para somar à carga</span>
            </div>
            {orders.length === 0 ? (
              <div className="rounded border border-dashed border-border/70 px-2 py-3 text-center text-[11px] text-muted-foreground">
                Nenhum pedido pendente agora. Você ainda pode expedir estoque excedente.
              </div>
            ) : (
              <div className="flex flex-col gap-1">
                {orders.map((o) => {
                  const pColor = PRODUCT_COLORS[o.product];
                  const remaining = Math.max(0, o.quantity - o.fulfilled);
                  const urgent = o.timeLeft / Math.max(1, o.total) < 0.25;
                  const covered = orderPreview.matchedOrderIds.has(o.id);
                  return (
                    <button
                      key={o.id}
                      type="button"
                      onClick={() => handleSelectOrder(o)}
                      className={`flex items-center justify-between gap-2 rounded border-l-4 px-2 py-1.5 text-left transition ${
                        covered
                          ? "bg-secondary ring-1 ring-primary"
                          : "bg-background/70 hover:bg-secondary/60"
                      }`}
                      style={{ borderLeftColor: pColor }}
                    >
                      <div className="flex items-center gap-1.5">
                        <ProductGlyph product={o.product} />
                        <span className="font-display text-xs font-black uppercase text-foreground">
                          {PRODUCT_LABEL[o.product]}
                        </span>
                        <span className="tabular text-[10px] font-bold text-muted-foreground">
                          {o.fulfilled}/{o.quantity} (falta {remaining})
                        </span>
                        {o.vip && (
                          <span className="flex items-center gap-0.5 rounded bg-vip px-1 text-[9px] font-black uppercase text-primary-foreground">
                            <Zap className="h-2.5 w-2.5" /> VIP
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 text-[10px]">
                        <span className="tabular flex items-center gap-0.5 font-bold text-primary">
                          <Coins className="h-2.5 w-2.5" />
                          {orderCargoValue(o)}c
                        </span>
                        <span
                          className={`tabular font-black ${
                            urgent ? "text-destructive" : "text-foreground"
                          }`}
                        >
                          {Math.max(0, Math.ceil(o.timeLeft))}s
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Faixa resumo de carga + bônus embarque / prazo */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border/80 bg-secondary/45 px-2.5 py-1.5 text-[11px]">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-display text-xs font-black uppercase text-foreground">
              Carga:{" "}
              <span className="tabular text-primary">
                {totalSelected > 0
                  ? lines.map((l) => `${l.quantity}× ${PRODUCT_LABEL[l.product]}`).join(" · ")
                  : "0 paletes"}
              </span>
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {stagedAvailable > 0 && (
              <span className="font-bold text-success">
                AGV 2 Embarque ({stagedAvailable}): −2s e +2c/palete
              </span>
            )}
            {orderPreview.deadlineLeft !== null ? (
              <span className="tabular font-semibold text-foreground">
                Menor prazo:{" "}
                <b className={orderPreview.deadlineLeft < 18 ? "text-destructive" : "text-primary"}>
                  {Math.max(0, Math.ceil(orderPreview.deadlineLeft))}s
                </b>
              </span>
            ) : (
              <span className="text-muted-foreground">Sem pedido aberto vinculado</span>
            )}
          </div>
        </div>

        {/* Escolha do Modal */}
        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <span className="font-display text-xs font-black uppercase tracking-wider text-primary">
              Escolha o Modal · Frete cheio (≥75%) dá −20%
            </span>
            {!compact && (
              <span className="text-[10px] font-semibold text-muted-foreground">
                Atalhos 1–4 · Enter confirma
              </span>
            )}
          </div>
          <div className={`grid gap-1.5 ${compact ? "grid-cols-2" : "grid-cols-2 sm:grid-cols-4"}`}>
            {MODAL_ORDER.map((m) => {
              const spec = MODAL_SPECS[m];
              const est = estimates[m];
              const active = modal === m;
              const statusBadge =
                est.status === "late"
                  ? { label: "Vai atrasar", cls: "text-destructive" }
                  : est.status === "risk"
                    ? { label: "Em risco", cls: "text-accent-foreground" }
                    : { label: "No prazo", cls: "text-success" };
              const loadSummary =
                totalSelected > 0
                  ? est.tripLoads.map((l) => `${l}/${spec.capacity}`).join(" · ")
                  : `0/${spec.capacity}`;

              return (
                <button
                  key={m}
                  type="button"
                  onClick={() => setModal(m)}
                  aria-pressed={active}
                  className={`flex flex-col justify-between rounded-md border p-2 text-left transition ${
                    active
                      ? "bg-secondary shadow-md ring-2 ring-primary"
                      : "border-border/80 bg-background/75 hover:bg-secondary/60"
                  }`}
                  style={active ? { borderColor: MODAL_COLORS[m] } : undefined}
                >
                  <div>
                    <div className="flex items-center justify-between gap-1">
                      <span className="flex items-center gap-1 font-display text-xs font-black uppercase text-foreground">
                        <kbd className="rounded bg-secondary px-1 text-[10px] font-bold text-primary">
                          {spec.shortcut}
                        </kbd>
                        <ModalGlyph modal={m} className="h-3.5 w-3.5" />
                        {MODAL_NAMES[m]}
                      </span>
                      <span className="tabular text-[10px] font-bold text-muted-foreground">
                        Cap {spec.capacity}
                      </span>
                    </div>
                    <div className="mt-1.5 space-y-0.5 text-[10px] text-muted-foreground">
                      <div className="flex justify-between">
                        <span>Viagem base:</span>
                        <b className="tabular text-primary">{spec.cost}c</b>
                      </div>
                      <div className="flex justify-between">
                        <span>Trânsito:</span>
                        <b className="tabular text-foreground">
                          {est.transitTime}s{est.stagedBonusTime > 0 ? " (−2s)" : ""}
                        </b>
                      </div>
                      <div className="flex justify-between">
                        <span>Risco atraso:</span>
                        <b className="tabular text-foreground">
                          {Math.round(spec.delayRisk * 100)}% (+{spec.delayExtra}s)
                        </b>
                      </div>
                      <div className="flex justify-between">
                        <span>Ocupação:</span>
                        <b className="tabular text-foreground">{loadSummary}</b>
                      </div>
                      {totalSelected > 0 && (
                        <div className="flex justify-between">
                          <span>Por palete:</span>
                          <b className="tabular text-foreground">
                            {est.costPerUnit.toFixed(1).replace(".0", "")}c/un
                          </b>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="mt-1.5 border-t border-border/60 pt-1 text-[10px]">
                    {est.hasFullLoad && totalSelected > 0 && (
                      <div className="mb-0.5 font-black uppercase text-success">
                        Frete cheio −20%
                      </div>
                    )}
                    <div className="flex items-center justify-between gap-1">
                      <span className={`font-bold ${statusBadge.cls}`}>{statusBadge.label}</span>
                      <span className="tabular font-black text-foreground">
                        {est.trips}v · {est.totalCost}c
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Rodapé de confirmação */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2">
          <div className="flex flex-col gap-1 text-[11px]">
            {totalSelected > 0 ? (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="tabular font-semibold text-foreground">
                    {totalSelected} {totalSelected === 1 ? "palete" : "paletes"} ·{" "}
                    {MODAL_NAMES[modal]} ({selectedEstimate.trips}{" "}
                    {selectedEstimate.trips === 1 ? "viagem" : "viagens"} ·{" "}
                    {selectedEstimate.tripLoads
                      .map((l) => `${l}/${MODAL_SPECS[modal].capacity}`)
                      .join(" · ")}
                    )
                  </span>
                  <span className="tabular text-muted-foreground">
                    Frete <b className="text-primary">{selectedEstimate.totalCost}c</b> (
                    {selectedEstimate.costPerUnit.toFixed(1).replace(".0", "")}c/un) · Lucro est.{" "}
                    <b
                      className={
                        selectedEstimate.estimatedNetCoins >= 0
                          ? "text-success"
                          : "text-destructive"
                      }
                    >
                      {selectedEstimate.estimatedNetCoins >= 0 ? "+" : ""}
                      {selectedEstimate.estimatedNetCoins}c
                    </b>
                  </span>
                  {selectedEstimate.hasFullLoad && (
                    <span className="font-bold text-success">· Frete cheio (−20%)</span>
                  )}
                  {selectedEstimate.status === "late" && (
                    <span className="flex items-center gap-0.5 font-bold text-destructive">
                      <TriangleAlert className="h-3 w-3" /> Trânsito ({selectedEstimate.transitTime}
                      s) passa do prazo!
                    </span>
                  )}
                  {selectedEstimate.status === "ok" && orderPreview.deadlineLeft !== null && (
                    <span className="flex items-center gap-0.5 font-bold text-success">
                      <CheckCircle2 className="h-3 w-3" /> Chega no prazo
                    </span>
                  )}
                </div>
                {(selectedEstimate.emptyLastTripWarning ||
                  (selectedEstimate.tripLoads[selectedEstimate.tripLoads.length - 1] ?? 0) * 2 <
                    MODAL_SPECS[modal].capacity) && (
                  <div className="flex items-center gap-1 font-semibold text-accent-foreground">
                    <TriangleAlert className="h-3 w-3 shrink-0 text-primary" />
                    <span>
                      {selectedEstimate.emptyLastTripWarning ??
                        `${selectedEstimate.tripLoads[selectedEstimate.tripLoads.length - 1] ?? 0}/${MODAL_SPECS[modal].capacity}: o frete sai caro por unidade`}
                    </span>
                  </div>
                )}
              </>
            ) : (
              <span className="font-semibold text-destructive">
                Selecione ao menos 1 palete armazenado para expedir.
              </span>
            )}
          </div>

          <button
            type="button"
            disabled={totalSelected <= 0}
            onClick={handleConfirm}
            className="btn-industrial flex items-center gap-1.5 rounded px-3.5 py-1.5 font-display text-sm font-black uppercase tracking-wide disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Send className="h-3.5 w-3.5" />
            Expedir {totalSelected > 0 ? `(${totalSelected})` : ""}
          </button>
        </div>

        {activeShipments.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-t border-border/60 pt-1.5 text-[10px]">
            <span className="font-bold uppercase text-muted-foreground">Em trânsito:</span>
            {activeShipments.slice(0, 4).map((sh) => (
              <span
                key={sh.id}
                className="tabular flex items-center gap-1 rounded bg-secondary/75 px-1.5 py-0.5 font-semibold text-foreground"
              >
                <ModalGlyph modal={sh.modal} className="h-3 w-3" />
                {formatShipmentCargoLabel(sh)}
                {sh.capacity ? ` (${sh.quantity}/${sh.capacity})` : ""}
                {sh.fullLoad ? " −20%" : ""} ·{" "}
                {sh.delayed && <TriangleAlert className="h-2.5 w-2.5 text-destructive" />}
                <b className={sh.minDeadline < sh.timeLeft ? "text-destructive" : "text-primary"}>
                  {Math.max(0, Math.ceil(sh.timeLeft))}s
                </b>
              </span>
            ))}
          </div>
        )}
      </div>

      {guideOpen && (
        <DistributionGuideOverlay
          twoPlayerLocal={twoPlayerLocal}
          player={player}
          compact={compact}
          onClose={closeGuide}
        />
      )}
    </div>
  );
}
