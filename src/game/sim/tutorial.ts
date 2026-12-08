// Roteiro guiado dos 2 treinos jogáveis (fábrica e armazém).
// Pure TypeScript — sem React e sem three.js.
import { T } from "./constants";
import type { Game } from "./game";
import type { EventTarget } from "./hints";
import { isProduct } from "./items";
import { FORK_LEVEL2_MIN, oldestFefoCargo, targetAlignmentInfo } from "./logistics";
import { estimateTerminalDispatch } from "./warehouse";
import type {
  Item,
  ItemKind,
  LabelColor,
  ProductKind,
  TerminalPreviewSnapshot,
  Tile,
  TransportModal,
} from "./types";
import {
  AGV_CONTROL,
  MODAL_STATIONS,
  SUPPLIER_DOCK,
  TERMINAL_POINT,
  ZONES,
} from "./warehouseWorld";

export interface TutorialStepSnapshot {
  id: string;
  title: string;
  text: string;
  done: boolean;
}

export interface TutorialHudState {
  levelIndex: 0 | 1;
  title: string;
  stepIndex: number;
  totalSteps: number;
  steps: TutorialStepSnapshot[];
  done: boolean;
  skipped: boolean;
}

export interface TutorialState {
  levelIndex: 0 | 1;
  stepIndex: number;
  completedIds: string[];
  done: boolean;
  skipped: boolean;
  allowPressJam: boolean;
  subPhase: number;
  crossedDoor: boolean;
  targetFefoId: number;
  preparedStep: number;
  baseline: {
    delivered: number;
    wasted: number;
    infractions: number;
    lightsOff: number;
    stored: number;
    expedited: number;
    distributed: number;
    shipments: number;
  };
  dist: {
    urgentOrderId: number;
    largeOrderId: number;
    baselinePreviewKey: string;
    selectedUrgentOrder: boolean;
    initialModal: TransportModal;
    seenModals: TransportModal[];
    comparedFast: boolean;
    comparedLarge: boolean;
    seenMixed: boolean;
    seenFullLoad: boolean;
    dispatchedInStep: boolean;
    dispatchedAt: number;
  };
}

interface TutorialStepDef {
  id: string;
  title: string;
  text: string;
  prepare?: (g: Game, t: TutorialState) => void;
  maintain?: (g: Game, t: TutorialState) => void;
  isDone: (g: Game, t: TutorialState) => boolean;
  target: (g: Game, t: TutorialState) => EventTarget | null;
}

const TRAINING_TITLES: Record<0 | 1, string> = {
  0: "Treino 1 · Fábrica",
  1: "Treino 2 · Armazém",
};

const DIST_DOOR_TARGET = { x: 13.5, z: 6.5 } as const;

function tileAtRaw(g: Game, x: number, z: number): Tile | undefined {
  if (x < 0 || z < 0 || x >= g.w || z >= g.h) return undefined;
  return g.tiles[z * g.w + x];
}

function addTutorialItem(g: Game, kind: ItemKind, extra: Partial<Item> = {}): Item {
  const it: Item = {
    id: g.nextItemId++,
    kind,
    pos: { x: 0, y: 0, z: 0 },
    onFloor: false,
    ...extra,
  };
  g.items.set(it.id, it);
  g.itemsVersion++;
  return it;
}

function findTileWithItem(g: Game, pred: (t: Tile) => boolean): Tile | undefined {
  return g.tiles.find(pred);
}

function ensureFactoryOrder(g: Game, product: ProductKind, color: LabelColor) {
  if (g.orders.some((o) => o.product === product && o.color === color)) return;
  g.orders = [
    {
      id: g.nextOrderId++,
      product,
      color,
      timeLeft: 999,
      total: 999,
      vip: false,
    },
  ];
}

function freeFactoryHandOntoCounter(g: Game) {
  const p1 = g.players[0];
  if (!p1?.held) return;
  const held = p1.held;
  p1.held = null;
  const counter =
    tileAtRaw(g, 6, 1) ??
    tileAtRaw(g, 3, 5) ??
    g.tiles.find((t) => t.kind === "counter" && !t.item);
  if (counter && !counter.item) {
    held.onFloor = false;
    counter.item = held;
    held.pos.x = counter.x;
    held.pos.y = 0.9;
    held.pos.z = counter.z;
  } else {
    held.onFloor = true;
    held.pos.x = p1.pos.x;
    held.pos.z = p1.pos.z;
    held.pos.y = 0.1;
  }
}

function findBoxAnywhere(g: Game) {
  const p1 = g.players[0];
  if (p1?.held?.kind === "caixa") return p1.held;
  for (const t of g.tiles) {
    if (t.item?.kind === "caixa") return t.item;
    if (t.item2?.kind === "caixa") return t.item2;
  }
  for (const it of g.items.values()) {
    if (it.kind === "caixa") return it;
  }
  for (const d of g.extra.docks) {
    if (d.cargo[0]?.item.kind === "caixa") return d.cargo[0].item;
  }
  return null;
}

function findProductAnywhere(g: Game): { x: number; z: number } | null {
  const p1 = g.players[0];
  if (p1?.held && isProduct(p1.held.kind)) return { x: p1.pos.x, z: p1.pos.z };
  for (const t of g.tiles) {
    if (t.item && isProduct(t.item.kind)) return { x: t.x, z: t.z };
    if (t.item2 && isProduct(t.item2.kind)) return { x: t.x, z: t.z };
  }
  for (const it of g.items.values()) {
    if (it.onFloor && isProduct(it.kind)) return { x: it.pos.x, z: it.pos.z };
  }
  return null;
}

function findKindCoord(g: Game, kind: string): { x: number; z: number } | null {
  for (const t of g.tiles) {
    if (t.item?.kind === kind || t.item2?.kind === kind) return { x: t.x, z: t.z };
  }
  for (const it of g.items.values()) {
    if (it.onFloor && it.kind === kind) return { x: it.pos.x, z: it.pos.z };
  }
  return null;
}

// ---------- TREINO 1 · FÁBRICA ----------

