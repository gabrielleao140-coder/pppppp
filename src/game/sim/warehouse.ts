import { AGV_CAPACITIES, AGV_COUNT, AGV_SPEEDS } from "../fleet";
import {
  soloAssistFor,
  supplierTruckIntervalFor,
  supplierTruckWindowFor,
  warehouseOrderIntervalFor,
  warehousePenaltiesFor,
} from "./difficulty";
import { notice } from "./evolution";
import type { Game } from "./game";
import { PRODUCT_BLOCK_LETTER, PRODUCT_LABEL, PRODUCTS } from "./items";
import {
  MODAL_LABEL,
  MODAL_ORDER,
  MODAL_SPECS,
  canWithdrawFromSlot,
  type LogisticsCargo,
  type LogisticsState,
  type StorageSlot,
} from "./logistics";
import {
  normalizeTerminalDispatch,
  type DispatchLine,
  type Player,
  type PlayerInput,
  type ProductKind,
  type TerminalPreviewSnapshot,
  type TransportModal,
} from "./types";
import {
  AGV_CONTROL,
  AGV_ROUTE_OPTIONS,
  AISLE_AGV_ROUTES,
  MODAL_STATIONS,
  PRE_STORAGE,
  TERMINAL_POINT,
  TERMINAL_STAGING,
  ZONES,
  clampAgvRoute,
  interactionKey,
  type AgvPoint,
  type AgvRouteId,
  type AgvRouteOption,
  type PreStorageSector,
  type ZoneId,
} from "./warehouseWorld";

export type WarehouseWave = 1 | 2 | 3;
export const WAVE_NAMES: Record<WarehouseWave, string> = {
  1: "Aquecimento",
  2: "Pico",
  3: "Black Friday",
};
export function waveForTime(time: number): WarehouseWave {
  if (time < 100) return 1;
  if (time < 200) return 2;
  return 3;
}
export function expeditionComboMultiplier(streak: number): number {
  if (streak <= 1) return 1;
  return Math.min(1 + 0.25 * (streak - 1), 2.5);
}

export interface SupplierTruckState {
  id: number;
  active: boolean;
  wave: WarehouseWave;
  timeLeft: number;
  totalTime: number;
  totalPallets: number;
  unloaded: number;
  cargoIds: number[];
  nextArriveIn: number;
}

export interface WarehouseOrder {
  id: number;
  product: ProductKind;
  quantity: number;
  fulfilled: number;
  timeLeft: number;
  total: number;
  vip: boolean;
  wave: WarehouseWave;
  value?: number;
  modal?: TransportModal;
}

export interface ShipmentUnit {
  orderId: number;
  cargoId: number;
  product: ProductKind;
  vip: boolean;
  value: number;
  basePoints: number;
  deadlineLeft: number;
}

export interface ModalShipment {
  id: number;
  modal: TransportModal;
  product: ProductKind | "misto";
  products: Partial<Record<ProductKind, number>>;
  quantity: number;
  capacity: number;
  fullLoad: boolean;
  owner: number;
  units: ShipmentUnit[];
  cargoIds: number[];
  totalValue: number;
  tripCost: number;
  stagedBonusCoins: number;
  timeLeft: number;
  totalTime: number;
  delayed: boolean;
  delayExtra: number;
  fromX: number;
  fromZ: number;
  toX: number;
  toZ: number;
}

export function formatShipmentCargoLabel(sh: {
  product: ProductKind | "misto";
  products?: Partial<Record<ProductKind, number>>;
  quantity: number;
}): string {
  if (sh.product !== "misto") {
    return `${sh.quantity}× ${PRODUCT_LABEL[sh.product]}`;
  }
  const parts = PRODUCTS.filter((p) => (sh.products?.[p] ?? 0) > 0).map(
    (p) => `${sh.products![p]}${PRODUCT_BLOCK_LETTER[p]}`,
  );
  return parts.length > 0 ? parts.join(" + ") : `${sh.quantity}× Misto`;
}

export interface ModalDispatchStats {
  onTime: number;
  delayed: number;
  netCoins: number;
  penalties: number;
}

export interface TerminalDispatchEstimate {
  modal: TransportModal;
  quantity: number;
  trips: number;
  tripLoads: number[];
  tripFullLoads: boolean[];
  tripCosts: number[];
  tripCost: number;
  totalCost: number;
  costPerUnit: number;
  fullLoadTrips: number;
  hasFullLoad: boolean;
  emptyLastTripWarning: string | null;
  transitTime: number;
  worstCaseEta: number;
  delayRisk: number;
  delayExtra: number;
  capacity: number;
  stagedBonusTime: number;
  stagedBonusCoins: number;
  estimatedGrossCoins: number;
  estimatedNetCoins: number;
  status: "ok" | "risk" | "late";
}

export interface FlashObjective {
  id: number;
  kind: "ship_product" | "store_level2" | "unload_truck";
  title: string;
  product?: ProductKind;
  current: number;
  target: number;
  timeLeft: number;
  total: number;
  bonusScore: number;
  bonusCoins: number;
}

export interface AisleAgv {
  x: number;
  z: number;
  heading: number;
  waypoint: number;
  pauseT: number;
  stopped: boolean;
  active: boolean;
  lastHit: number[];
}

export interface AgvCargoTarget {
  cargoId: number;
  slotIdx: number;
  preStorageSector?: PreStorageSector;
  preStorageSlotIdx?: number;
  stagingSlotIdx?: number;
  dropPoint: AgvPoint;
}

export interface AGV {
  x: number;
  z: number;
  heading: number;
  waypoint: number;
  waiting: number;
  stopped: boolean;
  cargo: number[];
  owner: number;
  completed: number;
  mode: "idle" | "to_pickup" | "to_drop" | "returning";
  role: "store" | "stage";
  pickupCargoId: number;
  pickupPoint: AgvPoint | null;
  path: AgvPoint[];
  targets: AgvCargoTarget[];
}

export interface WarehouseRun {
  delivered: number;
  agvLevel: number;
  agvRoute: AgvRouteId;
  agvs: AGV[];
  agvSoundIn: number;
  wave: WarehouseWave;
  waveBannerT: number;
  expeditionCombo: number;
  maxExpeditionCombo: number;
  coopCount: number;
  coopActive: boolean;
  supplierTruck: SupplierTruckState;
  warehouseOrders: WarehouseOrder[];
  nextWarehouseOrderId: number;
  nextWarehouseOrderIn: number;
  flashObjective: FlashObjective | null;
  nextFlashId: number;
  nextFlashIn: number;
  aisleAgvs: AisleAgv[];
  selectedModal: TransportModal;
  activeShipments: ModalShipment[];
  nextShipmentId: number;
  modalStats: ModalDispatchStats;
  terminalUsers: boolean[];
  terminalPreviewByPlayer: (TerminalPreviewSnapshot | null)[];
  lastDispatchAdvice: { player: number; text: string; timeLeft: number } | null;
}

const near = (ax: number, az: number, bx: number, bz: number, r: number) =>
  Math.hypot(ax - bx, az - bz) <= r;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

function createAgvUnit(index: number, route: AgvRouteOption): AGV {
  const offsetX = index === 0 ? 0 : -1.6;
  return {
    x: route.pickup.x + offsetX,
    z: route.pickup.z,
    heading: Math.PI / 2,
    waypoint: 0,
    waiting: index === 0 ? 0.25 : 0.65,
    stopped: true,
    cargo: [],
    owner: 0,
    completed: 0,
    mode: "idle",
    role: index === 1 ? "stage" : "store",
    pickupCargoId: -1,
    pickupPoint: null,
    path: [],
    targets: [],
  };
}

export function orderCargoValue(order: Pick<WarehouseOrder, "vip" | "quantity" | "value">): number {
  if (typeof order.value === "number" && Number.isFinite(order.value)) return order.value;
  const qty = Math.max(1, Math.floor(order.quantity));
  return order.vip ? 42 + (qty - 1) * 34 : 28 + (qty - 1) * 24;
}

export function createWarehouseRun(g: Game): WarehouseRun {
  const defaultRoute = AGV_ROUTE_OPTIONS[0];
  return {
    delivered: 0,
    agvLevel: 0,
    agvRoute: 0,
    agvs: [createAgvUnit(0, defaultRoute), createAgvUnit(1, defaultRoute)],
    agvSoundIn: 0,
    wave: 1,
    waveBannerT: 4.5,
    expeditionCombo: 0,
    maxExpeditionCombo: 0,
    coopCount: 0,
    coopActive: false,
    supplierTruck: {
      id: 0,
      active: false,
      wave: 1,
      timeLeft: 0,
      totalTime: supplierTruckWindowFor(1, g.players.length, g.difficultyMode),
      totalPallets: 0,
      unloaded: 0,
      cargoIds: [],
      nextArriveIn: supplierTruckIntervalFor("initial", 1, g.players.length, g.difficultyMode),
    },
    warehouseOrders: [],
    nextWarehouseOrderId: 1,
    nextWarehouseOrderIn: warehouseOrderIntervalFor(0, g.players.length, g.difficultyMode),
    flashObjective: null,
    nextFlashId: 1,
    nextFlashIn: 11,
    aisleAgvs: AISLE_AGV_ROUTES.map((route, i) => ({
      x: route[0]?.x ?? 11,
      z: route[0]?.z ?? 16.5,
      heading: i === 0 ? Math.PI / 2 : 0,
      waypoint: 1,
      pauseT: 0,
      stopped: i > 0,
      active: i === 0,
      lastHit: g.players.map(() => -99),
    })),
    selectedModal: "rodoviario",
    activeShipments: [],
    nextShipmentId: 1,
    modalStats: { onTime: 0, delayed: 0, netCoins: 0, penalties: 0 },
    terminalUsers: g.players.map(() => false),
    terminalPreviewByPlayer: g.players.map(() => null),
    lastDispatchAdvice: null,
  };
}

