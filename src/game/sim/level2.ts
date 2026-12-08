import type { DifficultyMode } from "./difficulty";
import { scaleThresholds } from "./scoring";
import type { LevelDef } from "./types";
import { ZONES, warehouseGrid } from "./warehouseWorld";

/** Fase 2 — o estoque recebido da produção é armazenado, expedido e entregue. */
export const LEVEL_2: LevelDef = {
  id: "1-2",
  world: 1,
  name: "Rota do Almoxarifado",
  subtitle: "Armazenagem e Entrega",
  seed: 2026,
  duration: 300,
  stars: [630, 1120, 1540],
  mode: "warehouse",
  grid: warehouseGrid(),
  products: ["lanterna", "radio", "controle"],
  spawnSequence: [],
  playerSpawns: [
    { x: ZONES.recebimento.x0 + 2, z: ZONES.recebimento.z1 - 4 },
    { x: ZONES.recebimento.x0 + 4, z: ZONES.recebimento.z1 - 4 },
    { x: ZONES.recebimento.x0 + 2, z: ZONES.recebimento.z1 - 2 },
    { x: ZONES.recebimento.x0 + 4, z: ZONES.recebimento.z1 - 2 },
  ],
  forkliftRoute: [
    { x: ZONES.bloco.x0 + 5, z: ZONES.expedicao.z0 + 1 },
    { x: ZONES.portaPaletes.x0, z: ZONES.expedicao.z0 + 1 },
  ],
  outages: [],
  logistics: {
    modal: "rodoviario",
    coinMultiplier: 1.25,
    window: 8,
    transfer: 4,
    orderInterval: 16,
    oilInterval: 32,
  },
};

export function level2StarsFor(
  playerCount: number,
  mode: DifficultyMode = "auto",
): [number, number, number] {
  return scaleThresholds(LEVEL_2.stars, playerCount, mode);
}
