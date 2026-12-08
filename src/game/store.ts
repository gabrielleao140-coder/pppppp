import {
  defaultProgress,
  normalizeNames,
  purchase,
  readProgress,
  recordBestStars,
  saveProgress,
  type GraphicsProfile,
  type Progress,
} from "./progress";
import {
  LEGACY_TREINOS_KEY,
  activateSaveSlot,
  createSaveSlot,
  deleteSaveSlot,
  exportSaveCode,
  getActiveSaveId,
  importSaveCode,
  isStorageUnavailable,
  listSaves,
  readActiveTrainedLevels,
  renameSaveSlot,
  resetSaveSlot,
  writeActiveTrainedLevels,
  type SaveActionResult,
  type SaveMeta,
  type SaveSlotSummary,
  type TrainedLevels,
} from "./saves";
import { LEVELS } from "./levels";
import type { HostRunConfig } from "./netcode";
import { sendRoom } from "./network";
import type { ModuleKey } from "./epi";
import type { FleetKey } from "./fleet";
import { normalizeDifficultyMode, type DifficultyMode } from "./sim/difficulty";
import type { evolutionSummary } from "./sim/evolution";
import { create } from "zustand";
import type { Hint, KanbanBoardState } from "./sim/hints";
import type { GameStats } from "./sim/game";
import type { WarehouseStockSummary } from "./sim/logistics";
import type { AgvTutorialHudState, TutorialHudState } from "./sim/tutorial";
import type { Order, ProductKind, TransportModal } from "./sim/types";
import type {
  FlashObjective,
  ModalDispatchStats,
  WarehouseOrder,
  WarehouseWave,
} from "./sim/warehouse";

export type Screen = "menu" | "game" | "results" | "workshop";
export type ToastTone = "good" | "bad" | "warn" | "info" | "vip";

export interface Toast {
  id: number;
  text: string;
  tone: ToastTone;
}

export interface SplitPlayerHud {
  id: number;
  firstPerson: boolean;
  forkHeight: number | null;
  vehicleSpeed: number | null;
  inForklift: boolean;
  forkliftCabin: boolean;
  carriedProduct: ProductKind | null;
  jackProduct: ProductKind | null;
  aligned: boolean;
  nearTerminal: boolean;
  terminalOpen: boolean;
  stamina: number;
  sprinting: boolean;
}

export interface WarehouseMinimap {
  players: { id: number; x: number; z: number }[];
  forklift: { x: number; z: number; driver: number };
  cargo: { x: number; z: number; product: ProductKind; held: boolean }[];
}

export interface ModalShipmentHud {
  id: number;
  modal: TransportModal;
  product: ProductKind | "misto";
  products?: Partial<Record<ProductKind, number>>;
  quantity: number;
  capacity?: number;
  fullLoad?: boolean;
  totalValue: number;
  tripCost: number;
  stagedBonusCoins: number;
  timeLeft: number;
  totalTime: number;
  delayed: boolean;
  delayExtra: number;
  minDeadline: number;
}

export interface Hud {
  evolution?: ReturnType<typeof evolutionSummary>;
  kanbanBoard?: KanbanBoardState;
  docks?: { name: string; phase: string; left: number; active: boolean }[];
  logistics?:
    | {
        mode: "warehouse";
        stored: number;
        expedited: number;
        distributed: number;
        firstPerson: boolean;
        pointerLocked: boolean;
        forkHeight: number | null;
        vehicleSpeed: number | null;
        carriedProduct: ProductKind | null;
        jackProduct: ProductKind | null;
        aligned: boolean;
        nearTerminal: boolean;
        stamina: number;
        sprinting: boolean;
        terminalUsers: boolean[];
        stockSummary: WarehouseStockSummary;
        splitActive: boolean;
        playerHuds: SplitPlayerHud[];
        minimap: WarehouseMinimap | null;
        wave: WarehouseWave;
        waveName: string;
        waveBannerT: number;
        expeditionCombo: number;
        coopActive: boolean;
        coopCount: number;
        supplierTruck: {
          active: boolean;
          wave: WarehouseWave;
          timeLeft: number;
          totalTime: number;
          totalPallets: number;
          unloaded: number;
          nextArriveIn: number;
        } | null;
        warehouseOrders: WarehouseOrder[];
        flashObjective: FlashObjective | null;
        selectedModal?: TransportModal;
        activeShipments?: ModalShipmentHud[];
        modalStats?: ModalDispatchStats;
      }
    | undefined;
  tutorial?: TutorialHudState | undefined;
  agvTutorial?: AgvTutorialHudState | undefined;
  timeLeft: number;
  score: number;
  combo: number;
  phase: "countdown" | "playing" | "ended";
  countdown: number;
  orders: Order[];
  doorOpen: boolean;
  /** Teaching lines from sim/hints: at most one team warning + one step per player. */
  hints: Hint[];
}