export function selectWarehouseModal(g: Game, modal: TransportModal): boolean {
  if (!MODAL_ORDER.includes(modal)) return false;
  const d = g.logistics.delivery;
  if (d.selectedModal === modal) return false;
  d.selectedModal = modal;
  return true;
}

export function isFullLoadTrip(load: number, capacity: number): boolean {
  if (capacity <= 0 || load <= 0) return false;
  return load * 4 >= capacity * 3;
}

export function fullLoadTripCost(baseCost: number): number {
  return Math.round(baseCost * 0.8);
}

export function estimateTerminalDispatch(
  modal: TransportModal,
  quantityOrLines: number | DispatchLine[],
  deadlineLeft: number | null,
  estimatedGrossCoins: number,
  stagedAvailable = 0,
): TerminalDispatchEstimate {
  const spec = MODAL_SPECS[modal];
  const rawQty =
    typeof quantityOrLines === "number"
      ? quantityOrLines
      : quantityOrLines.reduce((sum, l) => sum + Math.max(0, Math.floor(l.quantity)), 0);
  const qty = Math.max(1, Math.floor(rawQty));
  const trips = Math.max(1, Math.ceil(qty / spec.capacity));

  const tripLoads: number[] = [];
  const tripFullLoads: boolean[] = [];
  const tripCosts: number[] = [];
  let remaining = qty;
  let totalCost = 0;
  let fullLoadTrips = 0;
  const discountedCost = fullLoadTripCost(spec.cost);

  for (let t = 0; t < trips; t++) {
    const load = Math.min(spec.capacity, remaining);
    remaining -= load;
    const full = isFullLoadTrip(load, spec.capacity);
    const cost = full ? discountedCost : spec.cost;
    tripLoads.push(load);
    tripFullLoads.push(full);
    tripCosts.push(cost);
    totalCost += cost;
    if (full) fullLoadTrips++;
  }

  const lastLoad = tripLoads[tripLoads.length - 1] ?? 0;
  let emptyLastTripWarning: string | null = null;
  if (trips > 1 && lastLoad * 2 < spec.capacity) {
    emptyLastTripWarning = `Última viagem muito vazia (${lastLoad}/${spec.capacity}): reduza itens ou troque o modal`;
  } else if (trips === 1 && spec.capacity >= 5 && lastLoad * 5 < spec.capacity * 2) {
    emptyLastTripWarning = `Ocupação baixa (${lastLoad}/${spec.capacity}): modal menor pode sair mais barato`;
  }

  const stagedUsed = Math.min(qty, Math.max(0, Math.floor(stagedAvailable)));
  const stagedBonusTime = stagedUsed > 0 ? 2 : 0;
  const stagedBonusCoins = stagedUsed * 2;
  const transitTime = Math.max(3, spec.transitTime - stagedBonusTime);
  const worstCaseEta = transitTime + spec.delayExtra;
  const status: TerminalDispatchEstimate["status"] =
    deadlineLeft === null
      ? "ok"
      : transitTime > deadlineLeft
        ? "late"
        : worstCaseEta > deadlineLeft
          ? "risk"
          : "ok";
  return {
    modal,
    quantity: qty,
    trips,
    tripLoads,
    tripFullLoads,
    tripCosts,
    tripCost: tripCosts[0] ?? spec.cost,
    totalCost,
    costPerUnit: Math.round((totalCost / qty) * 10) / 10,
    fullLoadTrips,
    hasFullLoad: fullLoadTrips > 0,
    emptyLastTripWarning,
    transitTime,
    worstCaseEta,
    delayRisk: spec.delayRisk,
    delayExtra: spec.delayExtra,
    capacity: spec.capacity,
    stagedBonusTime,
    stagedBonusCoins,
    estimatedGrossCoins,
    estimatedNetCoins: estimatedGrossCoins + stagedBonusCoins - totalCost,
    status,
  };
}

function completeFlashObjectiveLocal(g: Game) {
  const d = g.logistics.delivery;
  const f = d.flashObjective;
  if (!f || f.current < f.target) return;
  const mult = g.level.logistics?.coinMultiplier ?? 1;
  const coins = Math.max(1, Math.round(f.bonusCoins * mult));
  g.score += f.bonusScore;
  g.extra.coins += coins;
  g.extra.early++;
  notice(g, `Objetivo Relâmpago concluído! +${coins} coins`, ZONES.bloco.x0 + 4, 16, true);
  g.events.push({ type: "logistics", good: true });
  d.flashObjective = null;
  d.nextFlashIn = 18;
}

export interface DispatchResult {
  ok: boolean;
  reason?: string;
  dispatched: number;
  trips: number;
  totalCost: number;
  fullLoadTrips?: number;
}

