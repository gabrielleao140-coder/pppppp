import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PROGRESS_KEY, defaultProgress, readProgress, saveProgress } from "./progress";
import {
  LEGACY_TREINOS_KEY,
  MAX_SAVES,
  SAVES_INDEX_KEY,
  createSaveSlot,
  deleteSaveSlot,
  exportSaveCode,
  getActiveSaveId,
  importSaveCode,
  isStorageUnavailable,
  listSaves,
  renameSaveSlot,
  resetSaveSlot,
  resetSavesRuntimeForTest,
  saveProgressKey,
  saveTrainedKey,
  writeActiveTrainedLevels,
} from "./saves";
import { EMPTY_HUD, TEST_MODE_KEY, useUI } from "./store";

describe("sistema de saves (perfis)", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    resetSavesRuntimeForTest();
    useUI.setState({
      screen: "menu",
      trainingMode: false,
      testMode: false,
      onlineRole: null,
      onlineRun: null,
      bankedCoins: 0,
      selectedLevel: 0,
      results: null,
      hud: EMPTY_HUD,
      progress: defaultProgress(),
      trainedLevels: [false, false],
      saves: [],
      activeSaveId: "save-1",
      saveSelectorOpen: false,
      storageUnavailable: false,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("migra progresso e treinos legados para 'Save 1' mantendo a chave antiga como backup", () => {
    const legacy = {
      ...defaultProgress(),
      coins: 420,
      unlocked: 2,
      bestStars: [3, 2],
      modules: { turbo: 2, bateria: 1, drone: 0, kanban: 1 },
      agv: 2,
      names: ["Ana", "Bia", "Carlos", "Duda"],
    };
    const legacyRaw = JSON.stringify(legacy);
    localStorage.setItem(PROGRESS_KEY, legacyRaw);
    localStorage.setItem(LEGACY_TREINOS_KEY, JSON.stringify([true, false]));

    useUI.getState().hydrateProgress();
    const state = useUI.getState();

    expect(state.saves).toHaveLength(1);
    expect(state.saves[0]?.nome).toBe("Save 1");
    expect(state.activeSaveId).toBe("save-1");
    expect(state.saveSelectorOpen).toBe(false);
    expect(state.progress.coins).toBe(420);
    expect(state.progress.unlocked).toBe(2);
    expect(state.progress.bestStars).toEqual([3, 2]);
    expect(state.progress.agv).toBe(2);
    expect(state.trainedLevels).toEqual([true, false]);

    // Chave antiga preservada intacta como backup
    expect(localStorage.getItem(PROGRESS_KEY)).toBe(legacyRaw);
    expect(localStorage.getItem(saveProgressKey("save-1"))).toContain('"coins":420');
    expect(localStorage.getItem(saveTrainedKey("save-1"))).toBe("[true,false]");
  });

  it("cria 'Save 1' vazio quando não há nada no localStorage", () => {
    useUI.getState().hydrateProgress();
    const state = useUI.getState();
    expect(state.saves).toHaveLength(1);
    expect(state.saves[0]?.nome).toBe("Save 1");
    expect(state.progress.coins).toBe(0);
    expect(state.progress.unlocked).toBe(1);
    expect(state.progress.bestStars).toEqual([0, 0]);
    expect(state.trainedLevels).toEqual([false, false]);
  });

  it("novo jogo herda apenas graphics e reduced, zerando coins, melhorias, fase, treinos e nomes", () => {
    useUI.getState().hydrateProgress();
    useUI.setState({
      progress: {
        ...defaultProgress(),
        coins: 900,
        unlocked: 2,
        bestStars: [3, 3],
        agv: 3,
        agvTutorialSeen: true,
        modules: { turbo: 3, bateria: 2, drone: 1, kanban: 2 },
        names: ["Alice", "Bruno", "Carla", "Diego"],
        graphics: "baixa",
        reduced: true,
      },
      trainedLevels: [true, true],
      selectedLevel: 1,
      bankedCoins: 55,
    });
    saveProgress(useUI.getState().progress);

    const res = useUI.getState().createSave("Novo Perfil");
    expect(res.ok).toBe(true);

    const s = useUI.getState();
    expect(s.saves).toHaveLength(2);
    expect(s.progress.coins).toBe(0);
    expect(s.progress.unlocked).toBe(1);
    expect(s.progress.bestStars).toEqual([0, 0]);
    expect(s.progress.agv).toBe(0);
    expect(s.progress.agvTutorialSeen).toBe(false);
    expect(s.progress.modules).toEqual({ turbo: 0, bateria: 0, drone: 0, kanban: 0 });
    expect(s.progress.names).toEqual(["Lumi", "Beni", "Lumi 2", "Beni 2"]);
    expect(s.trainedLevels).toEqual([false, false]);
    expect(s.selectedLevel).toBe(0);
    expect(s.bankedCoins).toBe(0);
    // Configurações do aparelho preservadas
    expect(s.progress.graphics).toBe("baixa");
    expect(s.progress.reduced).toBe(true);
  });

  it("isola progresso e treinos entre saves ao trocar e mantém modo-teste global", () => {
    useUI.getState().hydrateProgress();
    useUI.getState().setTestMode(true);
    useUI.getState().setPlayerName(0, "HostA");
    useUI.setState((st) => ({
      progress: { ...st.progress, coins: 300, unlocked: 2, bestStars: [3, 1] },
      trainedLevels: [true, false],
    }));
    saveProgress(useUI.getState().progress);

    const created = useUI.getState().createSave("Perfil B");
    expect(created.ok).toBe(true);
    const idB = useUI.getState().activeSaveId;
    expect(idB).not.toBe("save-1");

    expect(useUI.getState().progress.coins).toBe(0);
    expect(useUI.getState().trainedLevels).toEqual([false, false]);
    expect(useUI.getState().testMode).toBe(true);
    expect(localStorage.getItem(TEST_MODE_KEY)).toBe("1");

    useUI.setState((st) => ({
      progress: { ...st.progress, coins: 75, bestStars: [1, 0] },
    }));
    saveProgress(useUI.getState().progress);

    const sw = useUI.getState().selectSave("save-1");
    expect(sw.ok).toBe(true);
    expect(useUI.getState().progress.coins).toBe(300);
    expect(useUI.getState().progress.names[0]).toBe("HostA");
    expect(useUI.getState().trainedLevels).toEqual([true, false]);

    const swB = useUI.getState().selectSave(idB);
    expect(swB.ok).toBe(true);
    expect(useUI.getState().progress.coins).toBe(75);
    expect(useUI.getState().progress.bestStars).toEqual([1, 0]);
  });

  it("bloqueia troca e criação de saves fora do menu principal, em treino ou sala online", () => {
    useUI.getState().hydrateProgress();
    useUI.getState().createSave("Perfil 2");

    useUI.setState({ screen: "game" });
    expect(useUI.getState().selectSave("save-1").ok).toBe(false);
    expect(useUI.getState().createSave("Perfil 3").ok).toBe(false);

    useUI.setState({ screen: "menu", trainingMode: true });
    expect(useUI.getState().selectSave("save-1").ok).toBe(false);

    useUI.setState({ screen: "menu", trainingMode: false, onlineRole: "host" });
    expect(useUI.getState().selectSave("save-1").ok).toBe(false);
    expect(useUI.getState().activeSaveId).not.toBe("save-1");
  });

  it("respeita limite máximo de 6 saves e impede excluir sem confirmação exata ou o último save", () => {
    useUI.getState().hydrateProgress();

    // Não permite excluir o único save
    const onlyDelete = deleteSaveSlot("save-1", "Save 1");
    expect(onlyDelete.ok).toBe(false);

    for (let i = 2; i <= MAX_SAVES; i++) {
      expect(createSaveSlot(`Perfil ${i}`).ok).toBe(true);
    }
    expect(listSaves()).toHaveLength(MAX_SAVES);
    expect(createSaveSlot("Perfil 7").ok).toBe(false);

    // Renomear
    const ren = renameSaveSlot("save-2", "Turno Noite");
    expect(ren.ok).toBe(true);
    expect(listSaves().find((s) => s.id === "save-2")?.nome).toBe("Turno Noite");

    // Excluir exige nome exato
    expect(deleteSaveSlot("save-2", "Errado").ok).toBe(false);
    expect(listSaves()).toHaveLength(MAX_SAVES);

    // Excluir save ativo seleciona outro automaticamente
    useUI.getState().selectSave("save-2");
    const delActive = useUI.getState().deleteSave("save-2", "Turno Noite");
    expect(delActive.ok).toBe(true);
    if (delActive.ok) {
      expect(delActive.data.activeId).not.toBe("save-2");
    }
    expect(listSaves()).toHaveLength(MAX_SAVES - 1);
    expect(localStorage.getItem(saveProgressKey("save-2"))).toBeNull();
    expect(localStorage.getItem(saveTrainedKey("save-2"))).toBeNull();
  });

  it("permite zerar o último save restante preservando gráficos e mantendo o perfil", () => {
    useUI.getState().hydrateProgress();
    useUI.setState({
      progress: {
        ...defaultProgress(),
        coins: 500,
        unlocked: 2,
        bestStars: [3, 2],
        graphics: "media",
        reduced: false,
      },
      trainedLevels: [true, true],
    });
    saveProgress(useUI.getState().progress);

    const res = useUI.getState().resetSave("save-1");
    expect(res.ok).toBe(true);
    expect(useUI.getState().progress.coins).toBe(0);
    expect(useUI.getState().progress.unlocked).toBe(1);
    expect(useUI.getState().progress.bestStars).toEqual([0, 0]);
    expect(useUI.getState().progress.graphics).toBe("media");
    expect(useUI.getState().trainedLevels).toEqual([false, false]);
    expect(listSaves()).toHaveLength(1);
  });

  it("exporta e importa em novo save sem sobrescrever existentes e rejeita códigos inválidos", () => {
    useUI.getState().hydrateProgress();
    useUI.setState({
      progress: {
        ...defaultProgress(),
        coins: 260,
        unlocked: 2,
        bestStars: [3, 1],
        names: ["Lumi", "Beni", "P3", "P4"],
      },
      trainedLevels: [true, true],
    });
    saveProgress(useUI.getState().progress);
    writeActiveTrainedLevels([true, true]);

    const exp = exportSaveCode("save-1");
    expect(exp.ok).toBe(true);
    if (!exp.ok) return;

    // Código inválido não altera nada
    expect(importSaveCode("nao-e-base64-valido!!!").ok).toBe(false);
    expect(importSaveCode(exp.data.slice(0, -4) + "AAAA").ok).toBe(false);

    // Tamper checksum mismatch
    const tamperedRaw = atob(exp.data).replace('"coins":260', '"coins":99999');
    const tamperedB64 = btoa(tamperedRaw);
    expect(importSaveCode(tamperedB64).ok).toBe(false);
    expect(listSaves()).toHaveLength(1);

    // Importação válida cria novo save sem sobrescrever save-1
    const imp = useUI.getState().importSave(exp.data);
    expect(imp.ok).toBe(true);
    expect(listSaves()).toHaveLength(2);
    expect(getActiveSaveId()).toBe("save-1");
    if (imp.ok) {
      expect(imp.data.id).not.toBe("save-1");
      expect(imp.data.progress.coins).toBe(260);
      expect(imp.data.progress.bestStars).toEqual([3, 1]);
      expect(imp.data.trainedLevels).toEqual([true, true]);
    }
  });

  it("recupera índice corrompido ou com activeId inexistente sem perder os dados dos saves", () => {
    const saveA = { ...defaultProgress(), coins: 111, unlocked: 2 };
    const saveB = { ...defaultProgress(), coins: 222, bestStars: [2, 0] };
    localStorage.setItem(saveProgressKey("save-1"), JSON.stringify(saveA));
    localStorage.setItem(saveProgressKey("save-2"), JSON.stringify(saveB));
    localStorage.setItem(saveTrainedKey("save-2"), JSON.stringify([true, false]));
    localStorage.setItem(SAVES_INDEX_KEY, "{corrompido");

    const saves = listSaves();
    expect(saves).toHaveLength(2);
    expect(saves.find((s) => s.id === "save-1")?.progress.coins).toBe(111);
    expect(saves.find((s) => s.id === "save-2")?.progress.coins).toBe(222);
    expect(saves.find((s) => s.id === "save-2")?.trainedLevels).toEqual([true, false]);

    // Índice válido na estrutura, mas apontando para activeId que não existe
    localStorage.setItem(
      SAVES_INDEX_KEY,
      JSON.stringify({
        version: 1,
        activeId: "save-fantasma",
        saves: [
          { id: "save-fantasma", nome: "Fantasma", criadoEm: 1, ultimoUsoEm: 1 },
          { id: "save-2", nome: "Perfil B", criadoEm: 2, ultimoUsoEm: 2 },
        ],
      }),
    );
    const recovered = listSaves();
    expect(recovered.some((s) => s.id === "save-2" && s.nome === "Perfil B")).toBe(true);
    expect(recovered.some((s) => s.id === "save-1")).toBe(true);
    expect(recovered.some((s) => s.id === "save-fantasma")).toBe(false);
    expect(getActiveSaveId()).toBe("save-2");
    expect(readProgress().coins).toBe(222);
  });

  it("continua funcionando em memória quando o localStorage lança erro e sinaliza indisponibilidade", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("SecurityError: storage blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("QuotaExceededError");
    });

    useUI.getState().hydrateProgress();
    expect(isStorageUnavailable()).toBe(true);
    expect(useUI.getState().storageUnavailable).toBe(true);
    expect(useUI.getState().saves).toHaveLength(1);

    const created = useUI.getState().createSave("Memoria");
    expect(created.ok).toBe(true);
    expect(useUI.getState().saves).toHaveLength(2);
    useUI.getState().bankCoins(80);
    expect(useUI.getState().progress.coins).toBe(80);
    expect(readProgress().coins).toBe(80);
  });

  it("abre automaticamente a tela 'Quem vai jogar?' no hydrateProgress somente quando há mais de um save", () => {
    useUI.getState().hydrateProgress();
    expect(useUI.getState().saveSelectorOpen).toBe(false);

    createSaveSlot("Segundo Save");
    useUI.setState({ saveSelectorOpen: false });
    useUI.getState().hydrateProgress();
    expect(useUI.getState().saveSelectorOpen).toBe(true);
  });
});