const FACTORY_STEPS: TutorialStepDef[] = [
  {
    id: "move_pick",
    title: "Mover e pegar na esteira",
    text: "Mova até a esteira (WASD) e pegue uma chapa usando Espaço.\nCom Kanban (Oficina Nv. 1+), a esteira puxa só o que os pedidos precisam e o quadro mostra A fazer → Em produção → Embalado → Entregue.\nNo Nv. 2 exibe o limite de WIP (6) e no Nv. 3 pisca sobre a estação o item que falta.",
    prepare(g) {
      g.orders = [
        {
          id: g.nextOrderId++,
          product: "radio",
          color: "azul",
          timeLeft: 999,
          total: 999,
          vip: false,
        },
      ];
      const belt4 = tileAtRaw(g, 4, 1);
      if (belt4 && !belt4.item) {
        belt4.item = addTutorialItem(g, "chapa");
        belt4.slide = 0.5;
      }
      const belt2 = tileAtRaw(g, 2, 1);
      if (belt2 && !belt2.item) {
        belt2.item = addTutorialItem(g, "placa");
        belt2.slide = 0.5;
      }
    },
    isDone(g) {
      const p1 = g.players[0];
      return Boolean(p1?.held?.kind === "chapa");
    },
    target(g) {
      const chapa = findKindCoord(g, "chapa") ?? { x: 4, z: 1 };
      return { kind: "tutorial", x: chapa.x, z: chapa.z, label: "Pegar chapa (Espaço)" };
    },
  },
  {
    id: "press_carcaca",
    title: "Prensa: chapa → carcaça",
    text: "Coloque a chapa na prensa (P) com Espaço, aguarde 4 s virar carcaça e pegue-a.",
    prepare(g) {
      const p1 = g.players[0];
      const hasChapaOrCarcaca =
        p1?.held?.kind === "chapa" ||
        p1?.held?.kind === "carcaca" ||
        Boolean(findKindCoord(g, "chapa")) ||
        Boolean(findKindCoord(g, "carcaca"));
      if (!hasChapaOrCarcaca) {
        const c = tileAtRaw(g, 3, 5);
        if (c && !c.item) c.item = addTutorialItem(g, "chapa");
      }
    },
    isDone(g) {
      const p1 = g.players[0];
      if (p1?.held?.kind === "carcaca") return true;
      return g.tiles.some(
        (t) =>
          (t.kind === "assembly" || t.kind === "counter") &&
          (t.item?.kind === "carcaca" || t.item2?.kind === "carcaca"),
      );
    },
    target(g) {
      const p1 = g.players[0];
      const workingOrDone = findTileWithItem(
        g,
        (t) => t.kind === "press" && (t.item?.kind === "chapa" || t.item?.kind === "carcaca"),
      );
      if (workingOrDone) {
        return {
          kind: "tutorial",
          x: workingOrDone.x,
          z: workingOrDone.z,
          label: workingOrDone.item?.kind === "carcaca" ? "Pegar carcaça" : "Aguarde a prensa",
        };
      }
      if (p1?.held?.kind === "chapa") {
        return { kind: "tutorial", x: 1, z: 3, label: "Colocar na prensa (P)" };
      }
      const chapa = findKindCoord(g, "chapa") ?? { x: 4, z: 1 };
      return { kind: "tutorial", x: chapa.x, z: chapa.z, label: "Pegar chapa" };
    },
  },
  {
    id: "weld_placa",
    title: "Solda na bancada",
    text: "Deixe a carcaça na bancada/montagem, pegue uma placa, ponha na solda (S) e segure E até soldar.",
    prepare(g) {
      const hasPlaca =
        g.players[0]?.held?.kind === "placa" ||
        Boolean(findKindCoord(g, "placa")) ||
        Boolean(findKindCoord(g, "placa_soldada"));
      if (!hasPlaca) {
        const belt = tileAtRaw(g, 3, 1) ?? tileAtRaw(g, 2, 1);
        if (belt && !belt.item) {
          belt.item = addTutorialItem(g, "placa");
          belt.slide = 0.5;
        } else {
          const cnt = tileAtRaw(g, 3, 7);
          if (cnt && !cnt.item) cnt.item = addTutorialItem(g, "placa");
        }
      }
    },
    isDone(g) {
      const p1 = g.players[0];
      if (p1?.held?.kind === "placa_soldada") return true;
      return g.tiles.some(
        (t) =>
          (t.kind === "weld" || t.kind === "assembly" || t.kind === "counter") &&
          (t.item?.kind === "placa_soldada" || t.item2?.kind === "placa_soldada"),
      );
    },
    target(g) {
      const p1 = g.players[0];
      const weldReady = findTileWithItem(g, (t) => t.kind === "weld" && t.item?.kind === "placa");
      if (weldReady) {
        return { kind: "tutorial", x: weldReady.x, z: weldReady.z, label: "Segure E para soldar" };
      }
      if (p1?.held?.kind === "placa") {
        return { kind: "tutorial", x: 2, z: 8, label: "Colocar na solda (S)" };
      }
      if (p1?.held?.kind === "carcaca") {
        return { kind: "tutorial", x: 3, z: 5, label: "Deixar carcaça na bancada" };
      }
      const placa = findKindCoord(g, "placa") ?? { x: 3, z: 1 };
      return { kind: "tutorial", x: placa.x, z: placa.z, label: "Pegar placa" };
    },
  },
  {
    id: "assemble_product",
    title: "Montagem do produto",
    text: "Leve carcaça + placa soldada à bancada de montagem (M) e segure E para montar o produto.",
    prepare(g) {
      const p1 = g.players[0];
      const hasCarcaca = p1?.held?.kind === "carcaca" || Boolean(findKindCoord(g, "carcaca"));
      if (!hasCarcaca) {
        const cnt = tileAtRaw(g, 6, 1) ?? tileAtRaw(g, 3, 5);
        if (cnt && !cnt.item) cnt.item = addTutorialItem(g, "carcaca");
      }
      const hasSolda =
        p1?.held?.kind === "placa_soldada" || Boolean(findKindCoord(g, "placa_soldada"));
      if (!hasSolda) {
        const w = tileAtRaw(g, 2, 8);
        if (w && !w.item) w.item = addTutorialItem(g, "placa_soldada");
      }
    },
    isDone(g) {
      const p1 = g.players[0];
      if (p1?.held && isProduct(p1.held.kind)) return true;
      return Boolean(findProductAnywhere(g));
    },
    target(g) {
      const p1 = g.players[0];
      const readyBench = g.tiles.find(
        (t) => t.kind === "assembly" && Boolean(t.item) && Boolean(t.item2),
      );
      if (readyBench) {
        return {
          kind: "tutorial",
          x: readyBench.x,
          z: readyBench.z,
          label: "Segure E para montar",
        };
      }
      if (
        p1?.held?.kind === "carcaca" ||
        p1?.held?.kind === "placa_soldada" ||
        p1?.held?.kind === "bateria"
      ) {
        return { kind: "tutorial", x: 8, z: 1, label: "Colocar na montagem (M)" };
      }
      const benchOne = g.tiles.find((t) => t.kind === "assembly" && Boolean(t.item) && !t.item2);
      if (benchOne?.item?.kind === "carcaca") {
        const solda = findKindCoord(g, "placa_soldada");
        if (solda)
          return { kind: "tutorial", x: solda.x, z: solda.z, label: "Pegar placa soldada" };
      }
      const nextComp = findKindCoord(g, "placa_soldada") ??
        findKindCoord(g, "carcaca") ?? { x: 8, z: 1 };
      return { kind: "tutorial", x: nextComp.x, z: nextComp.z, label: "Levar peças à montagem" };
    },
  },
  {
    id: "pack_product",
    title: "Embaladora",
    text: "Coloque o produto pronto na embaladora (E) com Espaço e segure E até virar uma caixa.",
    prepare(g) {
      if (!findProductAnywhere(g) && !findBoxAnywhere(g)) {
        const m = tileAtRaw(g, 8, 1);
        if (m && !m.item) m.item = addTutorialItem(g, "radio");
      }
    },
    isDone(g) {
      return Boolean(findBoxAnywhere(g));
    },
    target(g) {
      const p1 = g.players[0];
      const packerLoaded = g.tiles.find(
        (t) => t.kind === "packer" && t.item && isProduct(t.item.kind),
      );
      if (packerLoaded) {
        return {
          kind: "tutorial",
          x: packerLoaded.x,
          z: packerLoaded.z,
          label: "Segure E para embalar",
        };
      }
      if (p1?.held && isProduct(p1.held.kind)) {
        return { kind: "tutorial", x: 12, z: 1, label: "Colocar na embaladora (E)" };
      }
      const prod = findProductAnywhere(g) ?? { x: 8, z: 1 };
      return { kind: "tutorial", x: prod.x, z: prod.z, label: "Pegar produto pronto" };
    },
  },
  {
    id: "label_box",
    title: "Etiquetadora",
    text: "Leve a caixa à etiquetadora Azul (A) para aplicar a etiqueta correspondente ao pedido.",
    prepare(g) {
      let box = findBoxAnywhere(g);
      if (!box) {
        const cnt = tileAtRaw(g, 12, 3) ?? tileAtRaw(g, 10, 3);
        box = addTutorialItem(g, "caixa", { product: "radio", label: null });
        if (cnt && !cnt.item) cnt.item = box;
      }
      ensureFactoryOrder(g, box.product ?? "radio", box.label ?? "azul");
    },
    isDone(g) {
      const box = findBoxAnywhere(g);
      return Boolean(box && box.label);
    },
    target(g) {
      const p1 = g.players[0];
      const workingLabeler = g.tiles.find(
        (t) => t.kind === "labeler" && t.item?.kind === "caixa" && !t.item.label,
      );
      if (workingLabeler) {
        return {
          kind: "tutorial",
          x: workingLabeler.x,
          z: workingLabeler.z,
          label: "Etiquetando...",
        };
      }
      if (p1?.held?.kind === "caixa" && !p1.held.label) {
        return { kind: "tutorial", x: 9, z: 8, label: "Etiquetadora Azul (A)" };
      }
      const pos = findKindCoord(g, "caixa") ?? { x: 12, z: 1 };
      return { kind: "tutorial", x: pos.x, z: pos.z, label: "Pegar caixa" };
    },
  },
  {
    id: "deliver_dock",
    title: "Despachar na doca da cor certa",
    text: "Leve a caixa etiquetada até a doca da mesma cor (B = Azul / O = Laranja) e aguarde o embarque.",
    prepare(g, st) {
      let box = findBoxAnywhere(g);
      if (!box) {
        const cnt = tileAtRaw(g, 12, 6);
        box = addTutorialItem(g, "caixa", { product: "radio", label: "azul" });
        if (cnt && !cnt.item) cnt.item = box;
      }
      if (!box.label) box.label = "azul";
      ensureFactoryOrder(g, box.product ?? "radio", box.label);
      const dockColor = box.label;
      for (const d of g.extra.docks) {
        const dtile = g.tiles[d.tile];
        if (dtile?.color === dockColor) d.active = true;
      }
      st.baseline.delivered = g.stats.delivered;
    },
    isDone(g, st) {
      return g.stats.delivered > st.baseline.delivered;
    },
    target(g) {
      const p1 = g.players[0];
      const boarding = g.extra.docks.find((d) => d.phase === "boarding" || d.cargo.length > 0);
      if (boarding) {
        const t = g.tiles[boarding.tile];
        if (t) return { kind: "tutorial", x: t.x, z: t.z, label: "Aguarde embarque" };
      }
      if (p1?.held?.kind === "caixa" && p1.held.label) {
        const dock = g.tiles.find((t) => t.kind === "dock" && t.color === p1.held?.label);
        if (dock) {
          return {
            kind: "tutorial",
            x: dock.x,
            z: dock.z,
            label: `Doca ${dock.color === "azul" ? "Azul (B)" : "Laranja (O)"}`,
          };
        }
      }
      const boxPos = findKindCoord(g, "caixa") ?? { x: 9, z: 8 };
      return { kind: "tutorial", x: boxPos.x, z: boxPos.z, label: "Pegar caixa etiquetada" };
    },
  },
  {
    id: "equip_epi",
    title: "Vestir EPIs no armário",
    text: "Vá até o armário de EPIs (Q) e aperte E para vestir luvas, máscara de solda e botas (proteção e velocidade ×1,3).",
    prepare(g) {
      const w0 = g.extra.workers[0];
      if (w0) w0.equipment = { luvas: 0, mascara: 0, botas: 0 };
    },
    isDone(g) {
      const w0 = g.extra.workers[0];
      return Boolean(
        w0 && w0.equipment.luvas > 0 && w0.equipment.mascara > 0 && w0.equipment.botas > 0,
      );
    },
    target() {
      return { kind: "tutorial", x: 6, z: 7, label: "Armário EPI (Q · E)" };
    },
  },
  {
    id: "infraction_power",
    title: "Infração e quadro elétrico",
    text: "Use a solda (S) sem máscara (E) para apagar a luz por infração; depois segure E por 2 s no quadro (R).",
    prepare(g, st) {
      st.subPhase = 0;
      st.baseline.infractions = g.extra.infractions;
      st.baseline.lightsOff = g.extra.lightsOff;
      g.extra.blackout = 0;
      for (const z of g.extra.zones) {
        z.strikes = 2;
        z.state = "fraca";
        z.repair = 0;
      }
      const w0 = g.extra.workers[0];
      if (w0) {
        w0.equipment.mascara = 0;
        w0.lastUnsafe = -1;
        w0.unsafeUntil = 0;
      }
      freeFactoryHandOntoCounter(g);
      const weld = tileAtRaw(g, 2, 8);
      if (weld && !weld.item) weld.item = addTutorialItem(g, "placa");
    },
    maintain(g, st) {
      if (
        st.subPhase === 0 &&
        g.extra.infractions > st.baseline.infractions &&
        (g.extra.lightsOff > st.baseline.lightsOff ||
          g.extra.blackout > 0 ||
          g.extra.zones.some((z) => z.state === "apagada"))
      ) {
        st.subPhase = 1;
      }
    },
    isDone(g, st) {
      return (
        st.subPhase === 1 &&
        g.extra.blackout <= 0 &&
        g.extra.zones.every((z) => z.state === "acesa" && z.strikes === 0)
      );
    },
    target(g, st) {
      if (st.subPhase === 0) {
        return { kind: "tutorial", x: 2, z: 8, label: "Infração na solda (E)" };
      }
      const panel = g.tiles.find((t) => t.kind === "panel") ?? { x: 6, z: 2 };
      return { kind: "panel", x: panel.x, z: panel.z, label: "Ligar o quadro (R)" };
    },
  },
  {
    id: "clean_oil",
    title: "Limpar poça de óleo",
    text: "Aproxime-se da poça de óleo de mãos vazias e aperte E por 1,5 s para limpar.",
    prepare(g) {
      freeFactoryHandOntoCounter(g);
      if (g.oil.length === 0) g.oil.push({ x: 4, z: 4, t: 1 });
    },
    isDone(g) {
      return g.oil.length === 0;
    },
    target(g) {
      const oil = g.oil[0] ?? { x: 4, z: 4 };
      return { kind: "oil", x: oil.x, z: oil.z, label: "Limpar óleo (E)" };
    },
  },
  {
    id: "unjam_press",
    title: "Destravar prensa (sucata → lixeira)",
    text: "A prensa travou com sucata! Pegue a sucata da prensa (P) com Espaço e jogue na lixeira (X).",
    prepare(g, st) {
      st.allowPressJam = true;
      st.baseline.wasted = g.stats.wasted;
      freeFactoryHandOntoCounter(g);
      const press = tileAtRaw(g, 1, 5);
      if (press) {
        press.item = addTutorialItem(g, "sucata");
        press.state = "jammed";
        press.overtime = T.PRESS_OVERTIME;
        press.progress = 0;
      }
    },
    isDone(g, st) {
      const p1 = g.players[0];
      const jammed = g.tiles.some(
        (t) => t.kind === "press" && (t.state === "jammed" || t.item?.kind === "sucata"),
      );
      const floorSucata = Array.from(g.items.values()).some(
        (it) => it.onFloor && it.kind === "sucata",
      );
      return (
        !jammed &&
        !floorSucata &&
        p1?.held?.kind !== "sucata" &&
        g.stats.wasted > st.baseline.wasted
      );
    },
    target(g) {
      const p1 = g.players[0];
      if (p1?.held?.kind === "sucata") {
        return { kind: "press_trash", x: 1, z: 7, label: "Levar à lixeira (X)" };
      }
      const jammed = g.tiles.find(
        (t) => t.kind === "press" && (t.state === "jammed" || t.item?.kind === "sucata"),
      );
      if (jammed)
        return { kind: "press_sucata", x: jammed.x, z: jammed.z, label: "Tirar sucata (P)" };
      const floor = findKindCoord(g, "sucata");
      if (floor) return { kind: "press_sucata", x: floor.x, z: floor.z, label: "Pegar sucata" };
      return { kind: "press_trash", x: 1, z: 7, label: "Levar à lixeira (X)" };
    },
  },
  {
    id: "door_forklift",
    title: "Porta automática e empilhadeira",
    text: "Atravesse a porta automática (D) e chegue ao ponto marcado desviando da empilhadeira.",
    prepare(g, st) {
      st.crossedDoor = (g.players[0]?.pos.x ?? 0) >= 7.2;
      g.door.open = true;
      g.door.t = Math.max(g.door.t, 4);
    },
    maintain(g, st) {
      if ((g.players[0]?.pos.x ?? 0) >= 7.2) st.crossedDoor = true;
    },
    isDone(g, st) {
      const p1 = g.players[0];
      if (!p1) return false;
      return (
        st.crossedDoor &&
        Math.hypot(p1.pos.x - DIST_DOOR_TARGET.x, p1.pos.z - DIST_DOOR_TARGET.z) <= 1.6 &&
        p1.stunT <= 0
      );
    },
    target(_g, st) {
      if (!st.crossedDoor) {
        return { kind: "tutorial", x: 7, z: 4, label: "Passar pela porta (D)" };
      }
      return {
        kind: "tutorial",
        x: DIST_DOOR_TARGET.x,
        z: DIST_DOOR_TARGET.z,
        label: "Desviar da empilhadeira",
      };
    },
  },
];