/** Expede cargas reais armazenadas (um produto ou despacho misto) a partir do Terminal de Distribuição. */
export function dispatchFromTerminal(
  g: Game,
  playerId: number,
  lines: DispatchLine[],
  modal: TransportModal,
): DispatchResult;
export function dispatchFromTerminal(
  g: Game,
  playerId: number,
  product: ProductKind,
  requestedQuantity: number,
  modal: TransportModal,
): DispatchResult;
export function dispatchFromTerminal(
  g: Game,
  playerId: number,
  linesOrProduct: DispatchLine[] | ProductKind,
  modalOrQuantity: TransportModal | number,
  maybeModal?: TransportModal,
): DispatchResult {
  const normalized = Array.isArray(linesOrProduct)
    ? normalizeTerminalDispatch({
        lines: linesOrProduct,
        modal: modalOrQuantity as TransportModal,
      })
    : normalizeTerminalDispatch({
        product: linesOrProduct,
        quantity: Number(modalOrQuantity),
        modal: maybeModal as TransportModal,
      });
  const { lines, modal } = normalized;

  if (g.level.mode !== "warehouse") {
    return { ok: false, reason: "Terminal indisponível", dispatched: 0, trips: 0, totalCost: 0 };
  }
  if (!MODAL_ORDER.includes(modal)) {
    return { ok: false, reason: "Modal inválido", dispatched: 0, trips: 0, totalCost: 0 };
  }
  if (lines.length === 0) {
    return {
      ok: false,
      reason: "Selecione ao menos 1 palete para expedir",
      dispatched: 0,
      trips: 0,
      totalCost: 0,
    };
  }

  const s = g.logistics;
  const d = s.delivery;
  const spec = MODAL_SPECS[modal];
  const station = MODAL_STATIONS[modal];
  d.selectedModal = modal;

  // Seleciona por produto: embarque (AGV 2) primeiro, depois FEFO em Bloco/Porta-paletes.
  const chosenMeta: { cargo: LogisticsCargo; wasStaged: boolean }[] = [];
  const chosenByProduct = new Map<ProductKind, number>();
  let stagedCount = 0;

  for (const line of lines) {
    const stagedCandidates = s.cargo
      .filter(
        (c) =>
          !c.holder && c.size === "palete" && c.product === line.product && c.status === "embarque",
      )
      .sort((a, b) => a.deadline - b.deadline || a.id - b.id);

    const storedCandidates = s.cargo
      .filter(
        (c) =>
          !c.holder &&
          c.size === "palete" &&
          c.product === line.product &&
          c.status === "armazenado" &&
          c.slot >= 0,
      )
      .sort((a, b) => a.deadline - b.deadline || a.id - b.id);

    const pool = [...stagedCandidates, ...storedCandidates];
    const take = Math.min(line.quantity, pool.length);
    if (take <= 0) continue;

    chosenByProduct.set(line.product, (chosenByProduct.get(line.product) ?? 0) + take);
    for (let idx = 0; idx < take; idx++) {
      const c = pool[idx]!;
      const wasStaged = c.status === "embarque";
      if (wasStaged) stagedCount++;
      if (c.slot >= 0) {
        const slot = s.slots[c.slot];
        if (slot && slot.cargo === c.id) slot.cargo = -1;
        c.slot = -1;
      }
      c.holder = null;
      c.stagingSlot = -1;
      c.modal = modal;
      c.status = "em_transito";
      c.cooldown = 0;
      c.x = TERMINAL_STAGING.x;
      c.z = TERMINAL_STAGING.z;
      c.y = 0.35;
      chosenMeta.push({ cargo: c, wasStaged });
    }
  }

  const qty = chosenMeta.length;
  if (qty <= 0) {
    const reason =
      lines.length === 1
        ? `Sem estoque armazenado de ${PRODUCT_LABEL[lines[0]!.product]}`
        : "Sem estoque armazenado para os produtos selecionados";
    notice(g, reason, TERMINAL_POINT.x, TERMINAL_POINT.z, false);
    return {
      ok: false,
      reason,
      dispatched: 0,
      trips: 0,
      totalCost: 0,
    };
  }

  // Vincula cada unidade expedida aos pedidos ativos do seu produto (VIP primeiro, menor prazo primeiro).
  const allUnits: { unit: ShipmentUnit; wasStaged: boolean }[] = [];
  for (const { cargo, wasStaged } of chosenMeta) {
    const matchingOrder = d.warehouseOrders
      .filter((o) => o.product === cargo.product && o.fulfilled < o.quantity)
      .sort((a, b) => (b.vip ? 1 : 0) - (a.vip ? 1 : 0) || a.timeLeft - b.timeLeft)[0];

    if (matchingOrder) {
      matchingOrder.fulfilled++;
      matchingOrder.modal = modal;
      const totalVal = orderCargoValue(matchingOrder);
      const unitVal = Math.max(1, Math.round(totalVal / Math.max(1, matchingOrder.quantity)));
      allUnits.push({
        wasStaged,
        unit: {
          orderId: matchingOrder.id,
          cargoId: cargo.id,
          product: cargo.product,
          vip: matchingOrder.vip,
          value: unitVal,
          basePoints: matchingOrder.vip ? 45 : 30,
          deadlineLeft: Math.max(0, matchingOrder.timeLeft),
        },
      });
      if (matchingOrder.fulfilled >= matchingOrder.quantity) {
        const idx = d.warehouseOrders.indexOf(matchingOrder);
        if (idx >= 0) d.warehouseOrders.splice(idx, 1);
      }
    } else {
      allUnits.push({
        wasStaged,
        unit: {
          orderId: -1,
          cargoId: cargo.id,
          product: cargo.product,
          vip: false,
          value: 22,
          basePoints: 20,
          deadlineLeft: 60,
        },
      });
    }
  }

  // Prioriza unidades mais urgentes e cargas de embarque nas primeiras viagens.
  allUnits.sort(
    (a, b) =>
      a.unit.deadlineLeft - b.unit.deadlineLeft ||
      (b.wasStaged ? 1 : 0) - (a.wasStaged ? 1 : 0) ||
      a.unit.cargoId - b.unit.cargoId,
  );

  // Empacota viagens de acordo com a capacidade do modal; viagens >=75% cheias ganham -20% no custo.
  const trips = Math.ceil(allUnits.length / spec.capacity);
  let delayedTrips = 0;
  let totalCost = 0;
  let fullLoadTrips = 0;
  const discountedCost = fullLoadTripCost(spec.cost);

  for (let t = 0; t < trips; t++) {
    const slice = allUnits.slice(t * spec.capacity, (t + 1) * spec.capacity);
    const units = slice.map((e) => e.unit);
    const cargoIds = units.map((u) => u.cargoId);
    const stagedInTrip = slice.filter((e) => e.wasStaged).length;
    const stagedBonusTime = stagedInTrip > 0 ? 2 : 0;
    const stagedBonusCoins = stagedInTrip * 2;
    const delayed = g.rng() < spec.delayRisk;
    if (delayed) delayedTrips++;
    const delayExtra = delayed ? spec.delayExtra : 0;
    const totalTime = Math.max(3, spec.transitTime - stagedBonusTime) + delayExtra;
    const totalValue = units.reduce((sum, u) => sum + u.value, 0);
    const fullLoad = isFullLoadTrip(units.length, spec.capacity);
    const tripCost = fullLoad ? discountedCost : spec.cost;
    totalCost += tripCost;
    if (fullLoad) fullLoadTrips++;

    const productsMap: Partial<Record<ProductKind, number>> = {};
    for (const u of units) {
      productsMap[u.product] = (productsMap[u.product] ?? 0) + 1;
    }
    const distinctProducts = Object.keys(productsMap) as ProductKind[];
    const shipmentProduct: ProductKind | "misto" =
      distinctProducts.length === 1 ? distinctProducts[0]! : "misto";

    d.activeShipments.push({
      id: d.nextShipmentId++,
      modal,
      product: shipmentProduct,
      products: productsMap,
      quantity: units.length,
      capacity: spec.capacity,
      fullLoad,
      owner: playerId,
      units,
      cargoIds,
      totalValue,
      tripCost,
      stagedBonusCoins,
      timeLeft: totalTime,
      totalTime,
      delayed,
      delayExtra,
      fromX: TERMINAL_STAGING.x,
      fromZ: TERMINAL_STAGING.z,
      toX: station.x,
      toZ: station.z,
    });
  }

  if (d.flashObjective && d.flashObjective.kind === "ship_product" && d.flashObjective.product) {
    const shippedTargetProd = chosenByProduct.get(d.flashObjective.product) ?? 0;
    if (shippedTargetProd > 0) {
      d.flashObjective.current += shippedTargetProd;
      completeFlashObjectiveLocal(g);
    }
  }

  const productList = Array.from(chosenByProduct.entries());
  const summaryLabel =
    productList.length === 1
      ? `${productList[0]![1]}× ${PRODUCT_LABEL[productList[0]![0]]}`
      : `${qty}× misto`;
  const bonusTxt =
    (fullLoadTrips > 0 ? " · frete cheio −20%" : "") + (stagedCount > 0 ? " · bônus AGV" : "");
  if (delayedTrips > 0) {
    notice(
      g,
      `${MODAL_LABEL[modal]}: ${summaryLabel} saiu com imprevisto (+${spec.delayExtra}s)${bonusTxt}`,
      TERMINAL_POINT.x,
      TERMINAL_POINT.z,
      false,
    );
  } else {
    notice(
      g,
      `Expedido: ${summaryLabel} via ${MODAL_LABEL[modal]} (${trips} ${trips === 1 ? "viagem" : "viagens"} · ${totalCost}c)${bonusTxt}`,
      TERMINAL_POINT.x,
      TERMINAL_POINT.z,
      true,
    );
  }

  const matchedUnitDeadlines = allUnits
    .map((e) => e.unit)
    .filter((u) => u.orderId >= 0)
    .map((u) => u.deadlineLeft);
  const minLinkedDeadline =
    matchedUnitDeadlines.length > 0 ? Math.min(...matchedUnitDeadlines) : null;
  const estTransitTime = Math.max(3, spec.transitTime - (stagedCount > 0 ? 2 : 0));
  const lastTripLoad = ((allUnits.length - 1) % spec.capacity) + 1;
  if (minLinkedDeadline !== null && estTransitTime > minLinkedDeadline) {
    d.lastDispatchAdvice = {
      player: playerId,
      text: `${MODAL_LABEL[modal]} (${estTransitTime}s) passa do prazo (${Math.max(1, Math.ceil(minLinkedDeadline))}s): use modal mais rápido`,
      timeLeft: 6,
    };
  } else if (lastTripLoad * 2 < spec.capacity) {
    d.lastDispatchAdvice = {
      player: playerId,
      text: `${lastTripLoad}/${spec.capacity}: o frete sai caro por unidade — junte mais carga ou use modal menor`,
      timeLeft: 6,
    };
  } else {
    d.lastDispatchAdvice = null;
  }

  g.events.push({ type: "transport", modal });
  return { ok: true, dispatched: qty, trips, totalCost, fullLoadTrips };
}

