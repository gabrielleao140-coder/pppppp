import { T } from "./constants";
import type { WarehouseWave } from "./warehouse";

export type PlayerCount = 1 | 2 | 3 | 4;

export type DifficultyMode = "auto" | "facil" | "padrao" | "dificil";

export const DIFFICULTY_MODES: readonly DifficultyMode[] = ["auto", "facil", "padrao", "dificil"];

export const DIFFICULTY_MODE_LABELS: Record<DifficultyMode, string> = {
  auto: "Automática (por jogadores)",
  facil: "Mais fácil",
  padrao: "Padrão",
  dificil: "Mais difícil",
};

export const DIFFICULTY_MODE_SHORT: Record<DifficultyMode, string> = {
  auto: "Automática",
  facil: "Mais fácil",
  padrao: "Padrão",
  dificil: "Mais difícil",
};

export const DIFFICULTY_MODE_DESCRIPTIONS: Record<DifficultyMode, string> = {
  auto: "Ajusta automaticamente para 1–4 jogadores (com assistência para quem joga solo).",
  facil: "Folga extra de +20% nos prazos e intervalos e −20% em metas e penalidades.",
  padrao: "Mantém a curva padrão de 1–4 jogadores sem deslocamento extra.",
  dificil: "Pressão extra de +20% em metas e penalidades e −20% nos prazos e intervalos.",
};

export type DifficultyBadge = "Solo · Assistido" | "Dupla" | "Grupo · Desafio";

export interface DifficultyProfile {
  playerCount: PlayerCount;
  badge: DifficultyBadge;
  /** Multiplier for raw-material spawner intervals and supplier truck intervals. */
  spawnInterval: number;
  /** Multiplier for normal order deadlines and supplier truck unload windows. */
  orderTime: number;
  /** Multiplier for VIP order deadlines. */
  vipTime: number;
  /** Multiplier relative to the 2-player reference order interval. */
  orderInterval: number;
  /** Multiplier for maximum simultaneous orders (relative to 2p). */
  maxOrders: number;
  /** Multiplier for press warn/overtime windows before burning. */
  pressOvertime: number;
  /** Multiplier for score/coin penalties. */
  penaltyScale: number;
  /** Multiplier for oil timing and infractions between blackouts. */
  hazardInterval: number;
  /** Multiplier for star thresholds and main contract targets. */
  starScale: number;
}

const PROFILES: Record<PlayerCount, DifficultyProfile> = {
  1: {
    playerCount: 1,
    badge: "Solo · Assistido",
    spawnInterval: 1.35,
    orderTime: 1.3,
    vipTime: 1.3,
    orderInterval: 1.5,
    maxOrders: 0.75,
    pressOvertime: 1.5,
    penaltyScale: 0.7,
    hazardInterval: 1.5,
    starScale: 0.5,
  },
  2: {
    playerCount: 2,
    badge: "Dupla",
    spawnInterval: 1,
    orderTime: 1,
    vipTime: 1,
    orderInterval: 1,
    maxOrders: 1,
    pressOvertime: 1,
    penaltyScale: 1,
    hazardInterval: 1,
    starScale: 1,
  },
  3: {
    playerCount: 3,
    badge: "Grupo · Desafio",
    spawnInterval: 0.8,
    orderTime: 0.9,
    vipTime: 0.9,
    orderInterval: 0.8,
    maxOrders: 1.25,
    pressOvertime: 0.85,
    penaltyScale: 1.2,
    hazardInterval: 0.8,
    starScale: 1.3,
  },
  4: {
    playerCount: 4,
    badge: "Grupo · Desafio",
    spawnInterval: 0.65,
    orderTime: 0.8,
    vipTime: 0.8,
    orderInterval: 0.65,
    maxOrders: 1.5,
    pressOvertime: 0.75,
    penaltyScale: 1.4,
    hazardInterval: 0.6,
    starScale: 1.6,
  },
};

const MODE_SHIFT: Record<DifficultyMode, number> = {
  auto: 0,
  padrao: 0,
  facil: 0.2,
  dificil: -0.2,
};

/** 2-player reference divisor used in stepEvents so 2p preserves exact current pace. */
const REF_ORDER_DIVISOR = 1.5;

