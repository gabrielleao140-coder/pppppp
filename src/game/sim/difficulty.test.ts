import { describe, expect, it } from "vitest";
import { contractTarget } from "../missions";
import { T } from "./constants";
import {
  aisleAgvSpecFor,
  blackoutEveryFor,
  difficultyFor,
  difficultySummary,
  epiPenaltyFor,
  maxOrdersFor,
  oilTimingFor,
  orderDeadlineFor,
  orderIntervalFor,
  pressLimitsFor,
  soloAssistFor,
  spawnIntervalFor,
  supplierTruckIntervalFor,
  supplierTruckPalletsFor,
  supplierTruckWindowFor,
  warehouseCargoDeadlineFor,
  warehouseMaxOrdersFor,
  warehouseOrderDeadlineFor,
  warehouseOrderIntervalFor,
  warehousePenaltiesFor,
} from "./difficulty";
import { evolutionSummary, infraction } from "./evolution";
import { createGame, makeItem, place, starsOf, step, tileAt } from "./game";
import { LEVEL_1, level1StarsFor } from "./level1";
import { LEVEL_2, level2StarsFor } from "./level2";
import { PENALTY, deliveryPoints, penaltiesFor, scaleThresholds } from "./scoring";
import { EMPTY_INPUT } from "./types";
import { configureFleet } from "./warehouse";

function runSeconds(g: ReturnType<typeof createGame>, seconds: number) {
  const inputs = g.players.map(() => EMPTY_INPUT);
  const dt = 1 / 20;
  for (let elapsed = 0; elapsed < seconds; elapsed += dt) {
    step(g, dt, inputs);
  }
}

