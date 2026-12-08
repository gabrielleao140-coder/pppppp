import { useEffect, useRef } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Bot,
  Compass,
  Lightbulb,
  Route,
  ShieldAlert,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { initAudio, play } from "../audio";
import { AGV_CAPACITIES, AGV_COUNT, AGV_PRICES, AGV_SPEEDS } from "../fleet";
import { AGV_ROUTE_OPTIONS } from "../sim/warehouseWorld";

function fmtDecimal(value: number): string {
  return value.toFixed(2).replace(/0$/, "").replace(".", ",");
}

function fmtSpeed(value: number): string {
  return value.toFixed(1).replace(".", ",");
}

const TIPS: readonly [string, string][] = [
  ["Comece pela Rota 1", "A Via Bloco tem risco baixo e garante fluxo estável no início."],
  [
    "Suba ao nível 2 cedo",
    "Dobra a capacidade para 2 paletes por viagem (5,0 m/s) até a pré-armazenagem.",
  ],
  [
    "Esvazie a pré-armazenagem",
    "Cada setor tem 3 vagas na entrada; se encherem, o AGV espera você armazenar para continuar.",
  ],
  [
    "Dê passagem aos corredores",
    "Não confunda sua frota com os AGVs de corredor; evite correr colado neles.",
  ],
];

export interface AgvHelpPanelProps {
  agvLevel: number;
  unlocked: boolean;
  onClose: () => void;
}