const round2 = (v: number) => Math.round(v * 100) / 100;

export function normalizeDifficultyMode(value: unknown): DifficultyMode {
  if (value === "facil" || value === "padrao" || value === "dificil" || value === "auto") {
    return value;
  }
  return "auto";
}

export function clampPlayerCount(playerCount: number): PlayerCount {
  const n = Math.round(playerCount);
  if (n <= 1) return 1;
  if (n === 2) return 2;
  if (n === 3) return 3;
  return 4;
}

export function difficultyFor(
  playerCount: number,
  mode: DifficultyMode = "auto",
): DifficultyProfile {
  const base = PROFILES[clampPlayerCount(playerCount)];
  const shift = MODE_SHIFT[normalizeDifficultyMode(mode)];
  if (shift === 0) return base;
  const ease = (v: number) => round2(Math.max(0.4, v + shift));
  const pressure = (v: number, floor: number) => round2(Math.max(floor, v - shift));
  return {
    playerCount: base.playerCount,
    badge: base.badge,
    spawnInterval: ease(base.spawnInterval),
    orderTime: ease(base.orderTime),
    vipTime: ease(base.vipTime),
    orderInterval: ease(base.orderInterval),
    maxOrders: pressure(base.maxOrders, 0.5),
    pressOvertime: ease(base.pressOvertime),
    penaltyScale: pressure(base.penaltyScale, 0.4),
    hazardInterval: ease(base.hazardInterval),
    starScale: pressure(base.starScale, 0.35),
  };
}

export function spawnIntervalFor(
  baseInterval: number,
  playerCount: number,
  mode: DifficultyMode = "auto",
): number {
  return baseInterval * difficultyFor(playerCount, mode).spawnInterval;
}

export function orderDeadlineFor(
  vip: boolean,
  playerCount: number,
  mode: DifficultyMode = "auto",
): number {
  const d = difficultyFor(playerCount, mode);
  return Math.round(vip ? T.VIP_TIME * d.vipTime : T.ORDER_TIME * d.orderTime);
}

export function orderIntervalFor(
  baseOrderInterval: number,
  playerCount: number,
  mode: DifficultyMode = "auto",
): number {
  return (baseOrderInterval / REF_ORDER_DIVISOR) * difficultyFor(playerCount, mode).orderInterval;
}

export function maxOrdersFor(playerCount: number, mode: DifficultyMode = "auto"): number {
  return Math.max(1, Math.round(T.MAX_ORDERS * difficultyFor(playerCount, mode).maxOrders));
}

export function pressLimitsFor(
  playerCount: number,
  mode: DifficultyMode = "auto",
): { warn: number; overtime: number } {
  const s = difficultyFor(playerCount, mode).pressOvertime;
  return {
    warn: Number((T.PRESS_WARN * s).toFixed(2)),
    overtime: Number((T.PRESS_OVERTIME * s).toFixed(2)),
  };
}

export function oilTimingFor(
  baseOilInterval: number,
  playerCount: number,
  mode: DifficultyMode = "auto",
): { first: number; interval: number } {
  const h = difficultyFor(playerCount, mode).hazardInterval;
  return {
    first: Number((T.OIL_FIRST * h).toFixed(2)),
    interval: Number((baseOilInterval * h).toFixed(2)),
  };
}

export function blackoutEveryFor(playerCount: number, mode: DifficultyMode = "auto"): number {
  return Math.max(2, Math.round(4 * difficultyFor(playerCount, mode).hazardInterval));
}

export function epiPenaltyFor(playerCount: number, mode: DifficultyMode = "auto"): number {
  return Math.max(1, Math.round(2 * difficultyFor(playerCount, mode).penaltyScale));
}

// ---------- Fase 2 (Armazenagem e Entrega) ----------

export function warehouseOrderIntervalFor(
  wave: 0 | WarehouseWave,
  playerCount: number,
  mode: DifficultyMode = "auto",
): number {
  const base = wave === 0 ? 2.5 : wave === 1 ? 15 : wave === 2 ? 11 : 8.5;
  return round2(base * difficultyFor(playerCount, mode).orderInterval);
}