// ---------- TREINO 2 · ARMAZÉM ----------

function setupWarehouseTrainingScene(g: Game) {
  const s = g.logistics;
  const d = s.delivery;
  for (const slot of s.slots) {
    slot.cargo = -1;
    delete slot.stagedBy;
  }
  s.workers.forEach((w) => {
    w.vehicle = null;
    w.jack = -1;
    w.carrying = -1;
    w.stamina = 1;
    w.sprinting = false;
  });
  s.jacks.forEach((j, idx) => {
    j.owner = -1;
    j.cargo = -1;
    j.recentDrop = null;
    j.x = ZONES.bloco.x0 + idx * 2;
    j.z = ZONES.expedicao.z0 + 1;
  });
  s.forklift.driver = -1;
  s.forklift.cargo = -1;
  s.forklift.forkHeight = 0.2;
  s.forklift.speed = 0;
  s.forklift.recentDrop = null;
  d.warehouseOrders = [];
  d.flashObjective = null;
  d.supplierTruck.active = false;
  d.activeShipments = [];
  d.terminalUsers = g.players.map(() => false);

  s.cargo = [
    {
      id: 1,
      x: 5,
      y: 0.22,
      z: 16,
      modal: "rodoviario",
      product: "lanterna",
      size: "palete",
      status: "recebimento",
      holder: null,
      slot: -1,
      storedOnce: false,
      cooldown: 0,
      deadline: g.time + 25,
    },
    {
      id: 2,
      x: 5,
      y: 0.22,
      z: 19,
      modal: "rodoviario",
      product: "lanterna",
      size: "palete",
      status: "recebimento",
      holder: null,
      slot: -1,
      storedOnce: false,
      cooldown: 0,
      deadline: g.time + 85,
    },
  ];
  s.nextCargo = 3;
}

