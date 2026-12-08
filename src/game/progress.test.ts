import { beforeEach, describe, expect, it } from "vitest";
import {
  PROGRESS_KEY,
  defaultProgress,
  formatStars,
  purchase,
  readProgress,
  recordBestStars,
} from "./progress";
import { resetSavesRuntimeForTest } from "./saves";
import { useUI, type Results } from "./store";

function sampleResults(stars: number, level = 1): Results {
  return {
    score: stars * 200,
    stars,
    thresholds: [100, 250, 450],
    levelName: `Fase ${level}`,
    stats: {
      delivered: 4,
      deliveredByProduct: { lanterna: 2, radio: 1, controle: 1 },
      expired: 0,
      wrong: 0,
      wasted: 0,
      maxCombo: 2,
    },
    evolution: {
      notices: [],
      coins: 40,
      rewards: 0,
      missions: [],
      grade: "A",
      workers: [],
      infractions: 0,
      shipped: 4,
      missed: 0,
      lightsOff: 0,
      allLightsOn: true,
      level,
      stored: 0,
      expedited: 0,
      distributed: 0,
      deliveryCompleted: false,
      completed: true,
    },
  };
}

describe("progresso e compra da frota (AGV)", () => {
  beforeEach(() => {
    localStorage.clear();
    resetSavesRuntimeForTest();
    useUI.setState({
      progress: defaultProgress(),
      selectedLevel: 0,
      trainingMode: false,
      testMode: false,
      bankedCoins: 0,
      screen: "game",
      results: null,
    });
  });

  it("save antigo sem o campo agv e com purchased migra sem erro", () => {
    localStorage.setItem(
      PROGRESS_KEY,
      JSON.stringify({
        coins: 200,
        purchased: { luvas: 2, mascara: 1, botas: 1 },
        modules: { turbo: 1, bateria: 0, drone: 0 },
        unlocked: 2,
      }),
    );
    const p = readProgress();
    expect(p.agv).toBe(0);
    expect(p.coins).toBe(200);
    expect(p.modules.turbo).toBe(1);
    expect(p.modules.kanban).toBe(0);
    expect(p.unlocked).toBe(2);
    expect(p.bestStars).toEqual([0, 0]);
    expect("purchased" in p).toBe(false);
  });

  it("migra save antigo com unlocked=3 e bestStars de 3 posições para 2 fases", () => {
    localStorage.setItem(
      PROGRESS_KEY,
      JSON.stringify({
        coins: 350,
        unlocked: 3,
        bestStars: [2, 3, 1],
      }),
    );
    const p = readProgress();
    expect(p.unlocked).toBe(2);
    expect(p.bestStars).toEqual([2, 3]);
    expect(p.bestStars).toHaveLength(2);
  });

  it("bloqueia compra do AGV sem 3 estrelas na Fase 1, mesmo com coins suficientes", () => {
    const p0 = {
      ...defaultProgress(),
      coins: 700,
      bestStars: [0, 0] as [number, number],
    };
    expect(purchase(p0, "agv")).toEqual(p0);
    const p2 = {
      ...defaultProgress(),
      coins: 700,
      bestStars: [2, 3] as [number, number],
    };
    expect(purchase(p2, "agv")).toEqual(p2);
  });

  it("não compra AGV sem coins suficientes mesmo com 3 estrelas na Fase 1", () => {
    const p = {
      ...defaultProgress(),
      coins: 149,
      bestStars: [3, 0] as [number, number],
    };
    expect(purchase(p, "agv")).toEqual(p);
  });

  it("compra níveis 1, 2 e 3 com 150, 220 e 320 coins após 3 estrelas na Fase 1 e respeita o nível máximo", () => {
    let p = { ...defaultProgress(), coins: 700, bestStars: [3, 0] as [number, number] };
    p = purchase(p, "agv");
    expect(p.agv).toBe(1);
    expect(p.coins).toBe(550);

    p = purchase(p, "agv");
    expect(p.agv).toBe(2);
    expect(p.coins).toBe(330);

    p = purchase(p, "agv");
    expect(p.agv).toBe(3);
    expect(p.coins).toBe(10);

    expect(purchase(p, "agv")).toEqual(p);
  });

  it("migra save antigo com stock numérico dividindo igualmente por produto", () => {
    localStorage.setItem(
      PROGRESS_KEY,
      JSON.stringify({
        coins: 50,
        stock: 9,
      }),
    );
    expect(readProgress().stockByProduct).toEqual({ lanterna: 3, radio: 3, controle: 3 });

    localStorage.clear();
    localStorage.setItem(
      PROGRESS_KEY,
      JSON.stringify({
        coins: 50,
        stock: 8,
      }),
    );
    expect(readProgress().stockByProduct).toEqual({ lanterna: 3, radio: 3, controle: 2 });
  });

  it("lê e preserva stockByProduct no formato novo", () => {
    localStorage.setItem(
      PROGRESS_KEY,
      JSON.stringify({
        stockByProduct: { lanterna: 7, radio: 2, controle: 5 },
      }),
    );
    expect(readProgress().stockByProduct).toEqual({ lanterna: 7, radio: 2, controle: 5 });
  });

  it("migra bestStars ausente para [0, 0] e transforma valores inválidos em 0", () => {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify({ coins: 10 }));
    expect(readProgress().bestStars).toEqual([0, 0]);

    localStorage.clear();
    localStorage.setItem(PROGRESS_KEY, JSON.stringify({ bestStars: "invalido" }));
    expect(readProgress().bestStars).toEqual([0, 0]);

    localStorage.clear();
    localStorage.setItem(PROGRESS_KEY, JSON.stringify({ bestStars: [-1, 4, "3"] }));
    expect(readProgress().bestStars).toEqual([0, 0]);

    localStorage.clear();
    localStorage.setItem(PROGRESS_KEY, JSON.stringify({ bestStars: [2, 1.5, 3] }));
    expect(readProgress().bestStars).toEqual([2, 0]);
  });

  it("formata estrelas, mantém sempre o maior valor em recordBestStars/finish() e limita unlocked a 2", () => {
    expect(formatStars(0)).toBe("☆☆☆");
    expect(formatStars(2)).toBe("★★☆");
    expect(formatStars(3)).toBe("★★★");

    let p = defaultProgress();
    p = recordBestStars(p, 0, 2);
    expect(p.bestStars).toEqual([2, 0]);
    expect(recordBestStars(p, 0, 1).bestStars).toEqual([2, 0]);
    expect(recordBestStars(p, 0, 3).bestStars).toEqual([3, 0]);
    expect(recordBestStars(p, 2, 3).bestStars).toEqual([2, 0]);

    useUI.getState().finish(sampleResults(2, 1));
    expect(useUI.getState().progress.bestStars).toEqual([2, 0]);
    expect(useUI.getState().progress.unlocked).toBe(2);
    expect(readProgress().bestStars).toEqual([2, 0]);

    // Pontuação menor não rebaixa o recorde
    useUI.getState().finish(sampleResults(1, 1));
    expect(useUI.getState().progress.bestStars).toEqual([2, 0]);

    // Concluir a Fase 2 atualiza o recorde e mantém unlocked no limite 2
    useUI.getState().finish(sampleResults(3, 2));
    expect(useUI.getState().progress.bestStars).toEqual([2, 3]);
    expect(useUI.getState().progress.unlocked).toBe(2);
    expect(readProgress().bestStars).toEqual([2, 3]);
    expect(readProgress().unlocked).toBe(2);
  });

  it("ignora partidas de treino e testMode ao atualizar bestStars em finish()", () => {
    useUI.setState({ trainingMode: true, testMode: false });
    useUI.getState().finish(sampleResults(3, 1));
    expect(useUI.getState().progress.bestStars).toEqual([0, 0]);
    expect(readProgress().bestStars).toEqual([0, 0]);

    useUI.setState({ trainingMode: false, testMode: true });
    useUI.getState().finish(sampleResults(3, 2));
    expect(useUI.getState().progress.bestStars).toEqual([0, 0]);
    expect(readProgress().bestStars).toEqual([0, 0]);
  });

  it("cobra preços crescentes nos 3 níveis de cada melhoria Kaizen e respeita teto 3", () => {
    const expected: Record<"turbo" | "bateria" | "drone" | "kanban", [number, number, number]> = {
      turbo: [120, 240, 360],
      bateria: [100, 200, 300],
      drone: [160, 320, 480],
      kanban: [110, 220, 330],
    };
    for (const key of ["turbo", "bateria", "drone", "kanban"] as const) {
      const [p1, p2, p3] = expected[key];
      let p = { ...defaultProgress(), coins: p1 + p2 + p3 + 50 };
      p = purchase(p, key);
      expect(p.modules[key]).toBe(1);
      expect(p.coins).toBe(p2 + p3 + 50);

      p = purchase(p, key);
      expect(p.modules[key]).toBe(2);
      expect(p.coins).toBe(p3 + 50);

      p = purchase(p, key);
      expect(p.modules[key]).toBe(3);
      expect(p.coins).toBe(50);

      // Não compra acima do nível 3
      expect(purchase(p, key)).toEqual(p);
    }
  });

  it("migra saves antigos com reduced=true/false para perfis gráficos e sincroniza setGraphics/setReduced", () => {
    expect(defaultProgress().graphics).toBe("alta");
    expect(defaultProgress().reduced).toBe(false);

    localStorage.setItem(PROGRESS_KEY, JSON.stringify({ coins: 40, reduced: true }));
    const fromReduced = readProgress();
    expect(fromReduced.graphics).toBe("baixa");
    expect(fromReduced.reduced).toBe(true);

    localStorage.clear();
    localStorage.setItem(PROGRESS_KEY, JSON.stringify({ coins: 40, reduced: false }));
    const fromFull = readProgress();
    expect(fromFull.graphics).toBe("alta");
    expect(fromFull.reduced).toBe(false);

    localStorage.clear();
    localStorage.setItem(PROGRESS_KEY, JSON.stringify({ graphics: "media", reduced: true }));
    const explicitMedia = readProgress();
    expect(explicitMedia.graphics).toBe("media");
    expect(explicitMedia.reduced).toBe(false);

    useUI.getState().setGraphics("media");
    expect(useUI.getState().progress.graphics).toBe("media");
    expect(useUI.getState().progress.reduced).toBe(false);
    expect(readProgress().graphics).toBe("media");

    useUI.getState().setGraphics("baixa");
    expect(useUI.getState().progress.graphics).toBe("baixa");
    expect(useUI.getState().progress.reduced).toBe(true);
    expect(readProgress().graphics).toBe("baixa");

    useUI.getState().setReduced(false);
    expect(useUI.getState().progress.graphics).toBe("alta");
    expect(useUI.getState().progress.reduced).toBe(false);
  });

  it("migra saves antigos sem difficultyMode para Automática e persiste seleção manual", () => {
    expect(defaultProgress().difficultyMode).toBe("auto");

    localStorage.setItem(PROGRESS_KEY, JSON.stringify({ coins: 80 }));
    expect(readProgress().difficultyMode).toBe("auto");

    localStorage.clear();
    localStorage.setItem(PROGRESS_KEY, JSON.stringify({ difficultyMode: "invalido" }));
    expect(readProgress().difficultyMode).toBe("auto");

    useUI.getState().setDifficultyMode("facil");
    expect(useUI.getState().progress.difficultyMode).toBe("facil");
    expect(readProgress().difficultyMode).toBe("facil");

    useUI.getState().setDifficultyMode("dificil");
    expect(useUI.getState().progress.difficultyMode).toBe("dificil");
    expect(readProgress().difficultyMode).toBe("dificil");

    useUI.getState().setDifficultyMode("padrao");
    expect(useUI.getState().progress.difficultyMode).toBe("padrao");
    expect(readProgress().difficultyMode).toBe("padrao");
  });

  it("estrelas obtidas no modo Mais fácil contam normalmente para bestStars e destravam o AGV", () => {
    useUI.getState().setDifficultyMode("facil");
    useUI.setState((s) => ({ progress: { ...s.progress, coins: 200 } }));
    const res = { ...sampleResults(3, 1), difficultyMode: "facil" as const };
    useUI.getState().finish(res);

    expect(useUI.getState().results?.difficultyMode).toBe("facil");
    expect(useUI.getState().progress.bestStars[0]).toBe(3);
    expect(readProgress().bestStars[0]).toBe(3);

    const bought = purchase(useUI.getState().progress, "agv");
    expect(bought.agv).toBe(1);
    expect(bought.coins).toBe(90);
  });

  it("migra saves antigos para distributionGuideSeen=false e salva a flag por perfil sem vazar para novos saves", () => {
    expect(defaultProgress().distributionGuideSeen).toBe(false);

    localStorage.setItem(PROGRESS_KEY, JSON.stringify({ coins: 60 }));
    expect(readProgress().distributionGuideSeen).toBe(false);

    useUI.getState().hydrateProgress();
    expect(useUI.getState().progress.distributionGuideSeen).toBe(false);
    useUI.getState().markDistributionGuideSeen();
    expect(useUI.getState().progress.distributionGuideSeen).toBe(true);
    expect(readProgress().distributionGuideSeen).toBe(true);

    // Novo save começa com guia de distribuição ainda não visto
    useUI.setState({ screen: "menu" });
    useUI.getState().createSave("Jogador Novo");
    expect(useUI.getState().progress.distributionGuideSeen).toBe(false);
    expect(readProgress().distributionGuideSeen).toBe(false);
  });
});
