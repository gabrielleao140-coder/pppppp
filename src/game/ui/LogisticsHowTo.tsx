import { ArrowLeft, Play } from "lucide-react";
import { initAudio, play } from "../audio";
import { AGV_CAPACITIES, AGV_PRICES, AGV_SPEEDS } from "../fleet";
import { useUI } from "../store";
import { DistributionGuideContent } from "./DistributionGuide";
import { Button } from "@/components/ui/button";

const CONTENT = [
  null,
  {
    title: "Armazenagem e entrega",
    subtitle:
      "3 ondas crescentes no galpão: identifique produtos por cor, letra (A/B/C) e símbolo (▲/◆/●), respeite FEFO/LIFO e acelere os pedidos.",
    steps: [
      [
        "1 · Ondas e Fornecedor",
        "O turno tem 3 ondas (Aquecimento, Pico e Black Friday). A cada onda chegam caminhões de fornecedor ao Recebimento com tempo limitado: descarregue rápido antes da partida!",
      ],
      [
        "2 · Cor, Letra e Guia no Piso",
        "Lanterna = A ▲ Amarelo, Rádio = B ◆ Azul, Controle = C ● Verde. Ao carregar um palete, a seta no piso guia até a vaga certa e o destaque FEFO marca o lote mais antigo.",
      ],
      [
        "3 · Cooperação no Nível 2",
        "A paleteira abastece a base e a empilhadeira (garfo > 0,9 m com R/F no J1 ou Numpad8/5 · Roda · ]/[ no J2) ergue ao nível 2. Quando os dois colaboram no mesmo corredor ou carga, o time ganha bônus coop!",
      ],
      [
        "4 · Terminal de Distribuição e Carga Mista",
        "Na Expedição, abra o Terminal (E no J1 | Numpad2, L ou clique dir. no J2) para montar remessas com um ou vários produtos juntos (carga mista). Em 2P local, o J1 navega com W/S, A/D, 1–4, E e fecha com Q/⌫; aperte ? no painel para ver o guia completo.",
      ],
      [
        "5 · Semáforo, Frete Cheio e Embarque",
        "Compare o trânsito (tempo de viagem) com o prazo do pedido pelo semáforo (Verde/Amarelo/Vermelho). Preencher ≥75% da capacidade ativa Frete Cheio (−20% no custo da viagem); paletes no Embarque cortam −2 s e rendem +2 coins.",
      ],
      [
        "6 · AGVs nos Corredores e Óleo",
        "Além dos AGVs da Oficina Kaizen, AGVs autônomos patrulham os corredores do Porta-paletes: dê passagem! Poças de óleo ficam no piso até serem limpas com E (J1) ou Numpad2/L/clique dir. (J2) por 1,5 s (+5 coins).",
      ],
      [
        "7 · Correr a Pé e Fôlego",
        "A pé e sem paleteira, segure Shift Esq ou Q (J1), Numpad3 / Shift Dir / J (J2) ou B/RB no controle para correr a ×1,5 da velocidade normal. O fôlego dura 3 s correndo, recarrega em 4 s e só volta a correr ao atingir 25%. Correr perto dos AGVs nos corredores aumenta o risco de colisão!",
      ],
      [
        "8 · Frota AGV e Painel (C)",
        `Comprada na Oficina Kaizen após 3★ na Fase 1 (Nv.1 ${AGV_PRICES[1]} coins: 1 AGV · ${AGV_CAPACITIES[1]} palete a ${AGV_SPEEDS[1].toFixed(1).replace(".", ",")} m/s; Nv.2 ${AGV_PRICES[2]} coins: ${AGV_CAPACITIES[2]} paletes a ${AGV_SPEEDS[2].toFixed(1).replace(".", ",")} m/s; Nv.3 ${AGV_PRICES[3]} coins: 2 AGVs a ${AGV_SPEEDS[3].toFixed(1).replace(".", ",")} m/s). O AGV 1 leva do Recebimento à pré-armazenagem; você armazena na vaga certa para pontuar. No Nv.3, o AGV 2 leva paletes armazenados ao Embarque (−2 s e +2 coins). No Painel AGV (C), E / Numpad2 alterna a rota.`,
      ],
    ],
  },
] as const;