function previewKey(p: TerminalPreviewSnapshot | null | undefined): string {
  if (!p) return "";
  const lines = [...p.lines]
    .filter((l) => l.quantity > 0)
    .sort((a, b) => a.product.localeCompare(b.product))
    .map((l) => `${l.product}:${l.quantity}`)
    .join(",");
  return `${p.modal}|${lines}|${p.selectedOrderId ?? ""}`;
}

function ensureDistributionTrainingData(g: Game, st: TutorialState) {
  const s = g.logistics;
  const d = s.delivery;
  const wantedStored: Record<ProductKind, number> = {
    lanterna: 1,
    radio: 4,
    controle: 2,
  };
  for (const product of ["lanterna", "radio", "controle"] as const) {
    let have = s.cargo.filter(
      (c) =>
        !c.holder &&
        c.product === product &&
        (c.status === "armazenado" || c.status === "embarque"),
    ).length;
    while (have < wantedStored[product]) {
      const slotIdx = s.slots.findIndex(
        (q) =>
          (q.kind === "bloco" || q.kind === "porta_paletes") &&
          q.product === product &&
          q.level === 0 &&
          q.cargo < 0,
      );
      const slot = slotIdx >= 0 ? s.slots[slotIdx] : undefined;
      if (!slot) break;
      const id = s.nextCargo++;
      slot.cargo = id;
      s.cargo.push({
        id,
        x: slot.x,
        y: 0.22,
        z: slot.z,
        modal: "rodoviario",
        product,
        size: "palete",
        status: "armazenado",
        holder: null,
        slot: slotIdx,
        storedOnce: true,
        cooldown: 0,
        deadline: g.time + 120,
      });
      have++;
    }
  }

  let urgent = d.warehouseOrders.find((o) => o.product === "controle" && o.vip);
  let large = d.warehouseOrders.find((o) => o.product === "radio" && o.quantity >= 4);
  if (!urgent || !large) {
    const urgentOrder = {
      id: d.nextWarehouseOrderId++,
      product: "controle" as const,
      quantity: 1,
      fulfilled: 0,
      timeLeft: 12,
      total: 30,
      vip: true,
      wave: 1 as const,
      value: 42,
    };
    const largeOrder = {
      id: d.nextWarehouseOrderId++,
      product: "radio" as const,
      quantity: 4,
      fulfilled: 0,
      timeLeft: 30,
      total: 60,
      vip: false,
      wave: 2 as const,
      value: 100,
    };
    d.warehouseOrders = [urgentOrder, largeOrder];
    urgent = urgentOrder;
    large = largeOrder;
  }
  st.dist.urgentOrderId = urgent.id;
  st.dist.largeOrderId = large.id;
}