export function stepModalShipments(g: Game, dt: number) {
  const s = g.logistics;
  const d = s.delivery;
  const mult = g.level.logistics?.coinMultiplier ?? 1;
  const whPenalties = warehousePenaltiesFor(g.players.length, g.difficultyMode);

  for (let i = d.activeShipments.length - 1; i >= 0; i--) {
    const sh = d.activeShipments[i]!;
    for (const u of sh.units) u.deadlineLeft -= dt;
    sh.timeLeft -= dt;

    const progress = clamp(1 - Math.max(0, sh.timeLeft) / Math.max(0.01, sh.totalTime), 0, 1);
    const arcY = sh.modal === "aeroviario" ? 0.5 + Math.sin(progress * Math.PI) * 3.4 : 0.42;

    for (let idx = 0; idx < sh.cargoIds.length; idx++) {
      const c = s.cargo.find((x) => x.id === sh.cargoIds[idx]);
      if (!c) continue;
      const spread = (idx - (sh.cargoIds.length - 1) / 2) * 0.55;
      c.x = sh.fromX + (sh.toX - sh.fromX) * progress;
      c.z = sh.fromZ + (sh.toZ - sh.fromZ) * progress + spread;
      c.y = arcY;
    }

    if (sh.timeLeft > 0) continue;

    // Chegou à estação do modal: marca cargas como expedidas e liquida pontuação/coins.
    for (let idx = 0; idx < sh.cargoIds.length; idx++) {
      const c = s.cargo.find((x) => x.id === sh.cargoIds[idx]);
      if (!c) continue;
      const spread = (idx - (sh.cargoIds.length - 1) / 2) * 0.55;
      c.status = "expedido";
      c.x = sh.toX;
      c.z = sh.toZ + spread;
      c.y = 0.4;
    }

    let onTimeCount = 0;
    let delayedCount = 0;
    let totalPoints = 0;
    let totalGross = sh.stagedBonusCoins;

    for (const u of sh.units) {
      const onTime = u.deadlineLeft >= 0;
      s.expedited++;
      d.delivered++;
      g.logistics.delivered = true;
      g.stats.delivered++;
      g.extra.shipped++;

      if (onTime) {
        onTimeCount++;
        d.expeditionCombo++;
        d.maxExpeditionCombo = Math.max(d.maxExpeditionCombo, d.expeditionCombo);
        g.combo = Math.max(g.combo + 1, d.expeditionCombo);
        g.stats.maxCombo = Math.max(g.stats.maxCombo, g.combo);
        const comboMult = expeditionComboMultiplier(d.expeditionCombo);
        const pts = Math.round(u.basePoints * comboMult);
        const gross = Math.round(u.value * comboMult * mult);
        totalPoints += pts;
        totalGross += gross;
        d.modalStats.onTime++;
        if (u.deadlineLeft >= 8) g.extra.early++;
      } else {
        delayedCount++;
        d.expeditionCombo = 0;
        g.combo = 0;
        g.extra.missed++;
        d.modalStats.delayed++;
        d.modalStats.penalties++;
        // Atraso: redução na pontuação do pedido e penalidade em coins escaladas pela dificuldade.
        const pts = Math.round(u.basePoints * whPenalties.delayedPointsFactor);
        const coinPenalty = u.vip ? whPenalties.delayedCoinVip : whPenalties.delayedCoinNormal;
        const gross = Math.round(u.value * mult) - coinPenalty;
        totalPoints += pts;
        totalGross += gross;
      }
    }

    const netProfit = Math.round(totalGross - sh.tripCost);
    g.score = Math.max(0, g.score + totalPoints);
    g.extra.coins = Math.max(0, g.extra.coins + netProfit);
    d.modalStats.netCoins += netProfit;

    const worker = g.extra.workers[sh.owner];
    if (worker) {
      worker.delivered += sh.units.length;
      worker.earnedCoins = (worker.earnedCoins ?? 0) + Math.max(0, netProfit);
    }

    const station = MODAL_STATIONS[sh.modal];
    if (delayedCount === 0) {
      const eventProduct =
        sh.product === "misto" ? (sh.units[0]?.product ?? "lanterna") : sh.product;
      g.events.push({
        type: "deliver",
        product: eventProduct,
        points: totalPoints,
        combo: Math.max(1, d.expeditionCombo),
        vip: sh.units.some((u) => u.vip),
      });
      notice(
        g,
        netProfit <= 4
          ? `${MODAL_LABEL[sh.modal]} caro! Lucro ${netProfit >= 0 ? `+${netProfit}` : netProfit} coins`
          : `Entrega ${MODAL_LABEL[sh.modal]} no prazo! +${netProfit} coins`,
        station.x,
        station.z,
        netProfit > 4,
      );
    } else {
      const penaltyPct = Math.round((1 - whPenalties.delayedPointsFactor) * 100);
      g.events.push({
        type: "wrong",
        reason: `Atraso no ${MODAL_LABEL[sh.modal]} (${delayedCount}× fora do prazo)`,
      });
      notice(
        g,
        `Atraso ${MODAL_LABEL[sh.modal]}! −${penaltyPct}% pts · ${netProfit >= 0 ? `+${netProfit}` : netProfit} coins`,
        station.x,
        station.z,
        false,
      );
    }

    d.activeShipments.splice(i, 1);
  }
}

/** O nível do AGV vem da Oficina Kaizen e fica fixo durante o turno da fase 2. */
export function configureFleet(g: Game, level: number) {
  if (g.level.mode !== "warehouse") return;
  const clamped = Math.max(0, Math.min(3, Math.floor(Number.isFinite(level) ? level : 0)));
  const d = g.logistics.delivery;
  d.agvLevel = clamped;
  const route = AGV_ROUTE_OPTIONS[d.agvRoute] ?? AGV_ROUTE_OPTIONS[0];
  d.agvs = [createAgvUnit(0, route), createAgvUnit(1, route)];
}

export function pointZone(p: AgvPoint): ZoneId {
  if (p.x <= ZONES.recebimento.x1 + 0.8) return "recebimento";
  if (p.x <= ZONES.bloco.x1 + 0.8 && p.z <= ZONES.bloco.z1 + 0.8) return "bloco";
  if (p.z <= ZONES.portaPaletes.z1 + 0.8) return "portaPaletes";
  return "expedicao";
}

function nearestRackCorridorZ(z: number): number {
  if (z < 7) return 5.0;
  if (z < 11) return 9.0;
  return 13.0;
}

function pushPoint(pts: AgvPoint[], p: AgvPoint) {
  const last = pts[pts.length - 1];
  if (last && Math.hypot(last.x - p.x, last.z - p.z) < 0.05) return;
  pts.push({ x: p.x, z: p.z });
}

function appendOrtho(pts: AgvPoint[], from: AgvPoint, to: AgvPoint, horizontalFirst: boolean) {
  const cur = pts[pts.length - 1] ?? from;
  if (Math.abs(cur.x - to.x) > 0.05 && Math.abs(cur.z - to.z) > 0.05) {
    pushPoint(pts, horizontalFirst ? { x: to.x, z: cur.z } : { x: cur.x, z: to.z });
  }
  pushPoint(pts, to);
}

/** Constrói trajeto ortogonal de linha magnética dentro de ZONES seguindo a rota escolhida. */
export function buildMagneticPath(from: AgvPoint, to: AgvPoint, route: AgvRouteOption): AgvPoint[] {
  const pts: AgvPoint[] = [];
  const startZone = pointZone(from);
  const endZone = pointZone(to);
  const cur = () => pts[pts.length - 1] ?? from;

  if (startZone === endZone) {
    if (startZone === "recebimento") {
      appendOrtho(pts, from, to, false);
      return pts;
    }
    if (startZone === "bloco") {
      const safeZ = Math.max(8.6, route.trunkZ);
      if (Math.abs(from.x - to.x) > 0.1 && (from.z < 8.55 || to.z < 8.55)) {
        pushPoint(pts, { x: from.x, z: safeZ });
        pushPoint(pts, { x: to.x, z: safeZ });
      }
      appendOrtho(pts, cur(), to, true);
      return pts;
    }
    if (startZone === "portaPaletes") {
      const fromCorZ = nearestRackCorridorZ(from.z);
      const toCorZ = nearestRackCorridorZ(to.z);
      if (Math.abs(fromCorZ - toCorZ) > 0.5) {
        pushPoint(pts, { x: from.x, z: fromCorZ });
        pushPoint(pts, { x: route.rackSpineX, z: fromCorZ });
        pushPoint(pts, { x: route.rackSpineX, z: toCorZ });
      }
      appendOrtho(pts, cur(), to, false);
      return pts;
    }
    appendOrtho(pts, from, to, true);
    return pts;
  }

  const order: ZoneId[] = ["recebimento", "bloco", "portaPaletes", "expedicao"];
  const startIdx = order.indexOf(startZone);
  const endIdx = order.indexOf(endZone);
  const goingEast = endIdx > startIdx;

  // 1. Sair da zona atual até o tronco magnético da rota.
  const blocoExitX = ZONES.bloco.x1;
  const blocoEntryX = ZONES.bloco.x0 + 0.6;
  const rackEntryX = ZONES.portaPaletes.x0 + 0.5;
  if (startZone === "recebimento") {
    appendOrtho(pts, cur(), { x: route.pickup.x, z: route.trunkZ }, true);
  } else if (startZone === "bloco") {
    pushPoint(pts, { x: from.x, z: route.trunkZ });
    if (goingEast) {
      pushPoint(pts, { x: blocoExitX, z: route.trunkZ });
      pushPoint(pts, { x: blocoExitX, z: route.rackEntryZ });
    } else {
      pushPoint(pts, { x: blocoEntryX, z: route.trunkZ });
    }
  } else if (startZone === "portaPaletes") {
    const isWestEntrance = from.x <= 27.0;
    const fromCorZ = isWestEntrance ? from.z : nearestRackCorridorZ(from.z);
    const spineX = isWestEntrance ? rackEntryX : route.rackSpineX;
    pushPoint(pts, { x: from.x, z: fromCorZ });
    if (goingEast) {
      pushPoint(pts, { x: spineX, z: fromCorZ });
      pushPoint(pts, { x: spineX, z: route.rackEntryZ });
      pushPoint(pts, { x: route.expeditionDropX, z: route.rackEntryZ });
    } else {
      pushPoint(pts, { x: spineX, z: fromCorZ });
      pushPoint(pts, { x: spineX, z: route.rackEntryZ });
      pushPoint(pts, { x: rackEntryX, z: route.rackEntryZ });
    }
  } else {
    pushPoint(pts, { x: route.expeditionDropX, z: from.z });
    pushPoint(pts, { x: route.expeditionDropX, z: route.rackEntryZ });
    if (endIdx < 2) {
      pushPoint(pts, { x: rackEntryX, z: route.rackEntryZ });
    }
  }

  // 2. Atravessar zonas intermediárias ao longo da linha magnética.
  if (goingEast) {
    if (startIdx <= 0 && endIdx >= 2) {
      pushPoint(pts, { x: blocoExitX, z: route.trunkZ });
      pushPoint(pts, { x: blocoExitX, z: route.rackEntryZ });
    }
    if (startIdx <= 1 && endIdx >= 2) {
      pushPoint(pts, { x: rackEntryX, z: route.rackEntryZ });
    }
    if (startIdx <= 1 && endIdx >= 3) {
      pushPoint(pts, { x: route.expeditionDropX, z: route.rackEntryZ });
    }
  } else {
    if (startIdx >= 2 && endIdx <= 1) {
      pushPoint(pts, { x: blocoExitX, z: route.rackEntryZ });
      pushPoint(pts, { x: blocoExitX, z: route.trunkZ });
    }
    if (startIdx >= 2 && endIdx === 0) {
      pushPoint(pts, { x: route.pickup.x, z: route.trunkZ });
    }
  }

  // 3. Entrar na zona de destino até o ponto final.
  if (endZone === "recebimento") {
    appendOrtho(pts, cur(), { x: route.pickup.x, z: route.trunkZ }, true);
    appendOrtho(pts, cur(), to, true);
  } else if (endZone === "bloco") {
    pushPoint(pts, { x: to.x, z: route.trunkZ });
    pushPoint(pts, to);
  } else if (endZone === "portaPaletes") {
    const isWestEntrance = to.x <= 27.0;
    const spineX = isWestEntrance ? rackEntryX : route.rackSpineX;
    const toCorZ = isWestEntrance ? to.z : nearestRackCorridorZ(to.z);
    if (Math.abs(cur().z - toCorZ) > 0.4) {
      pushPoint(pts, { x: spineX, z: cur().z });
      pushPoint(pts, { x: spineX, z: toCorZ });
    }
    appendOrtho(pts, cur(), to, true);
  } else {
    pushPoint(pts, { x: route.expeditionDropX, z: to.z });
    pushPoint(pts, to);
  }

  return pts;
}