export interface Results {
  evolution?: ReturnType<typeof evolutionSummary>;
  score: number;
  stars: number;
  thresholds: [number, number, number];
  stats: GameStats;
  levelName: string;
  difficultyMode?: DifficultyMode;
}

export interface OnlineRunPayload {
  seed: number;
  runId: number;
  config: HostRunConfig;
}

export const TEST_MODE_KEY = "turno-caotico:modo-teste";
export const TREINOS_KEY = LEGACY_TREINOS_KEY;
export type { TrainedLevels };

interface UIState {
  testMode: boolean;
  setTestMode: (on: boolean) => void;
  progress: Progress;
  trainedLevels: TrainedLevels;
  saves: SaveSlotSummary[];
  activeSaveId: string;
  saveSelectorOpen: boolean;
  storageUnavailable: boolean;
  openSaveSelector: () => void;
  closeSaveSelector: () => void;
  refreshSaves: () => void;
  selectSave: (id: string) => SaveActionResult<SaveSlotSummary>;
  createSave: (nome: string) => SaveActionResult<SaveSlotSummary>;
  renameSave: (id: string, nome: string) => SaveActionResult<SaveMeta>;
  deleteSave: (id: string, confirmationName: string) => SaveActionResult<{ activeId: string }>;
  resetSave: (id: string) => SaveActionResult<SaveSlotSummary>;
  exportSave: (id?: string) => SaveActionResult<string>;
  importSave: (code: string) => SaveActionResult<SaveSlotSummary>;
  trainingMode: boolean;
  bankedCoins: number;
  bankCoins: (coins: number) => void;
  selectedLevel: number;
  onlineRole: "host" | "guest" | null;
  onlineStatus: string;
  onlineCode: string;
  onlineConnected: boolean;
  onlineRtt: number | null;
  onlineUnstable: boolean;
  onlineDisconnected: boolean;
  onlineRun: OnlineRunPayload | null;
  viewPlayer: number;
  hydrateProgress: () => void;
  setPlayerName: (index: number, name: string) => void;
  setReduced: (value: boolean) => void;
  setGraphics: (profile: GraphicsProfile) => void;
  setDifficultyMode: (mode: DifficultyMode) => void;
  buy: (key: ModuleKey | FleetKey) => void;
  screen: Screen;
  players: number;
  runId: number;
  paused: boolean;
  muted: boolean;
  hud: Hud;
  toasts: Toast[];
  results: Results | null;
  itemKeys: string[];
  /** Referência rápida overlay: opened from the menu or pause screen. */
  tutorial: boolean;
  seenTutorial: boolean;
  distributionGuideOpen: boolean;
  openDistributionGuide: (markSeen?: boolean) => void;
  closeDistributionGuide: () => void;
  markDistributionGuideSeen: () => void;
  setPlayers: (n: number) => void;
  start: () => void;
  startTraining: (levelIndex?: number) => void;
  skipTraining: () => void;
  completeTrainingToPhase: () => void;
  markAgvTutorialSeen: () => void;
  skipAgvTutorial: () => void;
  dismissAgvTutorial: () => void;
  startFromHost: (msg: {
    level: number;
    seed: number;
    players: number;
    runId: number;
    config: HostRunConfig;
  }) => void;
  toMenu: () => void;
  finish: (r: Results) => void;
  setPaused: (p: boolean) => void;
  setMuted: (m: boolean) => void;
  openTutorial: () => void;
  closeTutorial: () => void;
  splitScreen: boolean;
  setSplitScreen: (split: boolean) => void;
  forkliftCabin: boolean;
  forkliftCabins: [boolean, boolean, boolean, boolean];
  toggleForkliftCabin: (player?: number) => void;
  kanbanOpen: boolean;
  setKanbanOpen: (open: boolean) => void;
  toggleKanban: () => void;
  pushToast: (text: string, tone: ToastTone) => void;
}

let toastId = 1;

export const EMPTY_HUD: Hud = {
  timeLeft: 0,
  score: 0,
  combo: 0,
  phase: "countdown",
  countdown: 3,
  orders: [],
  doorOpen: true,
  hints: [],
};