const WAREHOUSE_STEPS: TutorialStepDef[] = [
  {
    id: "wh_receive",
    title: "Receber palete no Recebimento",
    text: "Pegue a paleteira amarela (A) com E, vá ao Recebimento e pegue o palete de Lanterna com Espaço.",
    prepare(g) {
      if (g.logistics.cargo.length === 0) setupWarehouseTrainingScene(g);
    },
    isDone(g) {
      const s = g.logistics;
      const w0 = s.workers[0];
      if (!w0) return false;
      if (w0.jack >= 0 && (s.jacks[w0.jack]?.cargo ?? -1) >= 0) return true;
      if (w0.vehicle === "empilhadeira" && s.forklift.driver === 0 && s.forklift.cargo >= 0)
        return true;
      return s.cargo.some((c) => c.storedOnce);
    },
    target(g) {
      const s = g.logistics;
      const w0 = s.workers[0];
      if (!w0 || (w0.jack < 0 && w0.vehicle !== "empilhadeira")) {
        const jack = s.jacks.find((j) => j.product === "lanterna") ?? s.jacks[0];
        if (jack) return { kind: "tutorial", x: jack.x, z: jack.z, label: "Pegar paleteira (E)" };
      }
      const pallet = s.cargo.find((c) => !c.holder && !c.storedOnce);
      if (pallet) {
        return { kind: "tutorial", x: pallet.x, z: pallet.z, label: "Pegar palete (Espaço)" };
      }
      return {
        kind: "tutorial",
        x: SUPPLIER_DOCK.x + 2,
        z: 16,
        label: "Recebimento",
      };
    },
  },
  {
    id: "wh_store_bloco",
    title: "Guardar no Bloco com a paleteira",
    text: "Leve o palete com a paleteira até o Bloco A (Lanterna), alinhe na vaga do fundo e aperte Espaço.",
    prepare(g, st) {
      st.baseline.stored = g.logistics.stored;
    },
    isDone(g) {
      const s = g.logistics;
      return s.cargo.some(
        (c) => c.slot >= 0 && s.slots[c.slot]?.kind === "bloco" && c.stagedBy === 0,
      );
    },
    target(g) {
      const s = g.logistics;
      const info = targetAlignmentInfo(g, 0);
      if (info && info.level === 0) {
        return { kind: "tutorial", x: info.x, z: info.z, label: info.label };
      }
      const held = s.cargo.find((c) => !c.holder && !c.storedOnce);
      if (
        held &&
        (s.workers[0]?.jack ?? -1) >= 0 &&
        (s.jacks[s.workers[0]!.jack]?.cargo ?? -1) < 0
      ) {
        return { kind: "tutorial", x: held.x, z: held.z, label: "Pegar palete (Espaço)" };
      }
      return { kind: "tutorial", x: 12.6, z: 4.6, label: "Bloco A · fundo" };
    },
  },
  {
    id: "wh_forklift_l2",
    title: "Empilhadeira e Nível 2",
    text: "Solte a paleteira (E), entre na empilhadeira (E), pegue outro palete, suba o garfo > 0,9 m (R) e guarde no Nível 2.",
    prepare(g) {
      const s = g.logistics;
      const freeRecv = s.cargo.some((c) => !c.holder && !c.storedOnce);
      if (!freeRecv) {
        s.cargo.push({
          id: s.nextCargo++,
          x: 6,
          y: 0.22,
          z: 19,
          modal: "rodoviario",
          product: "lanterna",
          size: "palete",
          status: "recebimento",
          holder: null,
          slot: -1,
          storedOnce: false,
          cooldown: 0,
          deadline: g.time + 90,
        });
      }
    },
    isDone(g) {
      return g.logistics.slots.some((q) => q.level === 1 && q.cargo >= 0);
    },
    target(g) {
      const s = g.logistics;
      const w0 = s.workers[0];
      if (w0?.vehicle !== "empilhadeira") {
        return {
          kind: "tutorial",
          x: s.forklift.x,
          z: s.forklift.z,
          label: "Entrar na empilhadeira (E)",
        };
      }
      if (s.forklift.cargo < 0) {
        const pallet = s.cargo.find((c) => !c.holder && !c.storedOnce) ?? s.cargo[0];
        if (pallet)
          return { kind: "tutorial", x: pallet.x, z: pallet.z, label: "Pegar palete (Espaço)" };
      }
      const cargo = s.cargo.find((c) => c.id === s.forklift.cargo);
      const l2 =
        s.slots.find(
          (q) =>
            q.level === 1 &&
            q.cargo < 0 &&
            (!cargo || q.product === cargo.product) &&
            (q.kind === "portaPaletes" ||
              s.slots.some(
                (b) =>
                  b.kind === "bloco" &&
                  b.product === q.product &&
                  b.col === q.col &&
                  b.depth === q.depth &&
                  b.level === 0 &&
                  b.cargo >= 0,
              )),
        ) ?? s.slots.find((q) => q.kind === "portaPaletes" && q.level === 1);
      if (l2) {
        const label =
          s.forklift.forkHeight <= FORK_LEVEL2_MIN
            ? "Suba garfo > 0,9m (R)"
            : "Guardar Nível 2 (Espaço)";
        return {
          kind: "tutorial",
          x: l2.x,
          z: l2.kind === "portaPaletes" ? l2.z + 1.0 : l2.z,
          label,
        };
      }
      return null;
    },
  },
  {
    id: "wh_fefo",
    title: "Etiqueta FEFO (mais antigo)",
    text: "Veja o destaque FEFO no palete mais antigo a vencer e retire-o da armazenagem.",
    prepare(g, st) {
      const s = g.logistics;
      // Garante que o palete mais antigo armazenado esteja acessível (nível 2 ou sem bloqueio LIFO).
      const accessible =
        s.cargo.find((c) => c.storedOnce && c.slot >= 0 && s.slots[c.slot]?.level === 1) ??
        oldestFefoCargo(s, true) ??
        s.cargo.find((c) => c.status !== "expedido");
      for (const c of s.cargo) {
        c.deadline = g.time + 95;
      }
      if (accessible) {
        accessible.deadline = g.time + 18;
        st.targetFefoId = accessible.id;
      }
    },
    isDone(g, st) {
      const s = g.logistics;
      const target = s.cargo.find((c) => c.id === st.targetFefoId) ?? oldestFefoCargo(s, true);
      if (!target) return false;
      if (target.status === "expedido") return true;
      if (target.holder?.type === "forklift" && s.forklift.driver === 0) return true;
      if (target.holder?.type === "jack" && s.jacks[target.holder.id]?.owner === 0) return true;
      return false;
    },
    target(g, st) {
      const s = g.logistics;
      const c = s.cargo.find((x) => x.id === st.targetFefoId) ?? oldestFefoCargo(s, true);
      if (!c) return null;
      return { kind: "fefo", x: c.x, z: c.z, label: "Retirar palete FEFO" };
    },
  },
  {
    id: "wh_open_terminal",
    title: "Abrir o Terminal de Distribuição",
    text: "Vá a pé até o Terminal na zona Expedição (segure Shift, Q ou B/RB para correr mais rápido, cuidando com AGVs nos corredores) e aperte E para abrir o painel.",
    prepare(g, st) {
      const s = g.logistics;
      const d = s.delivery;
      st.baseline.expedited = s.expedited;
      const w0 = s.workers[0];
      if (w0?.vehicle === "empilhadeira") {
        w0.vehicle = null;
        s.forklift.driver = -1;
      }
      if (w0 && w0.jack >= 0) {
        const j = s.jacks[w0.jack];
        if (j) j.owner = -1;
        w0.jack = -1;
      }
      // Garante estoque variado e pedidos didáticos para o roteiro de distribuição.
      ensureDistributionTrainingData(g, st);
    },
    isDone(g, st) {
      return (
        Boolean(g.logistics.delivery.terminalUsers[0]) ||
        g.logistics.delivery.activeShipments.length > 0 ||
        g.logistics.expedited > st.baseline.expedited
      );
    },
    target() {
      return {
        kind: "tutorial",
        x: TERMINAL_POINT.x,
        z: TERMINAL_POINT.z,
        label: "Terminal de Distribuição (E)",
      };
    },
  },
  {
    id: "wh_dist_read_order",
    title: "Ler pedido: produto, qtd e prazo",
    text: "Em Pedidos Ativos, cada linha mostra produto, quantidade e prazo em segundos. Clique no pedido urgente de 1 Controle (VIP, 12 s) ou ajuste Controle na remessa.",
    prepare(g, st) {
      ensureDistributionTrainingData(g, st);
      st.dist.baselinePreviewKey = previewKey(g.logistics.delivery.terminalPreviewByPlayer[0]);
      st.dist.selectedUrgentOrder = false;
    },
    maintain(g, st) {
      const p = g.logistics.delivery.terminalPreviewByPlayer[0];
      if (!p) return;
      const hasControle = p.lines.some((l) => l.product === "controle" && l.quantity >= 1);
      if (
        p.selectedOrderId === st.dist.urgentOrderId ||
        (hasControle && previewKey(p) !== st.dist.baselinePreviewKey)
      ) {
        st.dist.selectedUrgentOrder = true;
      }
    },
    isDone(g, st) {
      return st.dist.selectedUrgentOrder || g.logistics.delivery.activeShipments.length > 0;
    },
    target() {
      return {
        kind: "tutorial",
        x: TERMINAL_POINT.x,
        z: TERMINAL_POINT.z,
        label: "Ler pedido urgente no Terminal",
      };
    },
  },
  {
    id: "wh_dist_traffic_light",
    title: "Ler semáforo: trânsito × prazo",
    text: "Compare o trânsito (tempo de viagem) com o prazo do pedido: Verde = No prazo, Amarelo = Em risco e Vermelho = Vai atrasar. Alterne os modais (1–4) para ver o semáforo mudar.",
    prepare(g, st) {
      ensureDistributionTrainingData(g, st);
      const cur =
        g.logistics.delivery.terminalPreviewByPlayer[0]?.modal ??
        g.logistics.delivery.selectedModal;
      st.dist.initialModal = cur;
      st.dist.seenModals = [];
    },
    maintain(g, st) {
      const cur =
        g.logistics.delivery.terminalPreviewByPlayer[0]?.modal ??
        g.logistics.delivery.selectedModal;
      if (cur !== st.dist.initialModal || st.dist.seenModals.length > 0) {
        if (!st.dist.seenModals.includes(st.dist.initialModal)) {
          st.dist.seenModals.push(st.dist.initialModal);
        }
        if (!st.dist.seenModals.includes(cur)) {
          st.dist.seenModals.push(cur);
        }
      }
    },
    isDone(g, st) {
      return st.dist.seenModals.length >= 2 || g.logistics.delivery.activeShipments.length > 0;
    },
    target() {
      return {
        kind: "tutorial",
        x: TERMINAL_POINT.x,
        z: TERMINAL_POINT.z,
        label: "Comparar semáforo (1–4)",
      };
    },
  },
  {
    id: "wh_dist_compare_modals",
    title: "Comparar modal rápido × grande",
    text: "Compare um caso urgente (Aéreo 3 ou Rodoviário 1) com um grande e folgado (Ferroviário 2 ou Marítimo 4). Selecione um rápido e um grande para comparar prazo e capacidade.",
    prepare(g, st) {
      ensureDistributionTrainingData(g, st);
      st.dist.comparedFast = false;
      st.dist.comparedLarge = false;
    },
    maintain(g, st) {
      const cur =
        g.logistics.delivery.terminalPreviewByPlayer[0]?.modal ??
        g.logistics.delivery.selectedModal;
      if (cur === "aeroviario" || cur === "rodoviario") st.dist.comparedFast = true;
      if (cur === "ferroviario" || cur === "maritimo") st.dist.comparedLarge = true;
    },
    isDone(g, st) {
      return (
        (st.dist.comparedFast && st.dist.comparedLarge) ||
        g.logistics.delivery.activeShipments.length > 0
      );
    },
    target() {
      return {
        kind: "tutorial",
        x: TERMINAL_POINT.x,
        z: TERMINAL_POINT.z,
        label: "Comparar Aéreo × Ferroviário/Marítimo",
      };
    },
  },
  {
    id: "wh_dist_mixed_cargo",
    title: "Montar remessa mista (2 produtos)",
    text: "Para aproveitar a mesma viagem, monte uma carga mista com 2 produtos diferentes (ex.: Rádio + Controle) usando + ou A/D.",
    prepare(g, st) {
      ensureDistributionTrainingData(g, st);
      st.dist.seenMixed = false;
    },
    maintain(g, st) {
      const lines = g.logistics.delivery.terminalPreviewByPlayer[0]?.lines ?? [];
      const distinct = lines.filter((l) => l.quantity > 0).length;
      if (distinct >= 2) st.dist.seenMixed = true;
    },
    isDone(g, st) {
      return (
        st.dist.seenMixed ||
        g.logistics.delivery.activeShipments.some((sh) => sh.product === "misto")
      );
    },
    target() {
      return {
        kind: "tutorial",
        x: TERMINAL_POINT.x,
        z: TERMINAL_POINT.z,
        label: "Juntar 2 produtos no Terminal",
      };
    },
  },
  {
    id: "wh_dist_full_load",
    title: "Ocupação e Frete Cheio (−20%)",
    text: "Frete é o preço por viagem e ocupação é quanto da capacidade você usa. Preencha ≥75% de um modal para ativar Frete Cheio (−20%), como 4/5 no Ferroviário (2) ou 3/3 no Rodoviário (1).",
    prepare(g, st) {
      ensureDistributionTrainingData(g, st);
      st.dist.seenFullLoad = false;
    },
    maintain(g, st) {
      const p = g.logistics.delivery.terminalPreviewByPlayer[0];
      if (!p) return;
      const total = p.lines.reduce((sum, l) => sum + Math.max(0, Math.floor(l.quantity)), 0);
      if (total > 0 && estimateTerminalDispatch(p.modal, p.lines, null, 0, 0).hasFullLoad) {
        st.dist.seenFullLoad = true;
      }
    },
    isDone(g, st) {
      return st.dist.seenFullLoad || g.logistics.delivery.activeShipments.some((sh) => sh.fullLoad);
    },
    target() {
      return {
        kind: "tutorial",
        x: TERMINAL_POINT.x,
        z: TERMINAL_POINT.z,
        label: "Atingir Frete Cheio (≥75%)",
      };
    },
  },
  {
    id: "wh_dist_confirm_track",
    title: "Expedir e acompanhar a viagem",
    text: "Clique em Expedir (ou aperte E no J1) e acompanhe a remessa na barra 'Em trânsito' e no mapa até a entrega.",
    prepare(g, st) {
      ensureDistributionTrainingData(g, st);
      st.baseline.expedited = g.logistics.expedited;
      st.baseline.delivered = g.logistics.delivery.delivered;
      st.baseline.shipments = g.logistics.delivery.activeShipments.length;
      st.dist.dispatchedInStep = false;
      st.dist.dispatchedAt = -1;
    },
    maintain(g, st) {
      const d = g.logistics.delivery;
      if (
        !st.dist.dispatchedInStep &&
        (d.activeShipments.length > st.baseline.shipments ||
          g.logistics.expedited > st.baseline.expedited ||
          d.delivered > st.baseline.delivered)
      ) {
        st.dist.dispatchedInStep = true;
        st.dist.dispatchedAt = g.time;
      }
    },
    isDone(g, st) {
      const d = g.logistics.delivery;
      return (
        st.dist.dispatchedInStep &&
        (g.time - st.dist.dispatchedAt >= 1.5 ||
          g.logistics.expedited > st.baseline.expedited ||
          d.delivered > st.baseline.delivered)
      );
    },
    target(g) {
      const sh = g.logistics.delivery.activeShipments[0];
      if (sh) {
        const cargo = g.logistics.cargo.find((c) => c.id === sh.cargoIds[0]);
        const station = MODAL_STATIONS[sh.modal];
        return {
          kind: "tutorial",
          x: cargo?.x ?? station.x,
          z: cargo?.z ?? station.z,
          label: "Acompanhar em trânsito",
        };
      }
      return {
        kind: "tutorial",
        x: TERMINAL_POINT.x,
        z: TERMINAL_POINT.z,
        label: "Expedir no Terminal",
      };
    },
  },
];