export function setAgvRoute(g: Game, routeId: AgvRouteId) {
  const d = g.logistics.delivery;
  const next = clampAgvRoute(routeId);
  d.agvRoute = next;
  const route = AGV_ROUTE_OPTIONS[next];
  const activeCount = AGV_COUNT[d.agvLevel] ?? 0;
  for (let i = 0; i < activeCount; i++) {
    const a = d.agvs[i];
    if (!a) continue;
    const pos = { x: a.x, z: a.z };
    if (a.mode === "to_pickup" && a.pickupPoint) {
      a.path = buildMagneticPath(pos, a.pickupPoint, route);
      a.waypoint = 0;
    } else if (a.mode === "to_drop" && a.targets[0]) {
      a.path = buildMagneticPath(pos, a.targets[0].dropPoint, route);
      a.waypoint = 0;
    } else if (a.mode === "returning" || a.mode === "idle") {
      const home = { x: route.pickup.x + (i === 0 ? 0 : -1.6), z: route.pickup.z };
      if (!near(a.x, a.z, home.x, home.z, 0.25)) {
        a.mode = "returning";
        a.path = buildMagneticPath(pos, home, route);
        a.waypoint = 0;
      }
    }
  }
}

export function cycleAgvRoute(g: Game, player: number): boolean {
  const d = g.logistics.delivery;
  if (d.agvLevel <= 0) {
    notice(g, "AGV bloqueado — adquira na Oficina Kaizen", AGV_CONTROL.x, AGV_CONTROL.z);
    return true;
  }
  const next = ((d.agvRoute + 1) % 3) as AgvRouteId;
  setAgvRoute(g, next);
  const route = AGV_ROUTE_OPTIONS[next];
  const wName = g.extra.workers[player]?.name ?? "Equipe";
  notice(
    g,
    `${wName}: AGV Rota ${next + 1} · ${route.name} (${route.riskLabel})`,
    AGV_CONTROL.x,
    AGV_CONTROL.z,
    true,
  );
  g.events.push({ type: "place" });
  return true;
}

function preStorageKey(sector: PreStorageSector, idx: number): string {
  return `${sector}:${idx}`;
}

function hasStorageRoomForProduct(
  s: LogisticsState,
  sector: PreStorageSector,
  product: ProductKind,
): boolean {
  return s.slots.some((q) => q.kind === sector && q.product === product && q.cargo < 0);
}

function freePreStorageSlot(
  s: LogisticsState,
  sector: PreStorageSector,
  reservedPreStorage: Set<string>,
): number {
  const area = PRE_STORAGE[sector];
  const occupied = new Set<number>();
  for (const c of s.cargo) {
    if (c.status === "pre_armazenagem" && !c.holder) {
      if (
        c.preStorageSector === sector &&
        typeof c.preStorageSlot === "number" &&
        c.preStorageSlot >= 0
      ) {
        occupied.add(c.preStorageSlot);
      } else {
        const idx = area.slots.findIndex((sl) => near(c.x, c.z, sl.x, sl.z, 0.6));
        if (idx >= 0) occupied.add(idx);
      }
    }
  }
  for (let i = 0; i < area.slots.length; i++) {
    if (!occupied.has(i) && !reservedPreStorage.has(preStorageKey(sector, i))) return i;
  }
  return -1;
}

function targetSectorForProduct(
  s: LogisticsState,
  product: ProductKind,
  preferredSector: PreStorageSector,
): PreStorageSector | null {
  const other: PreStorageSector = preferredSector === "bloco" ? "portaPaletes" : "bloco";
  if (hasStorageRoomForProduct(s, preferredSector, product)) return preferredSector;
  if (hasStorageRoomForProduct(s, other, product)) return other;
  return null;
}

function findPreStorageTarget(
  s: LogisticsState,
  cargo: LogisticsCargo,
  preferredSector: PreStorageSector,
  reservedPreStorage: Set<string>,
): { sector: PreStorageSector; preStorageSlotIdx: number; dropPoint: AgvPoint } | null {
  const sector = targetSectorForProduct(s, cargo.product, preferredSector);
  if (!sector) return null;
  const preStorageSlotIdx = freePreStorageSlot(s, sector, reservedPreStorage);
  if (preStorageSlotIdx < 0) return null;
  const pos = PRE_STORAGE[sector].slots[preStorageSlotIdx] ?? PRE_STORAGE[sector];
  return {
    sector,
    preStorageSlotIdx,
    dropPoint: { x: pos.x, z: pos.z },
  };
}

function receivingPickupPoint(cargo: LogisticsCargo): AgvPoint {
  return {
    x: clamp(cargo.x, ZONES.recebimento.x0 + 0.5, ZONES.recebimento.x1 - 0.5),
    z: clamp(cargo.z, ZONES.recebimento.z0 + 0.5, ZONES.recebimento.z1 - 0.5),
  };
}

function reservedAgvIds(d: WarehouseRun, selfIdx: number) {
  const cargoIds = new Set<number>();
  const preStorageSlots = new Set<string>();
  const stagingSlots = new Set<number>();
  const activeCount = AGV_COUNT[d.agvLevel] ?? 0;
  for (let i = 0; i < activeCount; i++) {
    const a = d.agvs[i];
    if (!a) continue;
    for (const id of a.cargo) cargoIds.add(id);
    for (const t of a.targets) {
      cargoIds.add(t.cargoId);
      if (t.preStorageSector && t.preStorageSlotIdx !== undefined && t.preStorageSlotIdx >= 0) {
        preStorageSlots.add(preStorageKey(t.preStorageSector, t.preStorageSlotIdx));
      }
      if (t.stagingSlotIdx !== undefined && t.stagingSlotIdx >= 0) {
        stagingSlots.add(t.stagingSlotIdx);
      }
    }
    if (i !== selfIdx && a.pickupCargoId >= 0) cargoIds.add(a.pickupCargoId);
  }
  return { cargoIds, preStorageSlots, stagingSlots };
}

function freeTerminalStagingSlot(s: LogisticsState, reservedStaging: Set<number>): number {
  const occupied = new Set<number>();
  for (const c of s.cargo) {
    if (c.status === "embarque" && !c.holder) {
      if (typeof c.stagingSlot === "number" && c.stagingSlot >= 0) {
        occupied.add(c.stagingSlot);
      } else {
        const idx = TERMINAL_STAGING.slots.findIndex((sl) => near(c.x, c.z, sl.x, sl.z, 0.6));
        if (idx >= 0) occupied.add(idx);
      }
    }
  }
  for (let i = 0; i < TERMINAL_STAGING.slots.length; i++) {
    if (!occupied.has(i) && !reservedStaging.has(i)) return i;
  }
  return -1;
}

