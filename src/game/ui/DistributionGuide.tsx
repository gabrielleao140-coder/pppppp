import {
  ArrowLeft,
  Boxes,
  Clock,
  HelpCircle,
  Layers,
  Plane,
  Ship,
  TrainFront,
  Truck,
  X,
  Zap,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { MODAL_NAMES } from "../levels";
import { MODAL_COLORS, MODAL_ORDER, MODAL_SPECS } from "../sim/logistics";
import type { TransportModal } from "../sim/types";
import { estimateTerminalDispatch, fullLoadTripCost, isFullLoadTrip } from "../sim/warehouse";

export interface ModalGuideRow {
  modal: TransportModal;
  name: string;
  shortcut: "1" | "2" | "3" | "4";
  tripCost: number;
  transitTime: number;
  capacity: number;
  delayRiskPct: number;
  delayExtra: number;
  minFullLoad: number;
  fullTripCost: number;
  fullUnitCost: number;
  minFullUnitCost: number;
}

export function formatCoinsPerUnit(v: number): string {
  return `${v.toFixed(1).replace(".0", "").replace(".", ",")}c/un`;
}

export function buildModalComparisonRows(): ModalGuideRow[] {
  return MODAL_ORDER.map((modal) => {
    const spec = MODAL_SPECS[modal];
    let minFullLoad = spec.capacity;
    for (let k = 1; k <= spec.capacity; k++) {
      if (isFullLoadTrip(k, spec.capacity)) {
        minFullLoad = k;
        break;
      }
    }
    const fullCost = fullLoadTripCost(spec.cost);
    const fullUnitCost = Math.round((fullCost / spec.capacity) * 10) / 10;
    const minFullUnitCost = Math.round((fullCost / minFullLoad) * 10) / 10;
    return {
      modal,
      name: MODAL_NAMES[modal],
      shortcut: spec.shortcut,
      tripCost: spec.cost,
      transitTime: spec.transitTime,
      capacity: spec.capacity,
      delayRiskPct: Math.round(spec.delayRisk * 100),
      delayExtra: spec.delayExtra,
      minFullLoad,
      fullTripCost: fullCost,
      fullUnitCost,
      minFullUnitCost,
    };
  });
}

export function buildDistributionExamples() {
  const radioFerro = estimateTerminalDispatch("ferroviario", 4, 30, 100, 0);
  const radioRodo = estimateTerminalDispatch("rodoviario", 4, 30, 100, 0);
  const radioMarit = estimateTerminalDispatch("maritimo", 4, 30, 100, 0);

  const urgentAeroSingle = estimateTerminalDispatch("aeroviario", 1, 12, 42, 0);
  const urgentAeroMixed = estimateTerminalDispatch("aeroviario", 2, 12, 70, 0);
  const urgentRodo = estimateTerminalDispatch("rodoviario", 1, 12, 42, 0);

  return {
    largeOrder: {
      title: "4 rádios em 30 s",
      recommendedModal: "Ferroviário",
      ferro: radioFerro,
      rodo: radioRodo,
      marit: radioMarit,
    },
    urgentOrder: {
      title: "Pedido urgente de 1 controle (12 s)",
      recommendedModal: "Aeroviário",
      aeroSingle: urgentAeroSingle,
      aeroMixed: urgentAeroMixed,
      rodo: urgentRodo,
    },
  };
}

function ModalGlyph({
  modal,
  className = "h-3.5 w-3.5 shrink-0",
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

const GUIDE_SECTIONS = [
  { id: "basics", label: "O que é" },
  { id: "modals", label: "4 Modais" },
  { id: "traffic", label: "Semáforo" },
  { id: "examples", label: "Exemplos" },
  { id: "bonuses", label: "Mista e Bônus" },
] as const;

export function DistributionGuideContent({
  compact = false,
  activeSection = 0,
  onSelectSection,
}: {
  compact?: boolean;
  activeSection?: number;
  onSelectSection?: (index: number) => void;
}) {
  const rows = useMemo(() => buildModalComparisonRows(), []);
  const examples = useMemo(() => buildDistributionExamples(), []);

  return (
    <div className={`flex flex-col gap-3 ${compact ? "text-[11px]" : "text-xs"} leading-relaxed`}>
      {/* Barra rápida de seções (clicável ou navegada com A/D / ←/→) */}
      <div className="flex flex-wrap items-center gap-1 border-b border-border/70 pb-2">
        {GUIDE_SECTIONS.map((sec, idx) => (
          <button
            key={sec.id}
            type="button"
            onClick={() => onSelectSection?.(idx)}
            className={`whitespace-nowrap rounded px-2 py-1 text-[11px] font-bold transition-colors ${
              activeSection === idx
                ? "bg-primary text-primary-foreground"
                : "bg-secondary/60 text-muted-foreground hover:text-foreground"
            }`}
          >
            {idx + 1}. {sec.label}
          </button>
        ))}
      </div>

      {/* 1. O que é o Terminal e termos básicos */}
      <section
        data-guide-section="0"
        className={`rounded-md border p-2.5 transition-colors ${
          activeSection === 0
            ? "border-primary bg-secondary/45"
            : "border-border/70 bg-secondary/20"
        }`}
      >
        <h3 className="flex items-center gap-1.5 font-display text-sm font-black uppercase text-primary">
          <Boxes className="h-3.5 w-3.5 shrink-0" /> 1. O que é o Terminal
        </h3>
        <p className="mt-1 text-foreground/90">
          Aqui você escolhe paletes já armazenados e decide qual transporte envia o pedido.{" "}
          <b>Trânsito</b> é o tempo da viagem até o cliente; <b>frete</b> é o valor cobrado por
          viagem (não por unidade); <b>ocupação</b> é quantas vagas da capacidade você preencheu.
        </p>
      </section>

      {/* 2. Tabela comparativa dos 4 modais (dinâmica de MODAL_SPECS) */}
      <section
        data-guide-section="1"
        className={`overflow-x-auto rounded-md border p-2.5 transition-colors ${
          activeSection === 1
            ? "border-primary bg-secondary/45"
            : "border-border/70 bg-secondary/20"
        }`}
      >
        <h3 className="font-display text-sm font-black uppercase text-primary">
          2. Comparativo dos 4 Modais
        </h3>
        <table className="mt-1.5 w-full text-left text-[11px]">
          <thead className="border-b border-border/80 text-[10px] uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="py-1 pr-2">Modal (tecla)</th>
              <th className="px-2 py-1">Frete/viagem</th>
              <th className="px-2 py-1">Trânsito</th>
              <th className="px-2 py-1">Cap.</th>
              <th className="px-2 py-1">Risco atraso</th>
              <th className="py-1 pl-2">Custo cheia (≥75%)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/60">
            {rows.map((r) => (
              <tr key={r.modal}>
                <td className="whitespace-nowrap py-1.5 pr-2 font-bold text-foreground">
                  <span className="inline-flex items-center gap-1.5">
                    <ModalGlyph modal={r.modal} />
                    <span>{r.name}</span>
                    <span className="text-[10px] text-primary">[{r.shortcut}]</span>
                  </span>
                </td>
                <td className="tabular whitespace-nowrap px-2 py-1.5 font-bold text-primary">
                  {r.tripCost}c
                </td>
                <td className="tabular whitespace-nowrap px-2 py-1.5 text-foreground">
                  {r.transitTime}s
                </td>
                <td className="tabular whitespace-nowrap px-2 py-1.5 text-foreground">
                  {r.capacity} un
                </td>
                <td className="tabular whitespace-nowrap px-2 py-1.5 text-muted-foreground">
                  {r.delayRiskPct}% (+{r.delayExtra}s)
                </td>
                <td className="tabular whitespace-nowrap py-1.5 pl-2 font-semibold text-success">
                  {formatCoinsPerUnit(r.fullUnitCost)} ({r.fullTripCost}c em {r.capacity}/
                  {r.capacity})
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {/* 3. Como ler o semáforo */}
      <section
        data-guide-section="2"
        className={`rounded-md border p-2.5 transition-colors ${
          activeSection === 2
            ? "border-primary bg-secondary/45"
            : "border-border/70 bg-secondary/20"
        }`}
      >
        <h3 className="flex items-center gap-1.5 font-display text-sm font-black uppercase text-primary">
          <Clock className="h-3.5 w-3.5 shrink-0" /> 3. Como ler o Semáforo
        </h3>
        <div className="mt-1 grid gap-1.5 sm:grid-cols-3">
          <div className="rounded border border-success/40 bg-background/70 px-2 py-1.5">
            <div className="font-bold text-success">Verde · No prazo</div>
            <div className="text-[11px] text-muted-foreground">
              Chega antes do prazo mesmo se houver imprevisto.
            </div>
          </div>
          <div className="rounded border border-accent/50 bg-background/70 px-2 py-1.5">
            <div className="font-bold text-accent-foreground">Amarelo · Em risco</div>
            <div className="text-[11px] text-muted-foreground">
              Trânsito normal cabe, mas o atraso extra estoura o prazo.
            </div>
          </div>
          <div className="rounded border border-destructive/50 bg-background/70 px-2 py-1.5">
            <div className="font-bold text-destructive">Vermelho · Vai atrasar</div>
            <div className="text-[11px] text-muted-foreground">
              Já o trânsito base passa do prazo — troque por modal mais rápido.
            </div>
          </div>
        </div>
      </section>

      {/* 4. Dois exemplos numéricos */}
      <section
        data-guide-section="3"
        className={`rounded-md border p-2.5 transition-colors ${
          activeSection === 3
            ? "border-primary bg-secondary/45"
            : "border-border/70 bg-secondary/20"
        }`}
      >
        <h3 className="font-display text-sm font-black uppercase text-primary">
          4. Exemplos Práticos
        </h3>
        <div className="mt-1 grid gap-2 sm:grid-cols-2">
          <div className="rounded border border-border/70 bg-background/70 p-2">
            <div className="font-bold text-foreground">Caso A · {examples.largeOrder.title}</div>
            <p className="mt-1 text-muted-foreground">
              Marítimo ({examples.largeOrder.marit.transitTime}s) atrasa. Rodoviário faz{" "}
              {examples.largeOrder.rodo.trips} viagens (
              {examples.largeOrder.rodo.tripLoads
                .map((l) => `${l}/${examples.largeOrder.rodo.capacity}`)
                .join(" + ")}{" "}
              = {examples.largeOrder.rodo.totalCost}c). Melhor escolha:{" "}
              <b className="text-success">{examples.largeOrder.recommendedModal}</b> em 1 viagem (
              {examples.largeOrder.ferro.tripLoads[0]}/{examples.largeOrder.ferro.capacity}), frete
              cheio de <b className="tabular">{examples.largeOrder.ferro.totalCost}c</b> (
              <span className="tabular">
                {formatCoinsPerUnit(examples.largeOrder.ferro.costPerUnit)}
              </span>
              ) e entrega em {examples.largeOrder.ferro.transitTime}s (máx.{" "}
              {examples.largeOrder.ferro.worstCaseEta}s).
            </p>
          </div>
          <div className="rounded border border-border/70 bg-background/70 p-2">
            <div className="font-bold text-foreground">Caso B · {examples.urgentOrder.title}</div>
            <p className="mt-1 text-muted-foreground">
              Rodoviário ({examples.urgentOrder.rodo.transitTime}s), Ferroviário (
              {MODAL_SPECS.ferroviario.transitTime}s) e Marítimo ({MODAL_SPECS.maritimo.transitTime}
              s) passam de 12 s. Use{" "}
              <b className="text-primary">{examples.urgentOrder.recommendedModal}</b> (
              {examples.urgentOrder.aeroSingle.transitTime}s, máx.{" "}
              {examples.urgentOrder.aeroSingle.worstCaseEta}s) por{" "}
              <b className="tabular">{examples.urgentOrder.aeroSingle.totalCost}c</b> — ou junte 1
              palete de outro produto (2/2) e caia para{" "}
              <b className="tabular">{examples.urgentOrder.aeroMixed.totalCost}c</b> (
              <span className="tabular">
                {formatCoinsPerUnit(examples.urgentOrder.aeroMixed.costPerUnit)}
              </span>
              ).
            </p>
          </div>
        </div>
      </section>

      {/* 5. Carga Mista, Frete Cheio e Bônus do Embarque */}
      <section
        data-guide-section="4"
        className={`rounded-md border p-2.5 transition-colors ${
          activeSection === 4
            ? "border-primary bg-secondary/45"
            : "border-border/70 bg-secondary/20"
        }`}
      >
        <h3 className="flex items-center gap-1.5 font-display text-sm font-black uppercase text-primary">
          <Layers className="h-3.5 w-3.5 shrink-0" /> 5. Carga Mista, Frete Cheio e Embarque
        </h3>
        <div className="mt-1 space-y-1 text-muted-foreground">
          <div>
            <b className="text-foreground">Carga mista:</b> misture produtos diferentes na mesma
            viagem; cada unidade atende pedidos VIP e de menor prazo primeiro.
          </div>
          <div>
            <b className="text-success">Frete cheio (−20%):</b> usar 75% ou mais da capacidade da
            viagem reduz o custo da viagem em 20%.
          </div>
          <div className="flex items-start gap-1">
            <Zap className="mt-0.5 h-3 w-3 shrink-0 text-primary" />
            <span>
              <b className="text-foreground">Bônus do Embarque (AGV 2 · Nv. 3):</b> paletes no
              Embarque saem antes, cortam <b>−2 s</b> no trânsito e dão <b>+2 coins</b> por palete.
            </span>
          </div>
        </div>
      </section>
    </div>
  );
}

export function DistributionGuideOverlay({
  twoPlayerLocal = false,
  player = 0,
  compact = false,
  onClose,
}: {
  twoPlayerLocal?: boolean;
  player?: number;
  compact?: boolean;
  onClose: () => void;
}) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [activeSection, setActiveSection] = useState(0);

  const jumpToSection = (index: number) => {
    const clamped = (index + GUIDE_SECTIONS.length) % GUIDE_SECTIONS.length;
    setActiveSection(clamped);
    const el = scrollRef.current?.querySelector(`[data-guide-section="${clamped}"]`);
    if (el instanceof HTMLElement && typeof el.scrollIntoView === "function") {
      el.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === "Escape" || e.code === "Backspace" || e.key === "?") {
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) onClose();
        return;
      }
      const isP1Key = !twoPlayerLocal || player === 0;
      const isP2Key = !twoPlayerLocal || player === 1;
      if (e.code === "KeyQ" && isP1Key) {
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) onClose();
        return;
      }
      if ((e.code === "Numpad2" || e.code === "KeyL") && isP2Key) {
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) onClose();
        return;
      }
      if ((e.code === "KeyW" && isP1Key) || (e.code === "ArrowUp" && isP2Key)) {
        e.preventDefault();
        e.stopPropagation();
        scrollRef.current?.scrollBy({ top: -72 });
        return;
      }
      if ((e.code === "KeyS" && isP1Key) || (e.code === "ArrowDown" && isP2Key)) {
        e.preventDefault();
        e.stopPropagation();
        scrollRef.current?.scrollBy({ top: 72 });
        return;
      }
      if ((e.code === "KeyA" && isP1Key) || (e.code === "ArrowLeft" && isP2Key)) {
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) jumpToSection(activeSection - 1);
        return;
      }
      if ((e.code === "KeyD" && isP1Key) || (e.code === "ArrowRight" && isP2Key)) {
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) jumpToSection(activeSection + 1);
        return;
      }
      if (e.key >= "1" && e.key <= "5") {
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) jumpToSection(Number(e.key) - 1);
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [activeSection, onClose, player, twoPlayerLocal]);

  return (
    <div
      className="pointer-events-auto absolute inset-0 z-30 flex flex-col bg-background/98 backdrop-blur-sm"
      role="dialog"
      aria-label="Guia de Distribuição"
    >
      <div className="flex items-center justify-between gap-2 border-b border-border bg-secondary/80 px-3 py-2">
        <div className="flex items-center gap-1.5">
          <HelpCircle className="h-4 w-4 text-primary" />
          <span className="font-display text-sm font-black uppercase tracking-wider text-primary">
            Guia de Distribuição
          </span>
        </div>
        <div className="flex items-center gap-2">
          <span className="hidden text-[10px] font-semibold text-muted-foreground sm:inline">
            {twoPlayerLocal && player === 0
              ? "W/S rolar · A/D ou 1–5 seção · Q/⌫/? fecha"
              : "W/S ou ↑↓ rolar · A/D ou 1–5 seção · Esc/? fecha"}
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar guia"
            className="btn-steel flex items-center gap-1 rounded px-2 py-1 text-[11px] font-bold"
          >
            <X className="h-3.5 w-3.5" />
            <span>{twoPlayerLocal && player === 0 ? "Q / ?" : "Esc / ?"}</span>
          </button>
        </div>
      </div>

      <div ref={scrollRef} className={`flex-1 overflow-y-auto ${compact ? "p-2.5" : "p-4"}`}>
        <DistributionGuideContent
          compact={compact}
          activeSection={activeSection}
          onSelectSection={jumpToSection}
        />
      </div>
    </div>
  );
}