const PHASE2_CONTROLS: [string, string, string][] = [
  ["Mover", "W A S D", "Setas"],
  ["Olhar livre", "Z / X / T / G", "Mouse (ou , . I M)"],
  ["Centralizar câmera", "V", "Numpad 0 · Clique meio (ou N)"],
  ["Pegar / Soltar", "Espaço", "Numpad 1 · Clique esq. (ou K / Enter)"],
  ["Interagir / Limpar (segurar)", "E", "Numpad 2 · Clique dir. (ou L)"],
  ["Correr / Dash", "Shift Esq · Q", "Numpad 3 · Shift Dir (ou J)"],
  ["Garfo subir / descer", "R / F", "Numpad 8 / 5 · Roda (ou ] / [)"],
  ["Câmera cabine / 3ª", "C", "Numpad 7"],
  [
    "Terminal (nav / ok / guia)",
    "W/S · A/D · 1–4 · E · ? · Q/⌫",
    "Mouse · ↑↓←→ · N4/N6 · N1 · ? · N2/Esc",
  ],
];

export function LogisticsHowTo({ level }: { level: number }) {
  const start = useUI((s) => s.start);
  const close = useUI((s) => s.closeTutorial);
  const inGame = useUI((s) => s.screen !== "menu");
  const content = CONTENT[level] ?? CONTENT[1];
  if (!content) return null;
  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-background/95 backdrop-blur-sm">
      <div className="plate mx-auto my-6 max-w-3xl overflow-hidden rounded-lg">
        <div className="hazard-stripes h-2" />
        <div className="p-5 md:p-7">
          <div className="text-xs font-bold uppercase tracking-[0.3em] text-primary">
            Turno Caótico · referência rápida · Fase {level + 1}
          </div>
          <h2 className="mt-1 font-display text-5xl font-black uppercase">{content.title}</h2>
          <p className="mt-2 text-muted-foreground">{content.subtitle}</p>
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            {content.steps.map(([title, text]) => (
              <section key={title} className="rounded-md bg-background/60 p-4">
                <h3 className="font-display text-xl font-black uppercase text-primary">{title}</h3>
                <p className="mt-1 text-sm text-muted-foreground">{text}</p>
              </section>
            ))}
          </div>
          {level === 1 && (
            <>
              <div className="mt-5 rounded-md border border-border bg-background/60 p-4">
                <h3 className="mb-2 font-display text-xl font-black uppercase text-primary">
                  Guia do Sistema de Distribuição
                </h3>
                <DistributionGuideContent />
              </div>
              <div className="mt-5 overflow-x-auto rounded-md border border-border bg-background/60 p-4">
                <h3 className="font-display text-xl font-black uppercase text-primary">
                  Controles da Fase 2 · 2 jogadores no mesmo teclado
                </h3>
                <table className="mt-2 w-full text-left text-xs sm:text-sm">
                  <thead className="text-[11px] uppercase tracking-wider text-muted-foreground">
                    <tr>
                      <th className="px-2 py-1">Ação</th>
                      <th className="px-2 py-1 text-primary">Jogador 1 (teclado esq.)</th>
                      <th className="px-2 py-1 text-dock-azul">Jogador 2 (mouse + numpad)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {PHASE2_CONTROLS.map(([action, p1, p2]) => (
                      <tr key={action}>
                        <td className="px-2 py-1.5 font-semibold text-foreground">{action}</td>
                        <td className="px-2 py-1.5 text-muted-foreground">{p1}</td>
                        <td className="px-2 py-1.5 text-muted-foreground">{p2}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="mt-4 border-t border-border pt-3 text-sm">
                <strong>Câmera livre na empilhadeira e tela dividida:</strong> dentro da cabine você
                olha livremente até ±120° nos lados e −20°/+40° na vertical sem retorno automático;
                em 3ª pessoa, orbita 360° em volta do veículo. Em <b>1 jogador (ou online)</b>,
                mouse + teclado completos atuam juntos (<b>Z/X/T/G</b> ou mouse, <b>V</b>{" "}
                centraliza, <b>C</b> alterna cabine). Com <b>2 jogadores locais na Fase 2</b>, o
                Jogador 1 usa só o teclado esquerdo e o Jogador 2 assume Mouse + Setas + Numpad;
                controles usam analógico direito, <b>LB/L3</b> e <b>R3</b>. O primeiro clique no
                canvas trava o ponteiro sem disparar pegar; <b>Esc</b> pausa e libera o mouse.
              </div>
            </>
          )}
          <div className="mt-6 flex justify-end gap-2">
            <Button
              variant="outline"
              className="btn-steel"
              onClick={() => {
                play("click");
                close();
              }}
            >
              <ArrowLeft /> Voltar
            </Button>
            <Button
              className="btn-industrial"
              onClick={() => {
                initAudio();
                play("click");
                start();
              }}
            >
              <Play /> {inGame ? "Reiniciar turno" : "Iniciar turno"}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