function pickReceivingCargoForAgv(
  g: Game,
  route: AgvRouteOption,
  reservedCargo: Set<number>,
  reservedPreStorage: Set<string>,
): {
  cargo: LogisticsCargo;
  sector: PreStorageSector;
  preStorageSlotIdx: number;
  dropPoint: AgvPoint;
} | null {
  const s = g.logistics;
  const candidates = s.cargo
    .filter(
      (c) =>
        !c.holder &&
        !c.storedOnce &&
        c.status === "recebimento" &&
        c.size === "palete" &&
        c.cooldown <= 0 &&
        c.x <= ZONES.recebimento.x1 + 1.5 &&
        !reservedCargo.has(c.id),
    )
    .sort((a, b) => a.deadline - b.deadline || a.id - b.id);

  for (const c of candidates) {
    const found = findPreStorageTarget(s, c, route.preferredSector, reservedPreStorage);
    if (found) {
      return {
        cargo: c,
        sector: found.sector,
        preStorageSlotIdx: found.preStorageSlotIdx,
        dropPoint: found.dropPoint,
      };
    }
  }
  return null;
}

/**
 * AGV 2 (Nível 3): coleta paletes armazenados (priorizando pedidos ativos e FEFO)
 * e leva ao ponto de embarque do Terminal (TERMINAL_STAGING, buffer de 4 vagas).
 */
function pickStagingCargoForAgv(
  g: Game,
  reservedCargo: Set<number>,
  reservedStaging: Set<number>,
): {
  cargo: LogisticsCargo;
  pickupPoint: AgvPoint;
  stagingSlotIdx: number;
  dropPoint: AgvPoint;
} | null {
  const s = g.logistics;
  const d = s.delivery;
  const stagingSlotIdx = freeTerminalStagingSlot(s, reservedStaging);
  if (stagingSlotIdx < 0) return null;

  // Conta quantos paletes de cada produto já estão no embarque ou a caminho.
  const stagedByProduct: Record<ProductKind, number> = { lanterna: 0, radio: 0, controle: 0 };
  let totalStaged = 0;
  for (const c of s.cargo) {
    if (c.status === "embarque" && !c.holder) {
      stagedByProduct[c.product]++;
      totalStaged++;
    }
  }
  for (const id of reservedCargo) {
    const c = s.cargo.find((x) => x.id === id);
    if (c && c.storedOnce && c.status !== "expedido") {
      stagedByProduct[c.product]++;
      totalStaged++;
    }
  }

  // Demanda pendente por produto nos pedidos ativos.
  const neededByProduct: Record<ProductKind, number> = { lanterna: 0, radio: 0, controle: 0 };
  for (const o of d.warehouseOrders) {
    const rem = Math.max(0, o.quantity - o.fulfilled);
    neededByProduct[o.product] += rem;
  }

  const anyOrderNeedsStaging = PRODUCTS.some(
    (prod) => neededByProduct[prod] > stagedByProduct[prod],
  );
  // Se nenhum pedido precisa de mais embarque e já há pelo menos 2 paletes prontos,
  // deixa o AGV 2 ajudar o AGV 1 a armazenar o recebimento.
  if (!anyOrderNeedsStaging && totalStaged >= 2) return null;

  const candidates: { cargo: LogisticsCargo; slot: StorageSlot; orderPriority: number }[] = [];
  for (const c of s.cargo) {
    if (
      c.holder ||
      !c.storedOnce ||
      c.status !== "armazenado" ||
      c.size !== "palete" ||
      c.slot < 0 ||
      c.cooldown > 0 ||
      reservedCargo.has(c.id)
    )
      continue;
    const slot = s.slots[c.slot];
    if (!slot) continue;
    if (!canWithdrawFromSlot(s, slot, "jack", 0).ok) continue;
    const needsThis = neededByProduct[c.product] > stagedByProduct[c.product];
    candidates.push({ cargo: c, slot, orderPriority: needsThis ? 0 : 1 });
  }

  candidates.sort(
    (a, b) =>
      a.orderPriority - b.orderPriority ||
      a.cargo.deadline - b.cargo.deadline ||
      a.cargo.id - b.cargo.id,
  );

  const chosen = candidates[0];
  if (!chosen) return null;
  if (anyOrderNeedsStaging && chosen.orderPriority > 0 && totalStaged >= 2) return null;

  const slotPos = TERMINAL_STAGING.slots[stagingSlotIdx] ?? TERMINAL_STAGING;
  const pickupPoint: AgvPoint =
    chosen.slot.kind === "bloco"
      ? { x: chosen.slot.x, z: Math.max(8.6, chosen.slot.z + 1.2) }
      : { x: chosen.slot.x, z: chosen.slot.z + 2.0 };
  return {
    cargo: chosen.cargo,
    pickupPoint,
    stagingSlotIdx,
    dropPoint: { x: slotPos.x, z: slotPos.z },
  };
}

/** O carregamento é autônomo; perto do painel AGV_CONTROL o jogador alterna a rota. */
function loadAgv(g: Game, p: Player): boolean {
  if (near(p.pos.x, p.pos.z, AGV_CONTROL.x, AGV_CONTROL.z, 1.9)) {
    return cycleAgvRoute(g, p.id);
  }
  return false;
}

export function isNearTerminal(p: Player): boolean {
  return near(p.pos.x, p.pos.z, TERMINAL_POINT.x, TERMINAL_POINT.z, 2.2);
}

/** Context actions intercept only their objects; all existing controls remain available elsewhere. */
export function warehouseWorker(g: Game, p: Player, input: PlayerInput, _dt: number): boolean {
  const s = g.logistics;
  const d = s.delivery;
  const w = s.workers[p.id];
  if (!w || w.vehicle === "empilhadeira") return false;

  // Garante tamanho dos vetores de terminal igual ao número de jogadores.
  while (d.terminalUsers.length <= p.id) d.terminalUsers.push(false);
  while (d.terminalPreviewByPlayer.length <= p.id) d.terminalPreviewByPlayer.push(null);

  if (d.terminalUsers[p.id]) {
    p.vel.x = 0;
    p.vel.z = 0;
    p.moving = false;
    if (input.modalSelect) d.selectedModal = input.modalSelect;
    if (input.terminalPreview) {
      d.terminalPreviewByPlayer[p.id] = {
        lines: input.terminalPreview.lines.map((l) => ({ ...l })),
        modal: input.terminalPreview.modal,
        selectedOrderId: input.terminalPreview.selectedOrderId ?? null,
      };
      d.selectedModal = input.terminalPreview.modal;
    }
    if (input.terminalDispatch) {
      const norm = normalizeTerminalDispatch(input.terminalDispatch);
      dispatchFromTerminal(g, p.id, norm.lines, norm.modal);
    }
    if (input.terminalClose || input.interactPressed || input.contextPressed) {
      d.terminalUsers[p.id] = false;
    }
    return true;
  }

  // Permite expedição mesmo se o fechamento chegou quase junto ao comando de rede.
  if (input.terminalDispatch && isNearTerminal(p)) {
    const norm = normalizeTerminalDispatch(input.terminalDispatch);
    dispatchFromTerminal(g, p.id, norm.lines, norm.modal);
    return true;
  }

  if (!(input.interactPressed || input.contextPressed)) return false;
  if (loadAgv(g, p)) return true;

  if (isNearTerminal(p)) {
    d.terminalUsers[p.id] = true;
    p.vel.x = 0;
    p.vel.z = 0;
    p.moving = false;
    g.events.push({ type: "place" });
    return true;
  }

  return false;
}

function attachCargoToAgv(s: LogisticsState, agvIndex: number, cargo: LogisticsCargo) {
  if (cargo.slot >= 0) {
    const slot = s.slots[cargo.slot];
    if (slot) slot.cargo = -1;
    cargo.slot = -1;
  }
  cargo.preStorageSlot = -1;
  delete cargo.preStorageSector;
  cargo.holder = { type: "agv", id: agvIndex };
  cargo.status = "carregado";
  cargo.cooldown = 0;
}

/** O AGV 1 apenas transporta o palete até a pré-armazenagem; não pontua, não dá coins nem conta como armazenado. */
function commitAgvStore(
  g: Game,
  cargo: LogisticsCargo,
  sector: PreStorageSector,
  preStorageSlotIdx: number,
): boolean {
  const s = g.logistics;
  const area = PRE_STORAGE[sector];
  const freeIdx =
    preStorageSlotIdx >= 0 &&
    preStorageSlotIdx < area.slots.length &&
    !s.cargo.some(
      (c) =>
        c.id !== cargo.id &&
        c.status === "pre_armazenagem" &&
        c.preStorageSector === sector &&
        c.preStorageSlot === preStorageSlotIdx,
    )
      ? preStorageSlotIdx
      : freePreStorageSlot(s, sector, new Set());
  if (freeIdx < 0) return false;

  const pos = area.slots[freeIdx] ?? area;
  cargo.holder = null;
  cargo.slot = -1;
  cargo.preStorageSector = sector;
  cargo.preStorageSlot = freeIdx;
  cargo.status = "pre_armazenagem";
  cargo.x = pos.x;
  cargo.z = pos.z;
  cargo.y = 0.22;
  cargo.cooldown = 0;
  g.events.push({ type: "place" });
  notice(
    g,
    `AGV: ${PRODUCT_LABEL[cargo.product]} na pré-armazenagem (${sector === "bloco" ? "Bloco" : "Porta-paletes"})`,
    pos.x,
    pos.z,
    true,
  );
  return true;
}