export function AgvHelpPanel({ agvLevel, unlocked, onClose }: AgvHelpPanelProps) {
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeBtnRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        play("click");
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const handleClose = () => {
    initAudio();
    play("click");
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 overflow-y-auto bg-background/95 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="agv-help-title"
    >
      <div className="mx-auto max-w-4xl px-4 py-6 md:py-10">
        <div className="plate overflow-hidden rounded-lg">
          <div className="hazard-stripes h-2" />
          <div className="p-5 md:p-7">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
              <div>
                <div className="text-xs font-bold uppercase tracking-[0.3em] text-primary">
                  Turno Caótico · Oficina Kaizen · Frota
                </div>
                <h2
                  id="agv-help-title"
                  className="mt-1 flex items-center gap-2 font-display text-4xl font-black uppercase leading-none md:text-5xl"
                >
                  <Bot className="h-8 w-8 shrink-0 text-primary md:h-10 md:w-10" />
                  Como funciona o AGV
                </h2>
              </div>
              <span className="rounded border border-border bg-background/70 px-3 py-1 text-xs font-bold uppercase tracking-wide text-primary">
                {agvLevel > 0
                  ? `Frota atual: Nível ${agvLevel}/3`
                  : unlocked
                    ? "Liberado para compra"
                    : "Libera com 3★ na Fase 1"}
              </span>
            </div>

            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <section className="rounded-md bg-background/60 p-4">
                <h3 className="flex items-center gap-1.5 font-display text-lg font-black uppercase text-primary">
                  <Bot className="h-4 w-4" /> O que é a frota AGV
                </h3>
                <p className="mt-1 text-sm text-muted-foreground">
                  Frota de robôs autônomos comprada na Oficina Kaizen que transporta paletes do
                  Recebimento à pré-armazenagem na Fase 2. Liberação ao conquistar{" "}
                  <strong className="text-foreground">3 estrelas na Fase 1</strong>.
                </p>
              </section>
              <section className="rounded-md border border-destructive/40 bg-background/60 p-4">
                <h3 className="flex items-center gap-1.5 font-display text-lg font-black uppercase text-destructive">
                  <ShieldAlert className="h-4 w-4" /> Não confundir com AGVs de corredor
                </h3>
                <p className="mt-1 text-sm text-muted-foreground">
                  Os AGVs de corredor patrulham o Porta-paletes e causam penalidade se o jogador
                  encostar. Correr aumenta o raio de colisão de{" "}
                  <strong className="text-foreground">0,72</strong> para{" "}
                  <strong className="text-foreground">1,15</strong>.
                </p>
              </section>
            </div>

            <section className="mt-5 border-t border-border pt-4">
              <h3 className="font-display text-2xl font-black uppercase text-primary">
                Níveis, preços e capacidade
              </h3>
              <div className="mt-3 grid gap-3 sm:grid-cols-3">
                {([1, 2, 3] as const).map((lvl) => {
                  const count = AGV_COUNT[lvl];
                  const cap = AGV_CAPACITIES[lvl];
                  const speed = AGV_SPEEDS[lvl];
                  const price = AGV_PRICES[lvl];
                  const active = agvLevel === lvl;
                  return (
                    <div
                      key={lvl}
                      className={`rounded-md border p-3.5 ${
                        active
                          ? "border-primary bg-primary/10"
                          : "border-border/70 bg-background/60"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display text-xl font-black uppercase text-foreground">
                          Nível {lvl}
                        </span>
                        <span className="tabular rounded bg-primary/20 px-2 py-0.5 text-xs font-black text-primary">
                          {price} coins
                        </span>
                      </div>
                      <ul className="mt-2 space-y-1 text-sm text-muted-foreground">
                        <li>
                          {count} {count === 1 ? "AGV" : "AGVs"}
                        </li>
                        <li>
                          {cap} {cap === 1 ? "carga" : "cargas"} por viagem
                        </li>
                        <li className="tabular font-semibold text-foreground">
                          {fmtSpeed(speed)} m/s base
                        </li>
                      </ul>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="mt-5 grid gap-3 border-t border-border pt-4 sm:grid-cols-2">
              <div className="rounded-md bg-background/60 p-4">
                <h3 className="font-display text-lg font-black uppercase text-primary">
                  AGV 1 · Transporte à pré-armazenagem
                </h3>
                <p className="mt-1 text-sm text-muted-foreground">
                  Leva paletes do Recebimento até a pré-armazenagem (3 vagas na entrada de Bloco e
                  Porta-paletes), sem pontuar. Só o jogador conclui a armazenagem na vaga certa para
                  ganhar pontos, coins e cooperação (+30).
                </p>
              </div>
              <div className="rounded-md bg-background/60 p-4">
                <h3 className="font-display text-lg font-black uppercase text-primary">
                  AGV 2 (só nível 3) · Embarque do Terminal
                </h3>
                <p className="mt-1 text-sm text-muted-foreground">
                  Leva paletes já armazenados ao Embarque do Terminal (4 vagas), priorizando pedidos
                  ativos e FEFO, sem pontos de armazenagem. Ao expedir dali dá{" "}
                  <strong className="text-foreground">−2 s de trânsito</strong> (mínimo 3 s) e{" "}
                  <strong className="text-foreground">+2 coins</strong>.
                </p>
              </div>
            </section>

            <section className="mt-5 border-t border-border pt-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="flex items-center gap-1.5 font-display text-2xl font-black uppercase text-primary">
                  <Compass className="h-5 w-5" /> Painel AGV (&ldquo;C&rdquo;) e Rotas
                </h3>
                <span className="text-xs text-muted-foreground">
                  No canto do galpão · a ~2 m, use a tecla de interação para alternar
                </span>
              </div>
              <div className="mt-3 grid gap-3 sm:grid-cols-3">
                {AGV_ROUTE_OPTIONS.map((route, idx) => (
                  <div
                    key={route.id}
                    className="rounded-md border border-border/70 bg-background/60 p-3.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1 font-display text-base font-black uppercase text-foreground">
                        <Route className="h-4 w-4 text-primary" /> Rota {idx + 1}
                      </span>
                      <span className="tabular rounded bg-secondary px-1.5 py-0.5 text-xs font-bold text-primary">
                        ×{fmtDecimal(route.speedMult)}
                      </span>
                    </div>
                    <div className="mt-1 font-semibold text-foreground">{route.name}</div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Risco {route.risk} · prefere{" "}
                      <strong className="text-foreground">
                        {route.preferredSector === "bloco" ? "Bloco" : "Porta-paletes"}
                      </strong>
                    </p>
                  </div>
                ))}
              </div>
              <p className="mt-2.5 text-xs text-muted-foreground">
                Velocidade final = base do nível × multiplicador da rota; no modo solo,{" "}
                <strong className="text-foreground">×1,15</strong>.
              </p>
            </section>

            <section className="mt-5 border-t border-border pt-4">
              <h3 className="flex items-center gap-1.5 font-display text-xl font-black uppercase text-primary">
                <Lightbulb className="h-4 w-4" /> Dicas de operação
              </h3>
              <ul className="mt-2 grid gap-2 sm:grid-cols-2">
                {TIPS.map(([title, text]) => (
                  <li key={title} className="flex gap-2 rounded-md bg-background/60 p-3">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                    <div className="text-sm">
                      <strong className="text-foreground">{title}:</strong>{" "}
                      <span className="text-muted-foreground">{text}</span>
                    </div>
                  </li>
                ))}
              </ul>
            </section>

            <div className="mt-6 flex items-center justify-between gap-3 border-t border-border pt-4">
              <span className="text-xs text-muted-foreground">Esc fecha este painel</span>
              <Button
                ref={closeBtnRef}
                type="button"
                variant="outline"
                className="btn-steel"
                onClick={handleClose}
              >
                <ArrowLeft /> Voltar
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