const STEPS_BY_LEVEL: Record<0 | 1, TutorialStepDef[]> = {
  0: FACTORY_STEPS,
  1: WAREHOUSE_STEPS,
};

export function createTutorialState(levelIndex: 0 | 1): TutorialState {
  return {
    levelIndex,
    stepIndex: 0,
    completedIds: [],
    done: false,
    skipped: false,
    allowPressJam: false,
    subPhase: 0,
    crossedDoor: false,
    targetFefoId: -1,
    preparedStep: -1,
    baseline: {
      delivered: 0,
      wasted: 0,
      infractions: 0,
      lightsOff: 0,
      stored: 0,
      expedited: 0,
      distributed: 0,
      shipments: 0,
    },
    dist: {
      urgentOrderId: -1,
      largeOrderId: -1,
      baselinePreviewKey: "",
      selectedUrgentOrder: false,
      initialModal: "rodoviario",
      seenModals: [],
      comparedFast: false,
      comparedLarge: false,
      seenMixed: false,
      seenFullLoad: false,
      dispatchedInStep: false,
      dispatchedAt: -1,
    },
  };
}

export function enableTraining(g: Game, levelIndex: 0 | 1): TutorialState {
  const st = createTutorialState(levelIndex);
  g.training = st;
  g.phase = "playing";
  g.countdown = 0;
  g.score = 0;
  g.combo = 0;
  g.extra.coins = 0;
  g.oil = [];
  if (levelIndex === 1) setupWarehouseTrainingScene(g);
  const first = STEPS_BY_LEVEL[levelIndex][0];
  st.preparedStep = 0;
  first?.prepare?.(g, st);
  return st;
}