function commitAgvStage(g: Game, _agvIndex: number, cargo: LogisticsCargo, stagingSlotIdx: number) {
  const s = g.logistics;
  const freeIdx =
    stagingSlotIdx >= 0 &&
    stagingSlotIdx < TERMINAL_STAGING.slots.length &&
    !s.cargo.some(
      (c) => c.id !== cargo.id && c.status === "embarque" && c.stagingSlot === stagingSlotIdx,
    )
      ? stagingSlotIdx
      : freeTerminalStagingSlot(s, new Set());
  const chosenIdx = freeIdx >= 0 ? freeIdx : 0;
  const pos = TERMINAL_STAGING.slots[chosenIdx] ?? TERMINAL_STAGING;

  cargo.holder = null;
  cargo.slot = -1;
  cargo.stagingSlot = chosenIdx;
  cargo.status = "embarque";
  cargo.x = pos.x;
  cargo.z = pos.z;
  cargo.y = 0.22;
  cargo.cooldown = 0;
  g.events.push({ type: "place" });
  notice(
    g,
    `AGV 2: ${PRODUCT_LABEL[cargo.product]} pronto no embarque do Terminal`,
    pos.x,
    pos.z,
    true,
  );
}

function assignNextTask(g: Game, agvIndex: number, a: AGV, route: AgvRouteOption): boolean {
  const d = g.logistics.delivery;
  const { cargoIds, preStorageSlots, stagingSlots } = reservedAgvIds(d, agvIndex);

  if (agvIndex === 1) {
    const stageTask = pickStagingCargoForAgv(g, cargoIds, stagingSlots);
    if (stageTask) {
      a.role = "stage";
      a.mode = "to_pickup";
      a.pickupCargoId = stageTask.cargo.id;
      a.pickupPoint = stageTask.pickupPoint;
      a.path = buildMagneticPath({ x: a.x, z: a.z }, stageTask.pickupPoint, route);
      a.waypoint = 0;
      return true;
    }
  }

  const storeTask = pickReceivingCargoForAgv(g, route, cargoIds, preStorageSlots);
  if (storeTask) {
    const pt = receivingPickupPoint(storeTask.cargo);
    a.role = "store";
    a.mode = "to_pickup";
    a.pickupCargoId = storeTask.cargo.id;
    a.pickupPoint = pt;
    a.path = buildMagneticPath({ x: a.x, z: a.z }, pt, route);
    a.waypoint = 0;
    return true;
  }

  return false;
}

function stepAgvs(g: Game, dt: number) {
  const s = g.logistics;
  const d = s.delivery;
  const activeCount = AGV_COUNT[d.agvLevel] ?? 0;
  if (activeCount <= 0) return;

  const assist = soloAssistFor(g.players.length);
  const route = AGV_ROUTE_OPTIONS[d.agvRoute] ?? AGV_ROUTE_OPTIONS[0];
  const capacity = AGV_CAPACITIES[d.agvLevel] ?? 1;
  const speed = (AGV_SPEEDS[d.agvLevel] ?? 3.0) * route.speedMult * assist.agvSpeedMult;
  let moving = false;

  for (let i = 0; i < activeCount; i++) {
    const a = d.agvs[i];
    if (!a) continue;

    if (a.waiting > 0) {
      a.waiting = Math.max(0, a.waiting - dt);
      a.stopped = true;
    } else if (a.mode === "idle") {
      a.stopped = true;
      assignNextTask(g, i, a, route);
    }

    if (a.waiting <= 0 && a.mode !== "idle") {
      if (a.mode === "to_pickup") {
        const wanted = s.cargo.find((c) => c.id === a.pickupCargoId);
        const stillValid =
          wanted &&
          !wanted.holder &&
          wanted.cooldown <= 0 &&
          (a.role === "store"
            ? !wanted.storedOnce && wanted.status === "recebimento"
            : wanted.storedOnce && wanted.status === "armazenado" && wanted.slot >= 0);
        if (!stillValid) {
          a.pickupCargoId = -1;
          a.pickupPoint = null;
          if (a.cargo.length > 0 && a.targets[0]) {
            a.mode = "to_drop";
            a.path = buildMagneticPath({ x: a.x, z: a.z }, a.targets[0].dropPoint, route);
            a.waypoint = 0;
          } else {
            a.mode = "idle";
            a.path = [];
            assignNextTask(g, i, a, route);
          }
        }
      }

      const target = a.path[a.waypoint];
      if (!target) {
        if (a.mode === "to_pickup") {
          const wanted = s.cargo.find((c) => c.id === a.pickupCargoId);
          a.pickupCargoId = -1;
          a.pickupPoint = null;
          if (wanted && !wanted.holder) {
            if (a.role === "store" && !wanted.storedOnce) {
              const { preStorageSlots } = reservedAgvIds(d, i);
              const found = findPreStorageTarget(s, wanted, route.preferredSector, preStorageSlots);
              if (found) {
                attachCargoToAgv(s, i, wanted);
                a.cargo.push(wanted.id);
                a.targets.push({
                  cargoId: wanted.id,
                  slotIdx: -1,
                  preStorageSector: found.sector,
                  preStorageSlotIdx: found.preStorageSlotIdx,
                  dropPoint: found.dropPoint,
                });
                g.events.push({ type: "pickup" });
              }
            } else if (a.role === "stage" && wanted.storedOnce && wanted.slot >= 0) {
              const slot = s.slots[wanted.slot];
              const { stagingSlots } = reservedAgvIds(d, i);
              const stagingSlotIdx = freeTerminalStagingSlot(s, stagingSlots);
              if (slot && stagingSlotIdx >= 0 && canWithdrawFromSlot(s, slot, "jack", 0).ok) {
                const pos = TERMINAL_STAGING.slots[stagingSlotIdx] ?? TERMINAL_STAGING;
                attachCargoToAgv(s, i, wanted);
                a.cargo.push(wanted.id);
                a.targets.push({
                  cargoId: wanted.id,
                  slotIdx: -1,
                  stagingSlotIdx,
                  dropPoint: { x: pos.x, z: pos.z },
                });
                g.events.push({ type: "pickup" });
              }
            }
          }

          let chainedPickup = false;
          if (a.cargo.length > 0 && a.cargo.length < capacity) {
            const { cargoIds, preStorageSlots, stagingSlots } = reservedAgvIds(d, i);
            if (a.role === "store") {
              const nextStore = pickReceivingCargoForAgv(g, route, cargoIds, preStorageSlots);
              if (nextStore) {
                const pt = receivingPickupPoint(nextStore.cargo);
                a.pickupCargoId = nextStore.cargo.id;
                a.pickupPoint = pt;
                a.path = buildMagneticPath({ x: a.x, z: a.z }, pt, route);
                a.waypoint = 0;
                a.waiting = 0.2 * assist.agvWaitMult;
                chainedPickup = true;
              }
            } else {
              const nextStage = pickStagingCargoForAgv(g, cargoIds, stagingSlots);
              if (
                nextStage &&
                near(a.x, a.z, nextStage.pickupPoint.x, nextStage.pickupPoint.z, 12)
              ) {
                a.pickupCargoId = nextStage.cargo.id;
                a.pickupPoint = nextStage.pickupPoint;
                a.path = buildMagneticPath({ x: a.x, z: a.z }, nextStage.pickupPoint, route);
                a.waypoint = 0;
                a.waiting = 0.2 * assist.agvWaitMult;
                chainedPickup = true;
              }
            }
          }

          if (!chainedPickup) {
            if (a.targets[0]) {
              a.mode = "to_drop";
              a.path = buildMagneticPath({ x: a.x, z: a.z }, a.targets[0].dropPoint, route);
              a.waypoint = 0;
              a.waiting = 0.3 * assist.agvWaitMult;
            } else {
              a.mode = "idle";
              a.waiting = 0.2 * assist.agvWaitMult;
            }
          }
        } else if (a.mode === "to_drop") {
          const currentTarget = a.targets[0];
          const cargo = currentTarget
            ? s.cargo.find((c) => c.id === currentTarget.cargoId)
            : undefined;
          let rerouted = false;
          let waitForSpace = false;
          if (currentTarget && cargo) {
            if (a.role === "store") {
              const sector = currentTarget.preStorageSector ?? route.preferredSector;
              const desiredSlot = currentTarget.preStorageSlotIdx ?? 0;
              const placed = commitAgvStore(g, cargo, sector, desiredSlot);
              if (placed) {
                a.completed++;
              } else {
                const { preStorageSlots } = reservedAgvIds(d, i);
                if (
                  currentTarget.preStorageSector &&
                  currentTarget.preStorageSlotIdx !== undefined
                ) {
                  preStorageSlots.delete(
                    preStorageKey(currentTarget.preStorageSector, currentTarget.preStorageSlotIdx),
                  );
                }
                const replacement = findPreStorageTarget(
                  s,
                  cargo,
                  route.preferredSector,
                  preStorageSlots,
                );
                if (replacement) {
                  currentTarget.preStorageSector = replacement.sector;
                  currentTarget.preStorageSlotIdx = replacement.preStorageSlotIdx;
                  currentTarget.dropPoint = replacement.dropPoint;
                  a.path = buildMagneticPath({ x: a.x, z: a.z }, replacement.dropPoint, route);
                  a.waypoint = 0;
                  rerouted = true;
                } else {
                  // Todas as 3 vagas de pré-armazenagem do setor estão ocupadas: aguarda liberar vaga.
                  a.stopped = true;
                  a.waiting = 0.35 * assist.agvWaitMult;
                  waitForSpace = true;
                }
              }
            } else {
              commitAgvStage(g, i, cargo, currentTarget.stagingSlotIdx ?? 0);
              a.completed++;
            }
          }

          if (!rerouted && !waitForSpace) {
            if (currentTarget) {
              a.targets.shift();
              a.cargo = a.cargo.filter((id) => id !== currentTarget.cargoId);
            }
            if (a.targets[0]) {
              a.path = buildMagneticPath({ x: a.x, z: a.z }, a.targets[0].dropPoint, route);
              a.waypoint = 0;
              a.waiting = 0.25 * assist.agvWaitMult;
            } else if (!assignNextTask(g, i, a, route)) {
              const home = { x: route.pickup.x + (i === 0 ? 0 : -1.6), z: route.pickup.z };
              a.mode = "returning";
              a.path = buildMagneticPath({ x: a.x, z: a.z }, home, route);
              a.waypoint = 0;
              a.waiting = 0.25 * assist.agvWaitMult;
            } else {
              a.waiting = 0.25 * assist.agvWaitMult;
            }
          }
        } else if (a.mode === "returning") {
          a.mode = "idle";
          a.path = [];
          a.waypoint = 0;
          a.stopped = true;
        }
      } else {
        const dx = target.x - a.x;
        const dz = target.z - a.z;
        const distance = Math.hypot(dx, dz);
        const advance = Math.min(distance, dt * speed);
        const nx = a.x + (dx / Math.max(distance, 0.001)) * advance;
        const nz = a.z + (dz / Math.max(distance, 0.001)) * advance;

        const blockedByPlayer = g.players.some(
          (p) => !s.workers[p.id]?.vehicle && near(nx, nz, p.pos.x, p.pos.z, 1.05),
        );
        const blockedByForklift = near(nx, nz, s.forklift.x, s.forklift.z, 1.25);
        const blockedByJack = s.jacks.some((j) => near(nx, nz, j.x, j.z, 0.95));
        const blockedByAisleAgv = d.aisleAgvs.some(
          (aa) => aa.active && near(nx, nz, aa.x, aa.z, 1.15),
        );
        const blockedByPeer = d.agvs.some(
          (other, j) => j < activeCount && j < i && near(nx, nz, other.x, other.z, 0.95),
        );

        a.stopped =
          blockedByPlayer ||
          blockedByForklift ||
          blockedByJack ||
          blockedByAisleAgv ||
          blockedByPeer;

        if (!a.stopped) {
          a.x = nx;
          a.z = nz;
          if (distance > 0.01) a.heading = Math.atan2(dx, dz);
          moving = true;
          if (distance <= advance + 0.001) {
            a.waypoint++;
          }
        }
      }
    }

    for (let j = 0; j < a.cargo.length; j++) {
      const c = s.cargo.find((c) => c.id === a.cargo[j]);
      if (c) {
        c.x = a.x;
        c.z = a.z;
        c.y = 0.45 + j * 0.65;
      }
    }
  }

  d.agvSoundIn -= dt;
  if (moving && d.agvSoundIn <= 0) {
    d.agvSoundIn = 1.6;
    g.events.push({ type: "agv" });
  }
}

