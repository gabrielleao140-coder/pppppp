import { describe, expect, it } from "vitest";
import { modalFromKeys } from "../input";
import { LEVELS, MODAL_NAMES } from "../levels";
import { warehouseOrderDeadlineFor } from "./difficulty";
import { createGame } from "./game";
import { LEVEL_2 } from "./level2";
import {
  MODAL_LABEL,
  MODAL_ORDER,
  MODAL_SPECS,
  getWarehouseStockSummary,
  stepLogistics,
} from "./logistics";
import { EMPTY_INPUT, type ProductKind, type TransportModal } from "./types";
import {
  dispatchFromTerminal,
  estimateTerminalDispatch,
  orderCargoValue,
  stepModalShipments,
  warehouseWorker,
  type WarehouseOrder,
} from "./warehouse";
import { MODAL_STATIONS, TERMINAL_POINT, TERMINAL_STAGING } from "./warehouseWorld";

function makeOrder(overrides: Partial<WarehouseOrder> = {}): WarehouseOrder {
  return {
    id: 1,
    product: "radio",
    quantity: 1,
    fulfilled: 0,
    timeLeft: 45,
    total: 62,
    vip: false,
    wave: 1,
    value: 28,
    ...overrides,
  };
}

/** Garante ao menos `count` paletes realmente armazenados em vagas do produto pedido. */
function seedStoredPallets(
  g: ReturnType<typeof createGame>,
  product: ProductKind,
  count: number,
  staged = false,
) {
  const s = g.logistics;
  const availableSlots = s.slots.filter(
    (q) => q.product === product && q.level === 0 && q.cargo < 0,
  );
  let placed = s.cargo.filter(
    (c) =>
      c.product === product &&
      !c.holder &&
      (staged ? c.status === "embarque" : c.status === "armazenado" && c.slot >= 0),
  ).length;

  for (let i = 0; placed < count && i < 12; i++) {
    let cargo = s.cargo.find(
      (c) =>
        c.product === product &&
        !c.holder &&
        c.status !== "em_transito" &&
        c.status !== "expedido" &&
        (staged ? c.status !== "embarque" : c.status !== "armazenado"),
    );
    if (!cargo) {
      const created = {
        id: s.nextCargo++,
        product,
        modal: "rodoviario" as TransportModal,
        size: "palete" as const,
        x: 6,
        y: 0.22,
        z: 10,
        status: "recebimento" as const,
        slot: -1,
        holder: null,
        cooldown: 0,
        storedOnce: false,
        deadline: 30 + i * 5,
      };
      s.cargo.push(created);
      cargo = created;
    }

    if (staged) {
      const stagingIdx = placed % TERMINAL_STAGING.slots.length;
      const pt = TERMINAL_STAGING.slots[stagingIdx]!;
      if (cargo.slot >= 0) {
        const old = s.slots[cargo.slot];
        if (old && old.cargo === cargo.id) old.cargo = -1;
        cargo.slot = -1;
      }
      cargo.storedOnce = true;
      cargo.status = "embarque";
      cargo.stagingSlot = stagingIdx;
      cargo.x = pt.x;
      cargo.z = pt.z;
      placed++;
    } else {
      const slot = availableSlots.shift();
      if (!slot) break;
      const slotIdx = s.slots.indexOf(slot);
      slot.cargo = cargo.id;
      cargo.slot = slotIdx;
      cargo.storedOnce = true;
      cargo.status = "armazenado";
      cargo.x = slot.x;
      cargo.z = slot.z;
      placed++;
    }
  }
}

function advance(g: ReturnType<typeof createGame>, seconds: number) {
  const dt = 0.25;
  const steps = Math.ceil(seconds / dt);
  for (let i = 0; i < steps; i++) {
    stepModalShipments(g, dt);
  }
}