export function skipTutorial(g: Game) {
  if (!g.training) return;
  g.training.skipped = true;
  g.training.done = true;
}

export function stepTutorial(g: Game) {
  const st = g.training;
  if (!st || st.done) return;
  const steps = STEPS_BY_LEVEL[st.levelIndex];
  let def = steps[st.stepIndex];
  if (!def) {
    st.done = true;
    return;
  }
  if (st.preparedStep !== st.stepIndex) {
    st.preparedStep = st.stepIndex;
    def.prepare?.(g, st);
  }
  def.maintain?.(g, st);
  if (def.isDone(g, st)) {
    if (!st.completedIds.includes(def.id)) st.completedIds.push(def.id);
    st.stepIndex++;
    if (st.stepIndex >= steps.length) {
      st.done = true;
      return;
    }
    def = steps[st.stepIndex]!;
    st.preparedStep = st.stepIndex;
    def.prepare?.(g, st);
  }
}

export function tutorialTarget(g: Game): EventTarget | null {
  const st = g.training;
  if (!st || st.done) return null;
  const def = STEPS_BY_LEVEL[st.levelIndex][st.stepIndex];
  return def ? def.target(g, st) : null;
}

export function tutorialHint(g: Game): string | null {
  const st = g.training;
  if (!st) return null;
  if (st.done) return "Treino concluído! Clique em Começar fase.";
  const def = STEPS_BY_LEVEL[st.levelIndex][st.stepIndex];
  return def ? `${def.title}: ${def.text}` : null;
}

export function tutorialSummary(g: Game): TutorialHudState | undefined {
  const st = g.training;
  if (!st) return undefined;
  const defs = STEPS_BY_LEVEL[st.levelIndex];
  const doneSet = new Set(st.completedIds);
  return {
    levelIndex: st.levelIndex,
    title: TRAINING_TITLES[st.levelIndex],
    stepIndex: Math.min(st.stepIndex, defs.length),
    totalSteps: defs.length,
    steps: defs.map((d) => ({
      id: d.id,
      title: d.title,
      text: d.text,
      done: doneSet.has(d.id),
    })),
    done: st.done,
    skipped: st.skipped,
  };
}

export function trainingStepDefinitions(levelIndex: 0 | 1) {
  return STEPS_BY_LEVEL[levelIndex].map(({ id, title, text }) => ({ id, title, text }));
}

// ---------- TUTORIAL GUIADO DO AGV (1ª compra na Oficina Kaizen) ----------

export interface AgvTutorialHudState {
  title: string;
  agvLevel: number;
  stepIndex: number;
  totalSteps: number;
  steps: TutorialStepSnapshot[];
  done: boolean;
  skipped: boolean;
}

export interface AgvTutorialState {
  agvLevel: number;
  stepIndex: number;
  completedIds: string[];
  done: boolean;
  skipped: boolean;
  preparedStep: number;
  visitedReceiving: boolean;
  observedAgvStore: boolean;
  baselineAgv0Completed: number;
  baselineRoute: number;
}