export function warehouseMaxOrdersFor(
  wave: WarehouseWave,
  playerCount: number,
  mode: DifficultyMode = "auto",
): number {
  const base = wave === 1 ? 3 : wave === 2 ? 4 : 5;
  return Math.max(1, Math.round(base * difficultyFor(playerCount, mode).maxOrders));
}

const NORMAL_ORDER_DEADLINES: readonly [number, number, number, number, number, number] = [
  62, 78, 90, 100, 108, 115,
];
const VIP_ORDER_DEADLINES: readonly [number, number, number] = [44, 52, 58];

export function warehouseOrderDeadlineFor(
  opts: { vip: boolean; quantity: number; wave: WarehouseWave },
  playerCount: number,
  mode: DifficultyMode = "auto",
): number {
  const d = difficultyFor(playerCount, mode);
  const waveIdx = Math.max(0, opts.wave - 1);
  let base: number;
  if (opts.vip) {
    const idx = Math.max(
      0,
      Math.min(VIP_ORDER_DEADLINES.length - 1, Math.floor(opts.quantity) - 1),
    );
    base = VIP_ORDER_DEADLINES[idx]! - waveIdx * 6;
  } else {
    const idx = Math.max(
      0,
      Math.min(NORMAL_ORDER_DEADLINES.length - 1, Math.floor(opts.quantity) - 1),
    );
    const wavePenalty = idx === 0 ? 7 : 8;
    base = NORMAL_ORDER_DEADLINES[idx]! - waveIdx * wavePenalty;
  }
  const mult = opts.vip ? d.vipTime : d.orderTime;
  return Math.max(12, Math.round(base * mult));
}

export function warehouseCargoDeadlineFor(
  wave: 0 | WarehouseWave,
  playerCount: number,
  mode: DifficultyMode = "auto",
): number {
  const base = wave === 0 ? 82 : wave === 3 ? 68 : 78;
  return Math.max(20, Math.round(base * difficultyFor(playerCount, mode).orderTime));
}

export function supplierTruckIntervalFor(
  kind: "initial" | "unloaded" | "departed",
  wave: WarehouseWave,
  playerCount: number,
  mode: DifficultyMode = "auto",
): number {
  const base =
    kind === "initial"
      ? 6
      : kind === "unloaded"
        ? wave === 1
          ? 26
          : wave === 2
            ? 20
            : 16
        : wave === 1
          ? 24
          : wave === 2
            ? 18
            : 14;
  return round2(base * difficultyFor(playerCount, mode).spawnInterval);
}

export function supplierTruckWindowFor(
  wave: WarehouseWave,
  playerCount: number,
  mode: DifficultyMode = "auto",
): number {
  const base = wave === 1 ? 55 : wave === 2 ? 48 : 42;
  return round2(base * difficultyFor(playerCount, mode).orderTime);
}

export function supplierTruckPalletsFor(
  wave: WarehouseWave,
  playerCount: number,
  mode: DifficultyMode = "auto",
): number {
  const base = wave === 1 ? 3 : wave === 2 ? 4 : 5;
  return Math.max(2, Math.round(base * difficultyFor(playerCount, mode).maxOrders));
}

const AISLE_COUNT_BY_PLAYERS: Record<PlayerCount, readonly [number, number, number]> = {
  1: [1, 1, 2],
  2: [1, 2, 3],
  3: [2, 2, 3],
  4: [2, 3, 3],
};

const AISLE_SPEED_MULT: Record<PlayerCount, number> = {
  1: 0.85,
  2: 1,
  3: 1.1,
  4: 1.2,
};

export function aisleAgvSpecFor(
  wave: WarehouseWave,
  playerCount: number,
  mode: DifficultyMode = "auto",
): { activeCount: number; speed: number } {
  const clamped = clampPlayerCount(playerCount);
  const normMode = normalizeDifficultyMode(mode);
  const activeCount = AISLE_COUNT_BY_PLAYERS[clamped][wave - 1] ?? 1;
  const baseSpeed = wave === 1 ? 2.1 : wave === 2 ? 2.5 : 2.9;
  const modeFactor = normMode === "facil" ? -0.1 : normMode === "dificil" ? 0.1 : 0;
  const mult = Math.max(0.7, AISLE_SPEED_MULT[clamped] + modeFactor);
  return {
    activeCount,
    speed: round2(baseSpeed * mult),
  };
}