export function DistributionGuideModal({ onClose }: { onClose: () => void }) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [activeSection, setActiveSection] = useState(0);

  const jumpToSection = (index: number) => {
    const clamped = (index + GUIDE_SECTIONS.length) % GUIDE_SECTIONS.length;
    setActiveSection(clamped);
    const el = scrollRef.current?.querySelector(`[data-guide-section="${clamped}"]`);
    if (el instanceof HTMLElement && typeof el.scrollIntoView === "function") {
      el.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === "Escape" || e.code === "Backspace" || e.code === "KeyQ" || e.key === "?") {
        e.preventDefault();
        if (!e.repeat) onClose();
      } else if (e.code === "ArrowDown" || e.code === "KeyS") {
        e.preventDefault();
        scrollRef.current?.scrollBy({ top: 72 });
      } else if (e.code === "ArrowUp" || e.code === "KeyW") {
        e.preventDefault();
        scrollRef.current?.scrollBy({ top: -72 });
      } else if (e.code === "ArrowLeft" || e.code === "KeyA") {
        e.preventDefault();
        if (!e.repeat) jumpToSection(activeSection - 1);
      } else if (e.code === "ArrowRight" || e.code === "KeyD") {
        e.preventDefault();
        if (!e.repeat) jumpToSection(activeSection + 1);
      } else if (e.key >= "1" && e.key <= "5") {
        e.preventDefault();
        if (!e.repeat) jumpToSection(Number(e.key) - 1);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeSection, onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-background/90 p-4 backdrop-blur-sm"
      role="dialog"
      aria-label="Guia de Distribuição"
    >
      <div className="plate flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-lg">
        <div className="hazard-stripes h-2 shrink-0" />
        <div className="flex items-center justify-between gap-2 border-b border-border px-5 py-3">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-[0.25em] text-primary">
              Turno Caótico · Fase 2
            </div>
            <h2 className="font-display text-3xl font-black uppercase">Guia de Distribuição</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="btn-steel flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-bold"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Voltar
          </button>
        </div>
        <div ref={scrollRef} className="flex-1 overflow-y-auto p-5">
          <DistributionGuideContent activeSection={activeSection} onSelectSection={jumpToSection} />
        </div>
      </div>
    </div>
  );
}