describe("dificuldade por número de jogadores", () => {
  it("usa 2 jogadores como referência 1.00× exata do jogo atual", () => {
    const d2 = difficultyFor(2);
    expect(d2).toEqual({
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
    });
    expect(spawnIntervalFor(T.SPAWN_INTERVAL, 2)).toBe(T.SPAWN_INTERVAL);
    expect(orderDeadlineFor(false, 2)).toBe(T.ORDER_TIME);
    expect(orderDeadlineFor(true, 2)).toBe(T.VIP_TIME);
    expect(orderIntervalFor(LEVEL_1.logistics!.orderInterval, 2)).toBeCloseTo(22 / 1.5, 6);
    expect(maxOrdersFor(2)).toBe(T.MAX_ORDERS);
    expect(pressLimitsFor(2)).toEqual({ warn: T.PRESS_WARN, overtime: T.PRESS_OVERTIME });
    expect(penaltiesFor(2)).toEqual(PENALTY);
    expect(oilTimingFor(LEVEL_1.logistics!.oilInterval, 2)).toEqual({
      first: T.OIL_FIRST,
      interval: LEVEL_1.logistics!.oilInterval,
    });
    expect(blackoutEveryFor(2)).toBe(4);
    expect(epiPenaltyFor(2)).toBe(2);
    expect(level1StarsFor(2)).toEqual(LEVEL_1.stars);
    expect(scaleThresholds(LEVEL_2.stars, 2)).toEqual(LEVEL_2.stars);
    expect(contractTarget(1, 2)).toBe(8);
    expect(contractTarget(2, 2)).toBe(16);
  });

  it("é pura, determinística e monotônica de 1 até 4 jogadores", () => {
    const profiles = [1, 2, 3, 4].map((n) => difficultyFor(n));
    expect(profiles.map((p) => p.badge)).toEqual([
      "Solo · Assistido",
      "Dupla",
      "Grupo · Desafio",
      "Grupo · Desafio",
    ]);

    for (let i = 0; i < 3; i++) {
      const curr = profiles[i]!;
      const next = profiles[i + 1]!;
      expect(curr.spawnInterval).toBeGreaterThan(next.spawnInterval);
      expect(curr.orderTime).toBeGreaterThan(next.orderTime);
      expect(curr.vipTime).toBeGreaterThan(next.vipTime);
      expect(curr.orderInterval).toBeGreaterThan(next.orderInterval);
      expect(curr.pressOvertime).toBeGreaterThan(next.pressOvertime);
      expect(curr.hazardInterval).toBeGreaterThan(next.hazardInterval);

      expect(curr.maxOrders).toBeLessThan(next.maxOrders);
      expect(curr.penaltyScale).toBeLessThan(next.penaltyScale);
      expect(curr.starScale).toBeLessThan(next.starScale);
    }
  });

  it("com a mesma semente, pedidos expirados e pressão de demanda crescem monotonicamente de 1 a 4 jogadores", () => {
    const expiredByCount: number[] = [];
    const totalOrdersByCount: number[] = [];
    const maxActiveOrders: number[] = [];

    for (const count of [1, 2, 3, 4]) {
      const g = createGame(LEVEL_1, count, 1337);
      let peakOrders = g.orders.length;
      const inputs = g.players.map(() => EMPTY_INPUT);
      const dt = 1 / 20;
      for (let t = 0; t < T.COUNTDOWN + 190; t += dt) {
        step(g, dt, inputs);
        if (g.orders.length > peakOrders) peakOrders = g.orders.length;
      }
      expiredByCount.push(g.stats.expired);
      totalOrdersByCount.push(g.orderCount);
      maxActiveOrders.push(peakOrders);
    }

    // Corrige o bug do "=== 2": 3 e 4 jogadores geram mais pedidos que 2, não voltam para 1.
    for (let i = 0; i < 3; i++) {
      expect(totalOrdersByCount[i]!).toBeLessThan(totalOrdersByCount[i + 1]!);
      expect(expiredByCount[i]!).toBeLessThanOrEqual(expiredByCount[i + 1]!);
      expect(maxActiveOrders[i]!).toBeLessThanOrEqual(maxActiveOrders[i + 1]!);
    }
    expect(expiredByCount[0]!).toBeLessThan(expiredByCount[3]!);
    expect(maxActiveOrders).toEqual([3, 4, 5, 6]);
  });

  it("prensa e perigos (óleo/apagão) escalam monotonicamente com a mesma semente", () => {
    const jammedAt61s: boolean[] = [];
    const oilCountAt120s: number[] = [];
    const blackoutThreshold: number[] = [];

    for (const count of [1, 2, 3, 4]) {
      const gPress = createGame(LEVEL_1, count, 4242);
      runSeconds(gPress, T.COUNTDOWN + 0.05);
      const press = tileAt(gPress, 1, 3)!;
      place(gPress, press, makeItem(gPress, "chapa"));
      runSeconds(gPress, T.PRESS_TIME + 6.1);
      jammedAt61s.push(press.state === "jammed");

      const gOil = createGame(LEVEL_1, count, 4242);
      runSeconds(gOil, T.COUNTDOWN + 115);
      oilCountAt120s.push(gOil.oil.length);

      const gBlackout = createGame(LEVEL_1, count, 4242);
      gBlackout.phase = "playing";
      let needed = 0;
      for (let i = 1; i <= 10; i++) {
        infraction(gBlackout, 0, 1, 3, "sem luvas");
        if (gBlackout.extra.blackout > 0) {
          needed = i;
          break;
        }
      }
      blackoutThreshold.push(needed);
    }

    expect(jammedAt61s).toEqual([false, true, true, true]);
    expect(oilCountAt120s[0]!).toBeLessThanOrEqual(oilCountAt120s[1]!);
    expect(oilCountAt120s[1]!).toBeLessThanOrEqual(oilCountAt120s[3]!);
    expect(blackoutThreshold).toEqual([6, 4, 3, 2]);
  });

  it("metas de estrela, contrato e grade permanecem coerentes e 3★ solo é alcançável para destravar AGV", () => {
    const l1Targets = [1, 2, 3, 4].map((n) => level1StarsFor(n));
    const l1Contracts = [1, 2, 3, 4].map((n) => contractTarget(1, n));
    const l2Contracts = [1, 2, 3, 4].map((n) => contractTarget(2, n));

    expect(l1Targets).toEqual([
      [51, 135, 240],
      [102, 270, 480],
      [133, 351, 624],
      [163, 432, 768],
    ]);
    expect(l1Contracts).toEqual([4, 8, 10, 13]);
    expect(l2Contracts).toEqual([8, 16, 21, 26]);

    // Bom jogador solo: 7 entregas rápidas em sequência alcançam 3 estrelas (240 pts) e completam o contrato (4).
    const solo = createGame(LEVEL_1, 1, 1337);
    let score = 0;
    for (let streak = 1; streak <= 7; streak++) {
      score += deliveryPoints({
        product: streak % 2 === 0 ? "radio" : "lanterna",
        timeLeft: orderDeadlineFor(false, 1) * 0.75,
        total: orderDeadlineFor(false, 1),
        vip: streak === 4,
        streak,
      });
    }
    solo.score = score;
    solo.stats.delivered = 7;
    solo.stats.maxCombo = 7;
    expect(starsOf(solo)).toBe(3);

    const sum1 = evolutionSummary(solo);
    expect(sum1.completed).toBe(true);
    expect(sum1.missions[0]?.target).toBe(4);
    expect(sum1.grade).toBe("S");

    // Mesmas 7 entregas com 4 jogadores não atingem 3★ nem o contrato (13).
    const squad = createGame(LEVEL_1, 4, 1337);
    squad.score = score;
    squad.stats.delivered = 7;
    squad.stats.maxCombo = 7;
    expect(starsOf(squad)).toBeLessThan(3);
    const sum4 = evolutionSummary(squad);
    expect(sum4.completed).toBe(false);
    expect(sum4.missions[0]?.target).toBe(13);
    expect(["A", "B", "C"]).toContain(sum4.grade);

    expect(difficultySummary(1).badge).toBe("Solo · Assistido");
    expect(difficultySummary(2).badge).toBe("Dupla");
    expect(difficultySummary(3).badge).toBe("Grupo · Desafio");
    expect(difficultySummary(4).badge).toBe("Grupo · Desafio");
  });

  it("Fase 2 escala monotonicamente de 1 a 4 jogadores e nunca deixa solo mais difícil que dupla", () => {
    const counts = [1, 2, 3, 4] as const;

    const l2Targets = counts.map((n) => level2StarsFor(n));
    expect(l2Targets).toEqual([
      [315, 560, 770],
      [630, 1120, 1540],
      [819, 1456, 2002],
      [1008, 1792, 2464],
    ]);

    for (let i = 0; i < 3; i++) {
      const a = counts[i]!;
      const b = counts[i + 1]!;
      expect(warehouseOrderIntervalFor(1, a)).toBeGreaterThan(warehouseOrderIntervalFor(1, b));
      expect(warehouseMaxOrdersFor(2, a)).toBeLessThanOrEqual(warehouseMaxOrdersFor(2, b));
      expect(warehouseOrderDeadlineFor({ vip: false, quantity: 1, wave: 1 }, a)).toBeGreaterThan(
        warehouseOrderDeadlineFor({ vip: false, quantity: 1, wave: 1 }, b),
      );
      expect(warehouseOrderDeadlineFor({ vip: true, quantity: 1, wave: 2 }, a)).toBeGreaterThan(
        warehouseOrderDeadlineFor({ vip: true, quantity: 1, wave: 2 }, b),
      );
      expect(warehouseCargoDeadlineFor(1, a)).toBeGreaterThan(warehouseCargoDeadlineFor(1, b));
      expect(supplierTruckIntervalFor("unloaded", 1, a)).toBeGreaterThan(
        supplierTruckIntervalFor("unloaded", 1, b),
      );
      expect(supplierTruckWindowFor(1, a)).toBeGreaterThan(supplierTruckWindowFor(1, b));
      expect(supplierTruckPalletsFor(1, a)).toBeLessThanOrEqual(supplierTruckPalletsFor(1, b));

      const agvA = aisleAgvSpecFor(2, a);
      const agvB = aisleAgvSpecFor(2, b);
      expect(agvA.activeCount).toBeLessThanOrEqual(agvB.activeCount);
      expect(agvA.speed).toBeLessThan(agvB.speed);

      const penA = warehousePenaltiesFor(a);
      const penB = warehousePenaltiesFor(b);
      expect(penA.delayedCoinNormal).toBeLessThan(penB.delayedCoinNormal);
      expect(penA.orderExpired).toBeLessThan(penB.orderExpired);
      expect(penA.vehicleInfraction).toBeLessThan(penB.vehicleInfraction);
      expect(penA.truckMissedPallet).toBeLessThan(penB.truckMissedPallet);
      expect(penA.aisleAgvHit).toBeLessThan(penB.aisleAgvHit);
      expect(penA.delayedPointsFactor).toBeGreaterThan(penB.delayedPointsFactor);
    }
  });

  it("simulação da Fase 2 reflete escala monotônica e determinística com mesma semente", () => {
    const firstTruckIn: number[] = [];
    const activeAisleAgvs: number[] = [];
    const aisleStepDist: number[] = [];
    const truckWindows: number[] = [];
    const truckPallets: number[] = [];

    for (const count of [1, 2, 3, 4]) {
      const g = createGame(LEVEL_2, count, 2026);
      const w0 = g.logistics!.delivery;
      firstTruckIn.push(w0.supplierTruck.nextArriveIn);

      runSeconds(g, T.COUNTDOWN + 0.05);
      const ax0 = w0.aisleAgvs[0]!.x;
      const az0 = w0.aisleAgvs[0]!.z;
      runSeconds(g, 1.0);
      aisleStepDist.push(Math.hypot(w0.aisleAgvs[0]!.x - ax0, w0.aisleAgvs[0]!.z - az0));

      runSeconds(g, 14);
      const w = g.logistics!.delivery;
      const active = w.aisleAgvs.filter((a) => a.active);
      activeAisleAgvs.push(active.length);
      truckWindows.push(w.supplierTruck.totalTime);
      truckPallets.push(w.supplierTruck.totalPallets);
    }

    for (let i = 0; i < 3; i++) {
      expect(firstTruckIn[i]!).toBeGreaterThan(firstTruckIn[i + 1]!);
      expect(activeAisleAgvs[i]!).toBeLessThanOrEqual(activeAisleAgvs[i + 1]!);
      expect(aisleStepDist[i]!).toBeLessThan(aisleStepDist[i + 1]!);
      expect(truckWindows[i]!).toBeGreaterThan(truckWindows[i + 1]!);
      expect(truckPallets[i]!).toBeLessThanOrEqual(truckPallets[i + 1]!);
    }

    // Determinismo com mesma semente e modo manual
    const a = createGame(LEVEL_2, 2, 2026, "facil");
    const b = createGame(LEVEL_2, 2, 2026, "facil");
    runSeconds(a, T.COUNTDOWN + 25);
    runSeconds(b, T.COUNTDOWN + 25);
    expect(a.logistics!.delivery.warehouseOrders).toEqual(b.logistics!.delivery.warehouseOrders);
    expect(a.logistics!.delivery.supplierTruck).toEqual(b.logistics!.delivery.supplierTruck);
  });

  it("assistência solo acelera empilhadeira, paleteira e AGV comprado apenas para 1 jogador", () => {
    const s1 = soloAssistFor(1);
    const s2 = soloAssistFor(2);
    expect(s1.active).toBe(true);
    expect(s2.active).toBe(false);
    expect(soloAssistFor(4).active).toBe(false);

    expect(s1.forkliftMaxSpeed).toBeGreaterThan(s2.forkliftMaxSpeed);
    expect(s1.forkliftAccel).toBeGreaterThan(s2.forkliftAccel);
    expect(s1.forkliftLiftSpeed).toBeGreaterThan(s2.forkliftLiftSpeed);
    expect(s1.jackSpeedFactor).toBeGreaterThan(s2.jackSpeedFactor);
    expect(s1.agvSpeedMult).toBeGreaterThan(s2.agvSpeedMult);
    expect(s1.agvWaitMult).toBeLessThan(s2.agvWaitMult);

    // AGV comprado em nível 1 percorre mais caminho em solo do que em dupla no mesmo tempo.
    const soloAgv = createGame(LEVEL_2, 1, 909);
    const duoAgv = createGame(LEVEL_2, 2, 909);
    soloAgv.phase = "playing";
    duoAgv.phase = "playing";
    configureFleet(soloAgv, 1);
    configureFleet(duoAgv, 1);
    const sa = soloAgv.logistics!.delivery.agvs[0]!;
    const da = duoAgv.logistics!.delivery.agvs[0]!;
    sa.waiting = 0;
    da.waiting = 0;
    const x0 = sa.x;
    const z0 = sa.z;
    runSeconds(soloAgv, 0.5);
    runSeconds(duoAgv, 0.5);
    const soloDist = Math.hypot(sa.x - x0, sa.z - z0);
    const duoDist = Math.hypot(da.x - x0, da.z - z0);
    expect(soloDist).toBeGreaterThan(duoDist);

    // Paleteira com carga anda mais rápido no solo do que em dupla.
    const soloWalk = createGame(LEVEL_2, 1, 909);
    const duoWalk = createGame(LEVEL_2, 2, 909);
    soloWalk.phase = "playing";
    duoWalk.phase = "playing";
    soloWalk.logistics!.workers[0]!.jack = 0;
    duoWalk.logistics!.workers[0]!.jack = 0;
    soloWalk.logistics!.jacks[0]!.owner = 0;
    duoWalk.logistics!.jacks[0]!.owner = 0;
    const xStartSolo = soloWalk.players[0]!.pos.x;
    const zStartSolo = soloWalk.players[0]!.pos.z;
    const xStartDuo = duoWalk.players[0]!.pos.x;
    const zStartDuo = duoWalk.players[0]!.pos.z;
    const moveRight = { ...EMPTY_INPUT, moveX: 1 };
    for (let i = 0; i < 10; i++) {
      step(soloWalk, 0.05, [moveRight]);
      step(duoWalk, 0.05, [moveRight, EMPTY_INPUT]);
    }
    const distSolo = Math.hypot(
      soloWalk.players[0]!.pos.x - xStartSolo,
      soloWalk.players[0]!.pos.z - zStartSolo,
    );
    const distDuo = Math.hypot(
      duoWalk.players[0]!.pos.x - xStartDuo,
      duoWalk.players[0]!.pos.z - zStartDuo,
    );
    expect(distSolo).toBeGreaterThan(distDuo);
  });

  it("ajuste manual (Automática, Mais fácil, Padrão, Mais difícil) altera metas, prazos e penalidades nas Fases 1 e 2", () => {
    expect(difficultyFor(2, "padrao")).toEqual(difficultyFor(2, "auto"));
    expect(level1StarsFor(2, "padrao")).toEqual(level1StarsFor(2, "auto"));
    expect(level2StarsFor(2, "padrao")).toEqual(level2StarsFor(2, "auto"));

    // Fase 1
    expect(level1StarsFor(2, "facil")).toEqual([82, 216, 384]);
    expect(level1StarsFor(2, "dificil")).toEqual([122, 324, 576]);
    expect(orderDeadlineFor(false, 2, "facil")).toBeGreaterThan(
      orderDeadlineFor(false, 2, "padrao"),
    );
    expect(orderDeadlineFor(false, 2, "dificil")).toBeLessThan(
      orderDeadlineFor(false, 2, "padrao"),
    );
    expect(penaltiesFor(2, "facil").expired).toBeLessThan(penaltiesFor(2, "padrao").expired);
    expect(penaltiesFor(2, "dificil").expired).toBeGreaterThan(penaltiesFor(2, "padrao").expired);

    // Fase 2
    expect(level2StarsFor(2, "facil")).toEqual([504, 896, 1232]);
    expect(level2StarsFor(2, "dificil")).toEqual([756, 1344, 1848]);
    expect(
      warehouseOrderDeadlineFor({ vip: false, quantity: 1, wave: 1 }, 2, "facil"),
    ).toBeGreaterThan(warehouseOrderDeadlineFor({ vip: false, quantity: 1, wave: 1 }, 2, "padrao"));
    expect(
      warehouseOrderDeadlineFor({ vip: false, quantity: 1, wave: 1 }, 2, "dificil"),
    ).toBeLessThan(warehouseOrderDeadlineFor({ vip: false, quantity: 1, wave: 1 }, 2, "padrao"));
    expect(supplierTruckWindowFor(1, 2, "facil")).toBeGreaterThan(
      supplierTruckWindowFor(1, 2, "padrao"),
    );
    expect(supplierTruckWindowFor(1, 2, "dificil")).toBeLessThan(
      supplierTruckWindowFor(1, 2, "padrao"),
    );
    expect(warehousePenaltiesFor(2, "facil").orderExpired).toBeLessThan(
      warehousePenaltiesFor(2, "padrao").orderExpired,
    );
    expect(warehousePenaltiesFor(2, "dificil").orderExpired).toBeGreaterThan(
      warehousePenaltiesFor(2, "padrao").orderExpired,
    );
    expect(aisleAgvSpecFor(2, 2, "facil").speed).toBeLessThan(
      aisleAgvSpecFor(2, 2, "padrao").speed,
    );
    expect(aisleAgvSpecFor(2, 2, "dificil").speed).toBeGreaterThan(
      aisleAgvSpecFor(2, 2, "padrao").speed,
    );

    const gEasy = createGame(LEVEL_2, 2, 777, "facil");
    const gHard = createGame(LEVEL_2, 2, 777, "dificil");
    expect(gEasy.difficultyMode).toBe("facil");
    expect(gHard.difficultyMode).toBe("dificil");
    expect(gEasy.logistics!.delivery.supplierTruck.nextArriveIn).toBeGreaterThan(
      gHard.logistics!.delivery.supplierTruck.nextArriveIn,
    );
    expect(difficultySummary(1, "facil").modeLabel).toBe("Mais fácil");
    expect(difficultySummary(1, "facil").soloAssist).toBe(true);
  });
});