export function terminalPreviewWarning(g: Game, playerId = 0): string | null {
  const s = g.logistics;
  const d = s.delivery;
  const preview = d.terminalPreviewByPlayer[playerId];
  const modal = preview?.modal ?? d.selectedModal;
  const spec = MODAL_SPECS[modal];
  if (!spec) return null;

  const lines = preview?.lines.filter((l) => l.quantity > 0) ?? [];
  const totalQty = lines.reduce((sum, l) => sum + Math.max(0, Math.floor(l.quantity)), 0);
  if (totalQty <= 0) {
    // Sem linhas montadas ainda: verifica se o modal selecionado ultrapassa algum pedido ativo.
    const urgentOrder = [...d.warehouseOrders].sort((a, b) => a.timeLeft - b.timeLeft)[0];
    if (urgentOrder && spec.transitTime > urgentOrder.timeLeft) {
      return `${MODAL_LABEL[modal]} (${spec.transitTime}s) passa do prazo (${Math.max(1, Math.ceil(urgentOrder.timeLeft))}s)`;
    }
    return null;
  }

  let matchedDeadline: number | null = null;
  const simOrders = d.warehouseOrders.map((o) => ({ ...o }));
  for (const line of lines) {
    for (let i = 0; i < line.quantity; i++) {
      const match = simOrders
        .filter((o) => o.product === line.product && o.fulfilled < o.quantity)
        .sort((a, b) => (b.vip ? 1 : 0) - (a.vip ? 1 : 0) || a.timeLeft - b.timeLeft)[0];
      if (match) {
        match.fulfilled++;
        matchedDeadline =
          matchedDeadline === null ? match.timeLeft : Math.min(matchedDeadline, match.timeLeft);
      }
    }
  }

  const est = estimateTerminalDispatch(modal, lines, matchedDeadline, 0, 0);
  if (est.status === "late" && matchedDeadline !== null) {
    return `${MODAL_LABEL[modal]} (${est.transitTime}s) passa do prazo (${Math.max(1, Math.ceil(matchedDeadline))}s)`;
  }
  const lastLoad = est.tripLoads[est.tripLoads.length - 1] ?? 0;
  if (lastLoad * 2 < spec.capacity) {
    return `${lastLoad}/${spec.capacity}: o frete sai caro por unidade`;
  }
  return null;
}

export function stepWarehouseRun(g: Game, dt: number) {
  const d = g.logistics.delivery;
  if (d.lastDispatchAdvice) {
    d.lastDispatchAdvice.timeLeft -= dt;
    if (d.lastDispatchAdvice.timeLeft <= 0) d.lastDispatchAdvice = null;
  }
  if (!g.training) {
    stepAgvs(g, dt);
    stepModalShipments(g, dt);
    return;
  }
  if (d.activeShipments.length > 0) {
    stepModalShipments(g, dt);
  }
}

export function warehouseHintDetail(
  g: Game,
  p: Player,
  localControls = false,
): { text: string; tone: "info" | "warn" } | null {
  const s = g.logistics;
  const d = s.delivery;
  const keyIdx = localControls ? 0 : p.id;
  const key = interactionKey(keyIdx);
  if (d.terminalUsers[p.id]) {
    const warn = terminalPreviewWarning(g, p.id);
    if (warn) return { text: warn, tone: "warn" };
    if (g.players.length === 2 && !localControls) {
      return {
        text:
          p.id === 0
            ? "Terminal aberto · [W/S] prod · [A/D] qtd · [1–4] modal · [E] expedir · [Q/⌫/Esc] fechar"
            : "Terminal aberto · Mouse/[↑↓] prod · [←→] qtd · [N4/N6] modal · [N1/Enter] expedir · [N2/Esc] fechar",
        tone: "info",
      };
    }
    return {
      text: "Terminal de Distribuição aberto · [1–4] modal · [Enter] expedir · [Esc] fechar",
      tone: "info",
    };
  }
  if (
    d.lastDispatchAdvice &&
    d.lastDispatchAdvice.timeLeft > 0 &&
    d.lastDispatchAdvice.player === p.id
  ) {
    return { text: d.lastDispatchAdvice.text, tone: "warn" };
  }
  if (near(p.pos.x, p.pos.z, TERMINAL_POINT.x, TERMINAL_POINT.z, 2.2)) {
    return { text: `[${key}] Abrir Terminal de Distribuição`, tone: "info" };
  }
  if (near(p.pos.x, p.pos.z, AGV_CONTROL.x, AGV_CONTROL.z, 2.0)) {
    if (d.agvLevel <= 0) {
      return {
        text: "Painel AGV (C) · Faça 3★ na Fase 1 e compre na Oficina Kaizen",
        tone: "info",
      };
    }
    const route = AGV_ROUTE_OPTIONS[d.agvRoute] ?? AGV_ROUTE_OPTIONS[0];
    const mult = route.speedMult
      .toFixed(2)
      .replace(/\.?0+$/, "")
      .replace(".", ",");
    return {
      text: `Painel AGV (C) · [${key}] Trocar rota · Atual: ${route.name} (×${mult}, ${route.riskLabel})`,
      tone: "info",
    };
  }
  return null;
}

export function warehouseHint(g: Game, p: Player, localControls = false): string | null {
  return warehouseHintDetail(g, p, localControls)?.text ?? null;
}