interface AgvTutorialStepDef {
  id: string;
  title: string;
  text: string;
  prepare?: (g: Game, st: AgvTutorialState) => void;
  maintain?: (g: Game, st: AgvTutorialState) => void;
  isDone: (g: Game, st: AgvTutorialState) => boolean;
  target: (g: Game, st: AgvTutorialState) => EventTarget | null;
}

const AGV_TUTORIAL_STEPS: AgvTutorialStepDef[] = [
  {
    id: "agv_receive_store",
    title: "Ver AGV abastecer a pré-armazenagem",
    text: "Vá ao Recebimento e acompanhe o AGV 1 levar um palete até a pré-armazenagem do setor; depois armazene-o na vaga certa para pontuar.",
    maintain(g, st) {
      if (
        g.players.some(
          (p) =>
            p.pos.x <= ZONES.recebimento.x1 + 2 &&
            p.pos.z >= ZONES.recebimento.z0 - 1 &&
            p.pos.z <= ZONES.recebimento.z1 + 1,
        )
      ) {
        st.visitedReceiving = true;
      }
      const agv0 = g.logistics.delivery.agvs[0];
      if (
        (agv0?.completed ?? 0) > st.baselineAgv0Completed ||
        g.logistics.cargo.some((c) => c.status === "pre_armazenagem")
      ) {
        st.observedAgvStore = true;
      }
    },
    isDone(_g, st) {
      return st.visitedReceiving && st.observedAgvStore;
    },
    target(g, st) {
      if (!st.visitedReceiving) {
        return {
          kind: "tutorial",
          x: SUPPLIER_DOCK.x + 2,
          z: SUPPLIER_DOCK.z,
          label: "Ir ao Recebimento",
        };
      }
      const agv0 = g.logistics.delivery.agvs[0];
      if (agv0) {
        return {
          kind: "tutorial",
          x: agv0.x,
          z: agv0.z,
          label: "Ver AGV 1 transportar",
        };
      }
      return {
        kind: "tutorial",
        x: SUPPLIER_DOCK.x + 2,
        z: SUPPLIER_DOCK.z,
        label: "Recebimento",
      };
    },
  },
  {
    id: "agv_goto_panel",
    title: "Ir ao Painel AGV (C)",
    text: 'Vá até o Painel AGV marcado "C" no canto do galpão (alcance ~2 m).',
    isDone(g) {
      return g.players.some(
        (p) => Math.hypot(p.pos.x - AGV_CONTROL.x, p.pos.z - AGV_CONTROL.z) <= 2.2,
      );
    },
    target() {
      return {
        kind: "tutorial",
        x: AGV_CONTROL.x,
        z: AGV_CONTROL.z,
        label: "Ir ao Painel AGV (C)",
      };
    },
  },
  {
    id: "agv_cycle_route",
    title: "Trocar a rota do AGV",
    text: "Perto do Painel AGV (C), aperte E / ENTER para alternar entre Via Bloco, Corredor 1 e Corredor 2 Expressa.",
    prepare(g, st) {
      st.baselineRoute = g.logistics.delivery.agvRoute;
    },
    isDone(g, st) {
      return g.logistics.delivery.agvRoute !== st.baselineRoute;
    },
    target() {
      return {
        kind: "tutorial",
        x: AGV_CONTROL.x,
        z: AGV_CONTROL.z,
        label: "Trocar rota (E)",
      };
    },
  },
  {
    id: "agv_terminal_stage",
    title: "Ver bônus do Embarque no Terminal",
    text: "Abra o Terminal na Expedição (E) para ver o Embarque (4 vagas do AGV 2): −2 s de trânsito (mín. 3 s) e +2 coins.",
    isDone(g) {
      return g.logistics.delivery.terminalUsers.some(Boolean);
    },
    target() {
      return {
        kind: "tutorial",
        x: TERMINAL_POINT.x,
        z: TERMINAL_POINT.z,
        label: "Abrir Terminal (E)",
      };
    },
  },
];

function stepsForAgvLevel(agvLevel: number): AgvTutorialStepDef[] {
  return agvLevel >= 3 ? AGV_TUTORIAL_STEPS : AGV_TUTORIAL_STEPS.slice(0, 3);
}

export function enableAgvTutorial(g: Game): AgvTutorialState | null {
  if (g.level.mode !== "warehouse" || g.logistics.delivery.agvLevel <= 0) return null;
  const st: AgvTutorialState = {
    agvLevel: g.logistics.delivery.agvLevel,
    stepIndex: 0,
    completedIds: [],
    done: false,
    skipped: false,
    preparedStep: 0,
    visitedReceiving: false,
    observedAgvStore: false,
    baselineAgv0Completed: g.logistics.delivery.agvs[0]?.completed ?? 0,
    baselineRoute: g.logistics.delivery.agvRoute,
  };
  g.agvTutorial = st;
  const first = stepsForAgvLevel(st.agvLevel)[0];
  first?.prepare?.(g, st);
  return st;
}

export function skipAgvTutorial(g: Game) {
  if (!g.agvTutorial) return;
  g.agvTutorial.skipped = true;
  g.agvTutorial.done = true;
}

export function stepAgvTutorial(g: Game) {
  const st = g.agvTutorial;
  if (!st || st.done) return;
  st.agvLevel = g.logistics.delivery.agvLevel;
  const steps = stepsForAgvLevel(st.agvLevel);
  let def = steps[st.stepIndex];
  if (!def) {
    st.done = true;
    return;
  }
  if (st.preparedStep !== st.stepIndex) {
    st.preparedStep = st.stepIndex;
    def.prepare?.(g, st);
  }
  def.maintain?.(g, st);
  if (def.isDone(g, st)) {
    if (!st.completedIds.includes(def.id)) st.completedIds.push(def.id);
    st.stepIndex++;
    if (st.stepIndex >= steps.length) {
      st.done = true;
      return;
    }
    def = steps[st.stepIndex]!;
    st.preparedStep = st.stepIndex;
    def.prepare?.(g, st);
  }
}

export function agvTutorialTarget(g: Game): EventTarget | null {
  const st = g.agvTutorial;
  if (!st || st.done) return null;
  const def = stepsForAgvLevel(st.agvLevel)[st.stepIndex];
  return def ? def.target(g, st) : null;
}

export function agvTutorialSummary(g: Game): AgvTutorialHudState | undefined {
  const st = g.agvTutorial;
  if (!st) return undefined;
  const defs = stepsForAgvLevel(st.agvLevel);
  const doneSet = new Set(st.completedIds);
  return {
    title: `Guia AGV · Nível ${st.agvLevel}`,
    agvLevel: st.agvLevel,
    stepIndex: Math.min(st.stepIndex, defs.length),
    totalSteps: defs.length,
    steps: defs.map((d) => ({
      id: d.id,
      title: d.title,
      text: d.text,
      done: doneSet.has(d.id),
    })),
    done: st.done,
    skipped: st.skipped,
  };
}

export function agvTutorialStepDefinitions(agvLevel: number) {
  return stepsForAgvLevel(agvLevel).map(({ id, title, text }) => ({ id, title, text }));
}