export function warehousePenaltiesFor(
  playerCount: number,
  mode: DifficultyMode = "auto",
): {
  delayedCoinNormal: number;
  delayedCoinVip: number;
  delayedPointsFactor: number;
  orderExpired: number;
  vehicleInfraction: number;
  truckMissedPallet: number;
  aisleAgvHit: number;
} {
  const s = difficultyFor(playerCount, mode).penaltyScale;
  return {
    delayedCoinNormal: Math.max(1, Math.round(8 * s)),
    delayedCoinVip: Math.max(1, Math.round(12 * s)),
    delayedPointsFactor: round2(Math.max(0.45, Math.min(0.75, 1 - 0.4 * s))),
    orderExpired: Math.max(1, Math.round(8 * s)),
    vehicleInfraction: Math.max(1, Math.round(6 * s)),
    truckMissedPallet: Math.max(1, Math.round(4 * s)),
    aisleAgvHit: Math.max(1, Math.round(5 * s)),
  };
}

export interface SoloAssistProfile {
  active: boolean;
  forkliftMaxSpeed: number;
  forkliftAccel: number;
  forkliftSpeedLimit: number;
  forkliftLiftSpeed: number;
  forkliftPickRadius: number;
  jackSpeedFactor: number;
  jackPickRadius: number;
  blocoStoreRadius: number;
  rackStoreRadius: number;
  agvSpeedMult: number;
  agvWaitMult: number;
}

const SOLO_ASSIST: SoloAssistProfile = {
  active: true,
  forkliftMaxSpeed: 5.9,
  forkliftAccel: 5.75,
  forkliftSpeedLimit: 5.4,
  forkliftLiftSpeed: 1.05,
  forkliftPickRadius: 1.45,
  jackSpeedFactor: 0.8,
  jackPickRadius: 1.4,
  blocoStoreRadius: 1.35,
  rackStoreRadius: 1.45,
  agvSpeedMult: 1.15,
  agvWaitMult: 0.75,
};

const NO_SOLO_ASSIST: SoloAssistProfile = {
  active: false,
  forkliftMaxSpeed: 5.2,
  forkliftAccel: 5,
  forkliftSpeedLimit: 4.7,
  forkliftLiftSpeed: 0.85,
  forkliftPickRadius: 1.25,
  jackSpeedFactor: 0.68,
  jackPickRadius: 1.2,
  blocoStoreRadius: 1.15,
  rackStoreRadius: 1.25,
  agvSpeedMult: 1,
  agvWaitMult: 1,
};

export function soloAssistFor(playerCount: number): SoloAssistProfile {
  return clampPlayerCount(playerCount) === 1 ? SOLO_ASSIST : NO_SOLO_ASSIST;
}

export function difficultySummary(
  playerCount: number,
  mode: DifficultyMode = "auto",
): {
  badge: DifficultyBadge;
  mode: DifficultyMode;
  modeLabel: string;
  soloAssist: boolean;
  playerCount: PlayerCount;
  starScaleText: string;
  maxOrders: number;
  pressOvertime: number;
  orderTime: number;
  penaltyText: string;
  blackoutEvery: number;
} {
  const normMode = normalizeDifficultyMode(mode);
  const d = difficultyFor(playerCount, normMode);
  const press = pressLimitsFor(d.playerCount, normMode);
  return {
    badge: d.badge,
    mode: normMode,
    modeLabel: DIFFICULTY_MODE_SHORT[normMode],
    soloAssist: d.playerCount === 1,
    playerCount: d.playerCount,
    starScaleText: `${d.starScale.toFixed(d.starScale % 1 === 0 ? 1 : 2).replace(/\.0$/, "")}×`,
    maxOrders: maxOrdersFor(d.playerCount, normMode),
    pressOvertime: press.overtime,
    orderTime: orderDeadlineFor(false, d.playerCount, normMode),
    penaltyText: `${Math.round(d.penaltyScale * 100)}%`,
    blackoutEvery: blackoutEveryFor(d.playerCount, normMode),
  };
}
