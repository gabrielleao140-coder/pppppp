import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defaultProgress } from "../progress";
import { createSaveSlot, resetSavesRuntimeForTest } from "../saves";
import { EMPTY_HUD, useUI } from "../store";
import { MenuSystems } from "./MenuSystems";
import { SaveSlots } from "./SaveSlots";

function mountView(element: React.ReactElement): { host: HTMLDivElement; unmount: () => void } {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root: Root = createRoot(host);
  act(() => {
    root.render(element);
  });
  return {
    host,
    unmount: () => {
      act(() => {
        root.unmount();
      });
      host.remove();
    },
  };
}

describe("SaveSlots UI e botão de perfil no menu", () => {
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
    document.body.innerHTML = "";
    vi.restoreAllMocks();
  });

  it("exibe no menu um botão com o nome do save ativo e abre 'Quem vai jogar?' ao clicar", () => {
    useUI.getState().hydrateProgress();
    useUI.getState().renameSave("save-1", "Turno Alfa");
    const view = mountView(
      <>
        <MenuSystems />
        <SaveSlots />
      </>,
    );

    const buttons = Array.from(view.host.querySelectorAll("button"));
    const saveButton = buttons.find((b) => b.textContent?.includes("Turno Alfa"));
    expect(saveButton).toBeTruthy();
    expect(view.host.textContent).not.toContain("Quem vai jogar?");

    act(() => {
      saveButton?.click();
    });

    expect(view.host.textContent).toContain("Quem vai jogar?");
    expect(view.host.textContent).toContain("TurnoCoins");
    expect(view.host.textContent).toContain("Fase 1 liberada");
    expect(view.host.textContent).toContain("☆☆☆");
    expect(view.host.textContent).toContain("Zerar este save");

    view.unmount();
  });

  it("exibe aviso discreto quando o armazenamento local falha", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });

    useUI.getState().hydrateProgress();
    createSaveSlot("Segundo");
    useUI.getState().hydrateProgress();

    const view = mountView(
      <>
        <MenuSystems />
        <SaveSlots />
      </>,
    );

    expect(view.host.textContent).toContain("Armazenamento local indisponível");
    expect(view.host.textContent).toContain("Quem vai jogar?");
    expect(view.host.textContent).toContain("Excluir");

    view.unmount();
  });
});