function canManageSaves(s: UIState): boolean {
  return s.screen === "menu" && !s.trainingMode && s.onlineRole === null;
}

export const useUI = create<UIState>((set, get) => ({
  bankedCoins: 0,
  testMode: false,
  trainedLevels: [false, false],
  saves: [],
  activeSaveId: "save-1",
  saveSelectorOpen: false,
  storageUnavailable: false,
  openSaveSelector: () =>
    set((s) => {
      if (!canManageSaves(s)) return {};
      return {
        saveSelectorOpen: true,
        saves: listSaves(),
        activeSaveId: getActiveSaveId(),
        storageUnavailable: isStorageUnavailable(),
      };
    }),
  closeSaveSelector: () => set({ saveSelectorOpen: false }),
  refreshSaves: () =>
    set({
      saves: listSaves(),
      activeSaveId: getActiveSaveId(),
      storageUnavailable: isStorageUnavailable(),
    }),
  selectSave: (id) => {
    const s = get();
    if (!canManageSaves(s)) {
      return {
        ok: false,
        error: "Só é possível trocar de save no menu principal, fora de partida ou sala online.",
      };
    }
    saveProgress(s.progress);
    writeActiveTrainedLevels(s.trainedLevels);
    const res = activateSaveSlot(id);
    if (!res.ok) {
      set({ storageUnavailable: isStorageUnavailable() });
      return res;
    }
    set({
      progress: res.data.progress,
      trainedLevels: res.data.trainedLevels,
      activeSaveId: res.data.id,
      saves: listSaves(),
      bankedCoins: 0,
      selectedLevel: 0,
      results: null,
      saveSelectorOpen: false,
      storageUnavailable: isStorageUnavailable(),
    });
    return res;
  },
  createSave: (nome) => {
    const s = get();
    if (!canManageSaves(s)) {
      return {
        ok: false,
        error: "Só é possível criar novo save no menu principal, fora de partida ou sala online.",
      };
    }
    saveProgress(s.progress);
    writeActiveTrainedLevels(s.trainedLevels);
    const res = createSaveSlot(nome);
    if (!res.ok) {
      set({ storageUnavailable: isStorageUnavailable() });
      return res;
    }
    set({
      progress: res.data.progress,
      trainedLevels: res.data.trainedLevels,
      activeSaveId: res.data.id,
      saves: listSaves(),
      bankedCoins: 0,
      selectedLevel: 0,
      results: null,
      saveSelectorOpen: false,
      storageUnavailable: isStorageUnavailable(),
    });
    return res;
  },
  renameSave: (id, nome) => {
    const s = get();
    if (!canManageSaves(s)) {
      return { ok: false, error: "Volte ao menu principal para renomear saves." };
    }
    const res = renameSaveSlot(id, nome);
    set({
      saves: listSaves(),
      activeSaveId: getActiveSaveId(),
      storageUnavailable: isStorageUnavailable(),
    });
    return res;
  },
  deleteSave: (id, confirmationName) => {
    const s = get();
    if (!canManageSaves(s)) {
      return { ok: false, error: "Volte ao menu principal para excluir saves." };
    }
    const previousActiveId = s.activeSaveId;
    const res = deleteSaveSlot(id, confirmationName);
    if (!res.ok) {
      set({ storageUnavailable: isStorageUnavailable() });
      return res;
    }
    const nextActiveId = res.data.activeId;
    const changedActive = nextActiveId !== previousActiveId;
    set({
      activeSaveId: nextActiveId,
      saves: listSaves(),
      progress: changedActive ? readProgress() : s.progress,
      trainedLevels: changedActive ? readActiveTrainedLevels() : s.trainedLevels,
      bankedCoins: changedActive ? 0 : s.bankedCoins,
      selectedLevel: changedActive ? 0 : s.selectedLevel,
      results: changedActive ? null : s.results,
      storageUnavailable: isStorageUnavailable(),
    });
    return res;
  },
  resetSave: (id) => {
    const s = get();
    if (!canManageSaves(s)) {
      return { ok: false, error: "Volte ao menu principal para zerar saves." };
    }
    const res = resetSaveSlot(id);
    if (!res.ok) {
      set({ storageUnavailable: isStorageUnavailable() });
      return res;
    }
    const isActive = id === s.activeSaveId || res.data.active;
    set({
      saves: listSaves(),
      activeSaveId: getActiveSaveId(),
      progress: isActive ? res.data.progress : s.progress,
      trainedLevels: isActive ? res.data.trainedLevels : s.trainedLevels,
      bankedCoins: isActive ? 0 : s.bankedCoins,
      selectedLevel: isActive ? 0 : s.selectedLevel,
      results: isActive ? null : s.results,
      storageUnavailable: isStorageUnavailable(),
    });
    return res;
  },
  exportSave: (id) => exportSaveCode(id ?? get().activeSaveId),
  importSave: (code) => {
    const s = get();
    if (!canManageSaves(s)) {
      return { ok: false, error: "Volte ao menu principal para importar saves." };
    }
    const res = importSaveCode(code);
    set({
      saves: listSaves(),
      activeSaveId: getActiveSaveId(),
      storageUnavailable: isStorageUnavailable(),
    });
    return res;
  },
  trainingMode: false,
  setTestMode: (testMode) =>
    set((s) => {
      try {
        if (testMode) localStorage.setItem(TEST_MODE_KEY, "1");
        else localStorage.removeItem(TEST_MODE_KEY);
      } catch {
        /* opcional */
      }
      return {
        testMode,
        selectedLevel: testMode || s.selectedLevel < s.progress.unlocked ? s.selectedLevel : 0,
      };
    }),
  bankCoins: (coins) =>
    set((s) => {
      if (s.testMode || s.trainingMode) return {};
      const earned = Math.max(0, coins - s.bankedCoins);
      if (!earned) return {};
      const progress = { ...s.progress, coins: s.progress.coins + earned };
      saveProgress(progress);
      return { progress, bankedCoins: coins, storageUnavailable: isStorageUnavailable() };
    }),
  progress: defaultProgress(),
  selectedLevel: 0,
  onlineRole: null,
  onlineStatus: "",
  onlineCode: "",
  onlineConnected: false,
  onlineRtt: null,
  onlineUnstable: false,
  onlineDisconnected: false,
  onlineRun: null,
  viewPlayer: 0,
  hydrateProgress: () => {
    let testMode = false;
    try {
      const q = new URLSearchParams(window.location.search).get("teste");
      if (q === "1") localStorage.setItem(TEST_MODE_KEY, "1");
      if (q === "0") localStorage.removeItem(TEST_MODE_KEY);
      testMode = localStorage.getItem(TEST_MODE_KEY) === "1";
    } catch {
      /* opcional */
    }
    const saves = listSaves();
    const activeSaveId = getActiveSaveId();
    const progress = readProgress();
    const trainedLevels = readActiveTrainedLevels();
    const current = get();
    const canOpenSelector =
      current.screen === "menu" && !current.trainingMode && current.onlineRole === null;
    set({
      progress,
      trainedLevels,
      saves,
      activeSaveId,
      saveSelectorOpen: canOpenSelector && saves.length > 1,
      storageUnavailable: isStorageUnavailable(),
      testMode,
    });
  },
  setPlayerName: (index, name) =>
    set((s) => {
      const names = [...s.progress.names];
      names[index] = name.slice(0, 12);
      const progress = { ...s.progress, names };
      saveProgress(progress);
      return { progress, saves: listSaves(), storageUnavailable: isStorageUnavailable() };
    }),
  setReduced: (reduced) =>
    set((s) => {
      const graphics: GraphicsProfile = reduced ? "baixa" : "alta";
      const progress = { ...s.progress, reduced, graphics };
      saveProgress(progress);
      return { progress, saves: listSaves(), storageUnavailable: isStorageUnavailable() };
    }),
  setGraphics: (graphics) =>
    set((s) => {
      const progress = { ...s.progress, graphics, reduced: graphics === "baixa" };
      saveProgress(progress);
      return { progress, saves: listSaves(), storageUnavailable: isStorageUnavailable() };
    }),
  setDifficultyMode: (mode) =>
    set((s) => {
      const difficultyMode = normalizeDifficultyMode(mode);
      const progress = { ...s.progress, difficultyMode };
      saveProgress(progress);
      return { progress, saves: listSaves(), storageUnavailable: isStorageUnavailable() };
    }),
  buy: (key) =>
    set((s) => {
      const progress = purchase(s.progress, key);
      saveProgress(progress);
      return { progress, saves: listSaves(), storageUnavailable: isStorageUnavailable() };
    }),
  screen: "menu",
  players: 1,
  runId: 0,
  paused: false,
  muted: false,
  hud: EMPTY_HUD,
  toasts: [],
  results: null,
  itemKeys: [],
  tutorial: false,
  seenTutorial: false,
  distributionGuideOpen: false,
  openDistributionGuide: (markSeen = false) =>
    set((s) => {
      if (markSeen && !s.trainingMode && !s.progress.distributionGuideSeen) {
        const progress = { ...s.progress, distributionGuideSeen: true };
        saveProgress(progress);
        return {
          distributionGuideOpen: true,
          progress,
          saves: listSaves(),
          storageUnavailable: isStorageUnavailable(),
        };
      }
      return { distributionGuideOpen: true };
    }),
  closeDistributionGuide: () => set({ distributionGuideOpen: false }),
  markDistributionGuideSeen: () =>
    set((s) => {
      if (s.trainingMode || s.progress.distributionGuideSeen) return {};
      const progress = { ...s.progress, distributionGuideSeen: true };
      saveProgress(progress);
      return {
        progress,
        saves: listSaves(),
        storageUnavailable: isStorageUnavailable(),
      };
    }),
  setPlayers: (players) => set({ players: Math.max(1, Math.min(4, players)) }),
  start: () =>
    set((s) => {
      if (s.onlineRole === "guest") {
        if (s.screen !== "menu") sendRoom("restart");
        return {};
      }
      const progress = { ...s.progress, names: normalizeNames(s.progress.names) };
      saveProgress(progress);
      const nextRunId = s.runId + 1;
      const level = Math.max(0, Math.min(LEVELS.length - 1, s.selectedLevel));
      const levelDef = LEVELS[level] ?? LEVELS[0];
      const seed = (levelDef?.seed ?? 1) + nextRunId;
      let onlineRun: OnlineRunPayload | null = null;
      if (s.onlineRole === "host") {
        const config: HostRunConfig = {
          names: progress.names,
          modules: { ...progress.modules },
          reduced: progress.reduced,
          stockByProduct: { ...progress.stockByProduct },
          agvLevel: progress.agv,
          difficultyMode: progress.difficultyMode,
        };
        onlineRun = { seed, runId: nextRunId, config };
        sendRoom("start", { level, seed, players: s.players, runId: nextRunId, config });
      }
      return {
        progress,
        saves: listSaves(),
        saveSelectorOpen: false,
        storageUnavailable: isStorageUnavailable(),
        trainingMode: false,
        bankedCoins: 0,
        screen: "game",
        runId: nextRunId,
        viewPlayer: 0,
        onlineRun,
        onlineDisconnected: false,
        paused: false,
        results: null,
        toasts: [],
        hud: EMPTY_HUD,
        itemKeys: [],
        tutorial: false,
        distributionGuideOpen: false,
        seenTutorial: true,
        kanbanOpen: true,
      };
    }),
  startTraining: (levelIndex) =>
    set((s) => {
      const idx = Math.max(0, Math.min(LEVELS.length - 1, levelIndex ?? s.selectedLevel));
      const nextRunId = s.runId + 1;
      return {
        selectedLevel: idx,
        saveSelectorOpen: false,
        trainingMode: true,
        bankedCoins: 0,
        screen: "game",
        runId: nextRunId,
        viewPlayer: 0,
        onlineRole: null,
        onlineRun: null,
        onlineDisconnected: false,
        paused: false,
        results: null,
        toasts: [],
        hud: EMPTY_HUD,
        itemKeys: [],
        tutorial: false,
        distributionGuideOpen: false,
      };
    }),
  skipTraining: () => {
    const s = get();
    const idx = Math.max(0, Math.min(1, s.selectedLevel)) as 0 | 1;
    const trainedLevels: TrainedLevels = [...s.trainedLevels] as TrainedLevels;
    trainedLevels[idx] = true;
    writeActiveTrainedLevels(trainedLevels);
    set({
      trainedLevels,
      saves: listSaves(),
      storageUnavailable: isStorageUnavailable(),
      trainingMode: false,
    });
    get().start();
  },
  completeTrainingToPhase: () => {
    const s = get();
    const idx = Math.max(0, Math.min(1, s.selectedLevel)) as 0 | 1;
    const trainedLevels: TrainedLevels = [...s.trainedLevels] as TrainedLevels;
    trainedLevels[idx] = true;
    writeActiveTrainedLevels(trainedLevels);
    set({
      trainedLevels,
      saves: listSaves(),
      storageUnavailable: isStorageUnavailable(),
      trainingMode: false,
    });
    get().start();
  },
  markAgvTutorialSeen: () =>
    set((s) => {
      if (s.progress.agvTutorialSeen) return {};
      const progress = { ...s.progress, agvTutorialSeen: true };
      saveProgress(progress);
      return { progress, saves: listSaves(), storageUnavailable: isStorageUnavailable() };
    }),
  skipAgvTutorial: () =>
    set((s) => {
      const progress = s.progress.agvTutorialSeen
        ? s.progress
        : { ...s.progress, agvTutorialSeen: true };
      if (!s.progress.agvTutorialSeen) saveProgress(progress);
      return {
        progress,
        saves: listSaves(),
        storageUnavailable: isStorageUnavailable(),
        hud: { ...s.hud, agvTutorial: undefined },
      };
    }),
  dismissAgvTutorial: () =>
    set((s) => ({
      hud: { ...s.hud, agvTutorial: undefined },
    })),
  startFromHost: (msg) =>
    set((s) => {
      const level = Math.max(0, Math.min(LEVELS.length - 1, Math.floor(msg.level)));
      const players = Math.max(1, Math.min(4, Math.floor(msg.players)));
      return {
        selectedLevel: level,
        saveSelectorOpen: false,
        trainingMode: false,
        players,
        viewPlayer: 1,
        onlineRun: { seed: msg.seed, runId: msg.runId, config: msg.config },
        onlineDisconnected: false,
        bankedCoins: 0,
        screen: "game",
        runId: s.runId + 1,
        paused: false,
        results: null,
        toasts: [],
        hud: EMPTY_HUD,
        itemKeys: [],
        tutorial: false,
        distributionGuideOpen: false,
        seenTutorial: true,
        kanbanOpen: true,
      };
    }),
  toMenu: () => {
    sendRoom("menu");
    set({
      screen: "menu",
      trainingMode: false,
      paused: false,
      toasts: [],
      tutorial: false,
      distributionGuideOpen: false,
      viewPlayer: 0,
      onlineDisconnected: false,
      onlineRun: null,
      saves: listSaves(),
      activeSaveId: getActiveSaveId(),
      storageUnavailable: isStorageUnavailable(),
    });
  },
  finish: (results) =>
    set((s) => {
      if (s.trainingMode) return { distributionGuideOpen: false };
      if (s.testMode) return { screen: "results", results, distributionGuideOpen: false };
      const e = results.evolution;
      const levelIndex = e ? e.level - 1 : s.selectedLevel;
      const base = e
        ? {
            ...s.progress,
            coins: s.progress.coins + e.coins - s.bankedCoins + e.rewards,
            unlocked: e.completed
              ? Math.max(s.progress.unlocked, Math.min(2, e.level + 1))
              : s.progress.unlocked,
            stockByProduct:
              e.level === 1 ? { ...results.stats.deliveredByProduct } : s.progress.stockByProduct,
          }
        : s.progress;
      const progress = recordBestStars(base, levelIndex, results.stars);
      saveProgress(progress);
      return {
        screen: "results",
        results,
        progress,
        distributionGuideOpen: false,
        saves: listSaves(),
        storageUnavailable: isStorageUnavailable(),
      };
    }),
  setPaused: (paused) => {
    sendRoom("pause", { paused });
    set({ paused });
  },
  setMuted: (muted) => set({ muted }),
  openTutorial: () => set({ tutorial: true }),
  closeTutorial: () => set({ tutorial: false }),
  splitScreen: true,
  setSplitScreen: (splitScreen) => set({ splitScreen }),
  forkliftCabin: true,
  forkliftCabins: [true, true, true, true],
  toggleForkliftCabin: (player) =>
    set((s) => {
      const idx = player ?? (s.onlineRole !== null ? s.viewPlayer : 0);
      const next: [boolean, boolean, boolean, boolean] = [...s.forkliftCabins];
      const val = !(next[idx] ?? true);
      next[idx] = val;
      return {
        forkliftCabins: next,
        forkliftCabin: idx === (s.onlineRole !== null ? s.viewPlayer : 0) ? val : s.forkliftCabin,
      };
    }),
  kanbanOpen: true,
  setKanbanOpen: (kanbanOpen) => set({ kanbanOpen }),
  toggleKanban: () => set((s) => ({ kanbanOpen: !s.kanbanOpen })),
  pushToast: (text, tone) => {
    const id = toastId++;
    set((s) => ({ toasts: [...s.toasts.slice(-3), { id, text, tone }] }));
    setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), 2200);
  },
}));