describe("Terminal de Distribuição e escolha de modal na Fase 2", () => {
  it("mantém a tabela aprovada dos 4 modais no jogo de 2 fases", () => {
    expect(MODAL_ORDER).toEqual(["rodoviario", "ferroviario", "aeroviario", "maritimo"]);
    expect(MODAL_NAMES.aeroviario).toBe("Aeroviário");
    expect(MODAL_LABEL.aeroviario).toBe("Aéreo");
    expect(LEVELS).toHaveLength(2);

    expect(MODAL_SPECS.rodoviario).toMatchObject({
      cost: 10,
      transitTime: 14,
      capacity: 3,
      delayRisk: 0.15,
      delayExtra: 6,
    });
    expect(MODAL_SPECS.ferroviario).toMatchObject({
      cost: 14,
      transitTime: 22,
      capacity: 5,
      delayRisk: 0.1,
      delayExtra: 8,
    });
    expect(MODAL_SPECS.aeroviario).toMatchObject({
      cost: 26,
      transitTime: 6,
      capacity: 2,
      delayRisk: 0.05,
      delayExtra: 4,
    });
    expect(MODAL_SPECS.maritimo).toMatchObject({
      cost: 8,
      transitTime: 34,
      capacity: 8,
      delayRisk: 0.25,
      delayExtra: 12,
    });
  });

  it("remove do estoque real, desloca até MODAL_STATIONS e reduz lucro com modal caro demais", () => {
    const runWithModal = (modal: TransportModal) => {
      const g = createGame(LEVEL_2, 1);
      g.phase = "playing";
      g.rng = () => 0.99; // sem atraso aleatório para isolar o custo do modal
      seedStoredPallets(g, "radio", 2);
      const beforeSummary = getWarehouseStockSummary(g);
      const order = makeOrder({ id: 10, product: "radio", value: 28, timeLeft: 55, total: 62 });
      g.logistics.delivery.warehouseOrders = [order];

      const res = dispatchFromTerminal(g, 0, "radio", 1, modal);
      expect(res.ok).toBe(true);
      expect(res.dispatched).toBe(1);

      const afterDispatch = getWarehouseStockSummary(g);
      expect(afterDispatch.radio.total).toBe(beforeSummary.radio.total - 1);

      const inTransit = g.logistics.cargo.find((c) => c.status === "em_transito");
      expect(inTransit).toBeDefined();

      advance(g, 45);
      expect(inTransit?.status).toBe("expedido");
      expect(inTransit?.x).toBeCloseTo(MODAL_STATIONS[modal].x, 1);
      expect(inTransit?.z).toBeCloseTo(MODAL_STATIONS[modal].z, 1);

      return {
        coins: g.extra.coins,
        netCoins: g.logistics.delivery.modalStats.netCoins,
        onTime: g.logistics.delivery.modalStats.onTime,
      };
    };

    const aero = runWithModal("aeroviario");
    const rodo = runWithModal("rodoviario");
    const mari = runWithModal("maritimo");

    expect(aero.onTime).toBe(1);
    expect(rodo.onTime).toBe(1);
    expect(mari.onTime).toBe(1);
    expect(aero.netCoins).toBeLessThan(rodo.netCoins);
    expect(rodo.netCoins).toBeLessThan(mari.netCoins);
    expect(aero.coins).toBeLessThan(rodo.coins);
  });

  it("modal que não cumpre o prazo gera atraso, penalidade (-40% pts, -12c VIP) e quebra combo", () => {
    // Pedido VIP com 12s restantes (referência 2J = 1.00×): Aéreo (6s) cumpre; Marítimo (34s) atrasa e penaliza
    const gFast = createGame(LEVEL_2, 2);
    gFast.phase = "playing";
    gFast.score = 100;
    gFast.rng = () => 0.99;
    seedStoredPallets(gFast, "radio", 1);
    gFast.logistics.delivery.warehouseOrders = [
      makeOrder({ id: 20, product: "radio", vip: true, value: 42, timeLeft: 12, total: 44 }),
    ];
    dispatchFromTerminal(gFast, 0, "radio", 1, "aeroviario");
    advance(gFast, 8);

    expect(gFast.logistics.delivery.modalStats.onTime).toBe(1);
    expect(gFast.logistics.delivery.modalStats.delayed).toBe(0);
    expect(gFast.logistics.delivery.expeditionCombo).toBe(1);
    expect(gFast.score).toBe(145);

    const gSlow = createGame(LEVEL_2, 2);
    gSlow.phase = "playing";
    gSlow.score = 100;
    gSlow.logistics.delivery.expeditionCombo = 3;
    gSlow.rng = () => 0.99;
    seedStoredPallets(gSlow, "radio", 1);
    gSlow.logistics.delivery.warehouseOrders = [
      makeOrder({ id: 21, product: "radio", vip: true, value: 42, timeLeft: 12, total: 44 }),
    ];
    dispatchFromTerminal(gSlow, 0, "radio", 1, "maritimo");
    advance(gSlow, 40);

    expect(gSlow.logistics.delivery.modalStats.onTime).toBe(0);
    expect(gSlow.logistics.delivery.modalStats.delayed).toBe(1);
    expect(gSlow.logistics.delivery.modalStats.penalties).toBe(1);
    expect(gSlow.logistics.delivery.expeditionCombo).toBe(0);
    expect(gSlow.extra.missed).toBeGreaterThanOrEqual(1);
    // basePoints VIP = 45 -> atraso -40% = 27 pontos (100 + 27 = 127)
    expect(gSlow.score).toBe(127);
    expect(gSlow.score).toBeLessThan(gFast.score);
  });

  it("divide viagens conforme capacidade do modal, aplica frete cheio (-20%) e bônus do AGV 2", () => {
    const gRodoFull = createGame(LEVEL_2, 1);
    gRodoFull.phase = "playing";
    gRodoFull.rng = () => 0.99;
    seedStoredPallets(gRodoFull, "lanterna", 3);
    const resRodoFull = dispatchFromTerminal(gRodoFull, 0, "lanterna", 3, "rodoviario");
    // 3 paletes no Rodoviário (cap 3) = 1 viagem com frete cheio (3/3 >= 75%) = 8c
    expect(resRodoFull).toMatchObject({
      ok: true,
      dispatched: 3,
      trips: 1,
      totalCost: 8,
      fullLoadTrips: 1,
    });
    expect(gRodoFull.logistics.delivery.activeShipments).toHaveLength(1);
    expect(gRodoFull.logistics.delivery.activeShipments[0]?.fullLoad).toBe(true);

    const gRodoSplit = createGame(LEVEL_2, 1);
    gRodoSplit.phase = "playing";
    gRodoSplit.rng = () => 0.99;
    seedStoredPallets(gRodoSplit, "lanterna", 4);
    const resRodoSplit = dispatchFromTerminal(gRodoSplit, 0, "lanterna", 4, "rodoviario");
    // 4 paletes no Rodoviário (cap 3) = 2 viagens (3/3 a 8c + 1/3 a 10c = 18c)
    expect(resRodoSplit).toMatchObject({
      ok: true,
      dispatched: 4,
      trips: 2,
      totalCost: 18,
      fullLoadTrips: 1,
    });
    expect(gRodoSplit.logistics.delivery.activeShipments).toHaveLength(2);

    const gFerro = createGame(LEVEL_2, 1);
    gFerro.phase = "playing";
    gFerro.rng = () => 0.99;
    seedStoredPallets(gFerro, "lanterna", 4);
    const resFerro = dispatchFromTerminal(gFerro, 0, "lanterna", 4, "ferroviario");
    // 4 paletes no Ferroviário (cap 5 = 80%) = 1 viagem cheia (14 * 0.8 = 11c)
    expect(resFerro).toMatchObject({
      ok: true,
      dispatched: 4,
      trips: 1,
      totalCost: 11,
      fullLoadTrips: 1,
    });
    expect(gFerro.logistics.delivery.activeShipments).toHaveLength(1);

    // Paletes preparados pelo AGV 2 no embarque concedem -2s de trânsito e +2c/palete
    const gStaged = createGame(LEVEL_2, 1);
    gStaged.phase = "playing";
    gStaged.rng = () => 0.99;
    seedStoredPallets(gStaged, "controle", 2, true);
    const est = estimateTerminalDispatch("rodoviario", 2, 20, 56, 2);
    expect(est.stagedBonusTime).toBe(2);
    expect(est.stagedBonusCoins).toBe(4);
    expect(est.transitTime).toBe(12);
    expect(est.estimatedNetCoins).toBe(56 + 4 - 10);

    dispatchFromTerminal(gStaged, 0, "controle", 2, "rodoviario");
    const sh = gStaged.logistics.delivery.activeShipments[0]!;
    expect(sh.stagedBonusCoins).toBe(4);
    expect(sh.totalTime).toBe(12);
  });

  it("abre terminal no ponto da Expedição, mantém simulação ativa com jogador parado e fecha no Esc", () => {
    const g = createGame(LEVEL_2, 1);
    g.phase = "playing";
    g.rng = () => 0.99;
    seedStoredPallets(g, "radio", 2);
    g.logistics.delivery.warehouseOrders = [
      makeOrder({ id: 50, product: "radio", quantity: 1, timeLeft: 40, total: 50 }),
    ];

    const p = g.players[0]!;
    p.pos = { x: TERMINAL_POINT.x - 0.8, z: TERMINAL_POINT.z };
    const startX = p.pos.x;

    // Abre terminal com o botão de interação existente
    expect(warehouseWorker(g, p, { ...EMPTY_INPUT, interactPressed: true }, 0.05)).toBe(true);
    expect(g.logistics.delivery.terminalUsers[0]).toBe(true);

    // Simulação continua rodando (prazo do pedido avança) enquanto o jogador fica parado mesmo tentando andar
    const timeBefore = g.logistics.delivery.warehouseOrders[0]!.timeLeft;
    stepLogistics(g, 0.5, [{ ...EMPTY_INPUT, moveX: 1, moveZ: 1 }]);
    expect(p.pos.x).toBe(startX);
    expect(g.logistics.delivery.warehouseOrders[0]!.timeLeft).toBeLessThan(timeBefore);

    // Envia expedição pelo comando de entrada (usado também no netcode) e fecha com terminalClose (Esc)
    stepLogistics(g, 0.05, [
      {
        ...EMPTY_INPUT,
        terminalDispatch: { product: "radio", quantity: 1, modal: "aeroviario" },
      },
    ]);
    expect(g.logistics.delivery.activeShipments).toHaveLength(1);
    expect(g.logistics.delivery.terminalUsers[0]).toBe(true);

    stepLogistics(g, 0.05, [{ ...EMPTY_INPUT, terminalClose: true }]);
    expect(g.logistics.delivery.terminalUsers[0]).toBe(false);
  });

  it("é determinístico com a mesma semente, aceita atalhos 1-4 e classifica estimativa ok/risk/late", () => {
    expect(modalFromKeys(new Set(["Digit1"]))).toBe("rodoviario");
    expect(modalFromKeys(new Set(["Digit2"]))).toBe("ferroviario");
    expect(modalFromKeys(new Set(["Digit3"]))).toBe("aeroviario");
    expect(modalFromKeys(new Set(["Digit4"]))).toBe("maritimo");

    const simulate = () => {
      const g = createGame(LEVEL_2, 1, 909);
      g.phase = "playing";
      seedStoredPallets(g, "radio", 4);
      g.logistics.delivery.warehouseOrders = [
        makeOrder({ id: 101, product: "radio", quantity: 2, value: 52, timeLeft: 40 }),
        makeOrder({ id: 102, product: "radio", quantity: 2, value: 52, timeLeft: 45 }),
      ];
      dispatchFromTerminal(g, 0, "radio", 2, "rodoviario");
      advance(g, 25);
      dispatchFromTerminal(g, 0, "radio", 2, "maritimo");
      advance(g, 55);
      return {
        score: g.score,
        coins: g.extra.coins,
        stats: { ...g.logistics.delivery.modalStats },
      };
    };

    expect(simulate()).toEqual(simulate());

    const estOk = estimateTerminalDispatch("aeroviario", 1, 12, 42);
    const estRisk = estimateTerminalDispatch("rodoviario", 1, 16, 28); // 14s <= 16s < 20s worst-case
    const estLate = estimateTerminalDispatch("maritimo", 1, 12, 42);
    expect(estOk.status).toBe("ok");
    expect(estOk.estimatedNetCoins).toBe(16);
    expect(estRisk.status).toBe("risk");
    expect(estLate.status).toBe("late");
  });

  it("empacota despacho misto multi-produto, aplica regra >=75% em todos os modais e evita última viagem vazia", () => {
    // Regra >=75%: Aéreo 2/2 (21c), Rodo 3/3 (8c), Ferro 4/5 (11c), Marítimo 6/8 (6c).
    expect(estimateTerminalDispatch("aeroviario", 1, 30, 40)).toMatchObject({
      totalCost: 26,
      hasFullLoad: false,
    });
    expect(estimateTerminalDispatch("aeroviario", 2, 30, 80)).toMatchObject({
      totalCost: 21,
      hasFullLoad: true,
    });
    expect(estimateTerminalDispatch("rodoviario", 2, 30, 52)).toMatchObject({
      totalCost: 10,
      hasFullLoad: false,
    });
    expect(estimateTerminalDispatch("rodoviario", 3, 30, 76)).toMatchObject({
      totalCost: 8,
      hasFullLoad: true,
    });
    expect(estimateTerminalDispatch("ferroviario", 3, 30, 76)).toMatchObject({
      totalCost: 14,
      hasFullLoad: false,
    });
    expect(estimateTerminalDispatch("ferroviario", 4, 30, 100)).toMatchObject({
      totalCost: 11,
      hasFullLoad: true,
    });
    expect(estimateTerminalDispatch("maritimo", 5, 50, 124)).toMatchObject({
      totalCost: 8,
      hasFullLoad: false,
    });
    expect(estimateTerminalDispatch("maritimo", 6, 50, 148)).toMatchObject({
      totalCost: 6,
      hasFullLoad: true,
      costPerUnit: 1,
    });

    // Última viagem < 50% dispara aviso claro ao jogador antes de confirmar
    const warnSplit = estimateTerminalDispatch("ferroviario", 6, 40, 140);
    expect(warnSplit.tripLoads).toEqual([5, 1]);
    expect(warnSplit.tripFullLoads).toEqual([true, false]);
    expect(warnSplit.totalCost).toBe(25);
    expect(warnSplit.emptyLastTripWarning).toContain("1/5");

    // Despacho misto: 2 Lanternas + 1 Rádio + 3 Controles no Ferroviário (cap 5) => 2 viagens (5/5 cheia + 1/5)
    const g = createGame(LEVEL_2, 2, 777);
    g.phase = "playing";
    g.rng = () => 0.99;
    seedStoredPallets(g, "lanterna", 3);
    seedStoredPallets(g, "radio", 2);
    seedStoredPallets(g, "controle", 4);
    g.logistics.delivery.warehouseOrders = [
      makeOrder({ id: 201, product: "lanterna", quantity: 2, vip: false, timeLeft: 45, value: 52 }),
      makeOrder({ id: 202, product: "radio", quantity: 1, vip: true, timeLeft: 25, value: 42 }),
      makeOrder({ id: 203, product: "controle", quantity: 3, vip: false, timeLeft: 60, value: 76 }),
    ];
    g.logistics.delivery.flashObjective = {
      id: 9,
      kind: "ship_product",
      title: "Expedir 2 Controles",
      product: "controle",
      current: 0,
      target: 2,
      timeLeft: 50,
      total: 50,
      bonusScore: 60,
      bonusCoins: 20,
    };

    const res = dispatchFromTerminal(
      g,
      0,
      [
        { product: "lanterna", quantity: 2 },
        { product: "radio", quantity: 1 },
        { product: "controle", quantity: 3 },
      ],
      "ferroviario",
    );
    expect(res).toMatchObject({
      ok: true,
      dispatched: 6,
      trips: 2,
      totalCost: 25,
      fullLoadTrips: 1,
    });
    expect(g.logistics.delivery.warehouseOrders).toHaveLength(0);
    // Flash objective de Controle foi concluído dentro do despacho misto
    expect(g.logistics.delivery.flashObjective).toBeNull();

    const ships = g.logistics.delivery.activeShipments;
    expect(ships).toHaveLength(2);
    expect(ships[0]!.quantity).toBe(5);
    expect(ships[0]!.fullLoad).toBe(true);
    expect(ships[0]!.tripCost).toBe(11);
    expect(ships[0]!.product).toBe("misto");
    expect(ships[1]!.quantity).toBe(1);
    expect(ships[1]!.fullLoad).toBe(false);
    expect(ships[1]!.tripCost).toBe(14);

    // Somando os produtos das duas viagens, confere exatamente 2L + 1R + 3C
    const summed = { lanterna: 0, radio: 0, controle: 0 };
    for (const sh of ships) {
      for (const prod of ["lanterna", "radio", "controle"] as const) {
        summed[prod] += sh.products[prod] ?? 0;
      }
    }
    expect(summed).toEqual({ lanterna: 2, radio: 1, controle: 3 });

    advance(g, 30);
    expect(g.logistics.delivery.modalStats.onTime).toBe(6);
    expect(g.stats.delivered).toBe(6);
  });

  it("escala valor e prazo por quantidade sem gerar pedidos impossíveis nas 3 ondas", () => {
    expect(orderCargoValue({ vip: false, quantity: 1 })).toBe(28);
    expect(orderCargoValue({ vip: false, quantity: 3 })).toBe(76);
    expect(orderCargoValue({ vip: false, quantity: 6 })).toBe(148);
    expect(orderCargoValue({ vip: true, quantity: 1 })).toBe(42);
    expect(orderCargoValue({ vip: true, quantity: 3 })).toBe(110);

    const dl1 = warehouseOrderDeadlineFor({ vip: false, quantity: 1, wave: 1 }, 2);
    const dl3 = warehouseOrderDeadlineFor({ vip: false, quantity: 3, wave: 1 }, 2);
    const dl6 = warehouseOrderDeadlineFor({ vip: false, quantity: 6, wave: 3 }, 2);
    expect(dl3).toBeGreaterThan(dl1);
    expect(dl3).toBeLessThan(dl1 * 3);
    expect(dl6).toBeGreaterThan(warehouseOrderDeadlineFor({ vip: false, quantity: 1, wave: 3 }, 2));

    // Em Onda 3 com estoque suficiente, gera pedidos maiores (até 6 unidades), mas nunca acima da oferta
    const g = createGame(LEVEL_2, 2, 123);
    g.phase = "playing";
    g.time = 210;
    g.logistics.delivery.wave = 3;
    seedStoredPallets(g, "lanterna", 6);
    seedStoredPallets(g, "radio", 6);
    seedStoredPallets(g, "controle", 6);

    const spawnedQtys: number[] = [];
    for (let i = 0; i < 6; i++) {
      g.logistics.delivery.nextWarehouseOrderIn = 0.01;
      const beforeIds = new Set(g.logistics.delivery.warehouseOrders.map((o) => o.id));
      stepLogistics(g, 0.05, [{ ...EMPTY_INPUT }, { ...EMPTY_INPUT }]);
      for (const o of g.logistics.delivery.warehouseOrders) {
        if (!beforeIds.has(o.id)) spawnedQtys.push(o.quantity);
      }
      if (g.logistics.delivery.warehouseOrders.length >= 4) {
        g.logistics.delivery.warehouseOrders.pop();
      }
    }
    expect(spawnedQtys.length).toBeGreaterThanOrEqual(3);
    expect(Math.max(...spawnedQtys)).toBeGreaterThanOrEqual(3);

    // Sem estoque e sem caminhões no horizonte, stepWarehouseOrders não cria pedido impossível
    const gDry = createGame(LEVEL_2, 2, 321);
    gDry.phase = "playing";
    gDry.logistics.cargo = [];
    gDry.logistics.delivery.warehouseOrders = [];
    gDry.logistics.delivery.supplierTruck.active = false;
    gDry.logistics.delivery.supplierTruck.nextArriveIn = 120;
    gDry.logistics.delivery.nextWarehouseOrderIn = 0.01;
    stepLogistics(gDry, 0.05, [{ ...EMPTY_INPUT }, { ...EMPTY_INPUT }]);
    expect(gDry.logistics.delivery.warehouseOrders).toHaveLength(0);
  });
});
