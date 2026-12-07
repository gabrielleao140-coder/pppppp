import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LEVELS } from "./levels";
import {
  buildIceServers,
  disconnectRoom,
  getConnectTimeoutMessage,
  hasTurnServer,
  mapPeerErrorMessage,
  networkFrame,
  openRoom,
} from "./network";
import { createGame } from "./sim/game";
import { EMPTY_INPUT, type PlayerInput } from "./sim/types";
import { useUI } from "./store";

type EventHandler = (...args: unknown[]) => void;

class FakeDataConnection {
  peer: string;
  metadata: unknown;
  open = false;
  closed = false;
  sent: unknown[] = [];
  private handlers = new Map<string, EventHandler[]>();

  constructor(peer: string, metadata?: unknown) {
    this.peer = peer;
    this.metadata = metadata;
  }

  on(event: string, fn: EventHandler) {
    const list = this.handlers.get(event) ?? [];
    list.push(fn);
    this.handlers.set(event, list);
    return this;
  }

  emit(event: string, ...args: unknown[]) {
    for (const fn of this.handlers.get(event) ?? []) {
      fn(...args);
    }
  }

  send(payload: unknown) {
    this.sent.push(payload);
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    this.open = false;
    this.emit("close");
  }
}

class FakePeer {
  static instances: FakePeer[] = [];

  id: string | undefined;
  options: unknown;
  disconnected = false;
  destroyed = false;
  reconnectCalls = 0;
  connectCalls: Array<{ peer: string; options: unknown; conn: FakeDataConnection }> = [];
  private handlers = new Map<string, EventHandler[]>();

  constructor(idOrOptions?: string | unknown, maybeOptions?: unknown) {
    if (typeof idOrOptions === "string") {
      this.id = idOrOptions;
      this.options = maybeOptions;
    } else {
      this.id = undefined;
      this.options = idOrOptions;
    }
    FakePeer.instances.push(this);
  }

  on(event: string, fn: EventHandler) {
    const list = this.handlers.get(event) ?? [];
    list.push(fn);
    this.handlers.set(event, list);
    return this;
  }

  emit(event: string, ...args: unknown[]) {
    for (const fn of this.handlers.get(event) ?? []) {
      fn(...args);
    }
  }

  connect(targetPeer: string, options?: { metadata?: unknown }) {
    const conn = new FakeDataConnection(targetPeer, options?.metadata);
    this.connectCalls.push({ peer: targetPeer, options, conn });
    return conn;
  }

  reconnect() {
    this.reconnectCalls++;
  }

  destroy() {
    this.destroyed = true;
    this.disconnected = true;
  }
}

vi.mock("peerjs", () => ({
  default: FakePeer,
}));

describe("network", () => {
  beforeEach(() => {
    FakePeer.instances = [];
    useUI.setState({ screen: "menu" });
  });

  afterEach(() => {
    disconnectRoom();
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("mapeia todos os tipos de erro do PeerJS para mensagens claras em português", () => {
    expect(mapPeerErrorMessage({ type: "peer-unavailable" })).toBe(
      "Código de sala inexistente ou o host já saiu.",
    );
    expect(mapPeerErrorMessage({ type: "unavailable-id" })).toBe(
      "Este código de sala já está em uso. Tente novamente.",
    );
    expect(mapPeerErrorMessage({ type: "network" })).toBe(
      "Falha de rede ao conectar. Verifique sua internet e tente novamente.",
    );
    expect(mapPeerErrorMessage({ type: "server-error" })).toBe(
      "Servidor de sinalização indisponível no momento. Tente novamente.",
    );
    expect(mapPeerErrorMessage({ type: "socket-error" })).toBe(
      "Falha na conexão com o servidor de sinalização. Tente novamente.",
    );
    expect(mapPeerErrorMessage({ type: "socket-closed" })).toBe(
      "Falha na conexão com o servidor de sinalização. Tente novamente.",
    );
    expect(mapPeerErrorMessage({ type: "browser-incompatible" })).toBe(
      "Seu navegador não oferece suporte a WebRTC para jogar online.",
    );
    expect(mapPeerErrorMessage({ type: "webrtc" })).toBe(
      "Falha na conexão WebRTC entre os jogadores. Confira sua rede e tente novamente.",
    );
    expect(mapPeerErrorMessage({ type: "desconhecido" })).toBe(
      "Sala indisponível. Confira sua conexão e tente novamente.",
    );
    expect(mapPeerErrorMessage(null)).toBe(
      "Sala indisponível. Confira sua conexão e tente novamente.",
    );
  });

  it("lê configuração TURN das variáveis do Vite apenas quando definidas e gera dica no timeout", () => {
    expect(buildIceServers({})).toEqual([
      { urls: "stun:stun.l.google.com:19302" },
      { urls: "stun:stun1.l.google.com:19302" },
    ]);
    expect(hasTurnServer({})).toBe(false);
    expect(getConnectTimeoutMessage({})).toContain(
      "Se vocês estão em redes diferentes ou no 4G, tente na mesma rede Wi-Fi ou peça ao dono do jogo para configurar um servidor TURN.",
    );

    const withTurn = {
      VITE_TURN_URL: "turn:relay.example.com:3478, turns:relay.example.com:5349",
      VITE_TURN_USERNAME: "user1",
      VITE_TURN_CREDENTIAL: "secret1",
    };
    expect(buildIceServers(withTurn)).toEqual([
      { urls: "stun:stun.l.google.com:19302" },
      { urls: "stun:stun1.l.google.com:19302" },
      {
        urls: ["turn:relay.example.com:3478", "turns:relay.example.com:5349"],
        username: "user1",
        credential: "secret1",
      },
    ]);
    expect(hasTurnServer(withTurn)).toBe(true);
    expect(getConnectTimeoutMessage(withTurn)).toBe(
      "Não foi possível conectar. Confira o código e tente novamente.",
    );
  });

  it("exibe o código da sala só após open e tenta novo código até 3 vezes em unavailable-id", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    await openRoom();

    expect(FakePeer.instances).toHaveLength(1);
    expect(useUI.getState().onlineCode).toBe("");

    // 1ª, 2ª e 3ª falhas com unavailable-id geram novos códigos
    FakePeer.instances[0]!.emit("error", { type: "unavailable-id" });
    expect(FakePeer.instances).toHaveLength(2);
    expect(FakePeer.instances[0]!.destroyed).toBe(true);
    expect(useUI.getState().onlineCode).toBe("");

    FakePeer.instances[1]!.emit("error", { type: "unavailable-id" });
    expect(FakePeer.instances).toHaveLength(3);

    FakePeer.instances[2]!.emit("error", { type: "unavailable-id" });
    expect(FakePeer.instances).toHaveLength(4);
    expect(FakePeer.instances[3]!.id).not.toBe(FakePeer.instances[0]!.id);
    expect(useUI.getState().onlineCode).toBe("");

    // Quando o 4º peer confirma open, o código passa a ser exibido
    FakePeer.instances[3]!.emit("open", FakePeer.instances[3]!.id);
    expect(useUI.getState().onlineCode).toHaveLength(5);
    expect(useUI.getState().onlineStatus).toBe("Aguardando Beni entrar…");

    // Se exceder 3 tentativas (4 erros unavailable-id seguidos), encerra com erro claro
    await openRoom();
    const startIdx = FakePeer.instances.length - 1;
    FakePeer.instances[startIdx]!.emit("error", { type: "unavailable-id" });
    FakePeer.instances[startIdx + 1]!.emit("error", { type: "unavailable-id" });
    FakePeer.instances[startIdx + 2]!.emit("error", { type: "unavailable-id" });
    FakePeer.instances[startIdx + 3]!.emit("error", { type: "unavailable-id" });
    expect(FakePeer.instances).toHaveLength(startIdx + 4);
    expect(useUI.getState().onlineRole).toBeNull();
    expect(useUI.getState().onlineCode).toBe("");
    expect(useUI.getState().onlineStatus).toBe(
      "Este código de sala já está em uso. Tente novamente.",
    );
    expect(warnSpy).toHaveBeenCalled();
  });

  it("permite que o host aceite um novo convidado e seus inputs após o primeiro sair (close)", async () => {
    await openRoom();
    const hostPeer = FakePeer.instances[0]!;
    hostPeer.emit("open", hostPeer.id);

    // Convidado 1 conecta em ctrl + fast e envia input com seq alta (20)
    const guest1Ctrl = new FakeDataConnection("guest-1", { ch: "ctrl" });
    const guest1Fast = new FakeDataConnection("guest-1", { ch: "fast" });
    hostPeer.emit("connection", guest1Ctrl);
    hostPeer.emit("connection", guest1Fast);
    guest1Ctrl.open = true;
    guest1Fast.open = true;
    guest1Ctrl.emit("open");
    guest1Fast.emit("data", { t: "in", q: 20, mx: 1, mz: 0, fl: 0, lx: 0, ly: 0 });
    expect(useUI.getState().onlineConnected).toBe(true);

    // Convidado 1 desconecta: host limpa ctrlConn, fecha fastConn e zera lastGuestInputSeq
    guest1Ctrl.close();
    expect(guest1Fast.closed).toBe(true);
    expect(useUI.getState().onlineConnected).toBe(false);
    expect(useUI.getState().onlineStatus).toBe("Convidado saiu. Aguardando outro jogador entrar…");

    // Convidado 2 entra na mesma sala com seq reiniciando em 1
    const guest2Ctrl = new FakeDataConnection("guest-2", { ch: "ctrl" });
    const guest2Fast = new FakeDataConnection("guest-2", { ch: "fast" });
    hostPeer.emit("connection", guest2Ctrl);
    hostPeer.emit("connection", guest2Fast);
    expect(guest2Ctrl.closed).toBe(false);
    expect(guest2Fast.closed).toBe(false);

    guest2Ctrl.open = true;
    guest2Fast.open = true;
    guest2Ctrl.emit("open");
    expect(useUI.getState().onlineConnected).toBe(true);

    guest2Fast.emit("data", { t: "in", q: 1, mx: 0.75, mz: -0.5, fl: 0, lx: 0, ly: 0 });
    const game = createGame(LEVELS[0]!, 2);
    const inputs: PlayerInput[] = [{ ...EMPTY_INPUT }, { ...EMPTY_INPUT }];
    networkFrame(game, inputs, 0.016);
    expect(inputs[1]!.moveX).toBeCloseTo(0.75, 4);
    expect(inputs[1]!.moveZ).toBeCloseTo(-0.5, 4);
  });

  it("tenta reconectar ao servidor de sinalização com limite de tentativas em peer.on('disconnected')", async () => {
    vi.useFakeTimers();
    await openRoom();
    const hostPeer = FakePeer.instances[0]!;
    hostPeer.emit("open", hostPeer.id);

    for (let attempt = 1; attempt <= 5; attempt++) {
      hostPeer.disconnected = true;
      hostPeer.emit("disconnected");
      expect(useUI.getState().onlineStatus).toBe("Reconectando ao servidor…");
      await vi.advanceTimersByTimeAsync(10_000);
      expect(hostPeer.reconnectCalls).toBe(attempt);
    }

    // Ao esgotar as 5 tentativas, informa falha clara sem chamar reconnect de novo
    hostPeer.disconnected = true;
    hostPeer.emit("disconnected");
    expect(hostPeer.reconnectCalls).toBe(5);
    expect(useUI.getState().onlineStatus).toBe(
      "Não foi possível reconectar ao servidor de sinalização. Tente abrir a sala novamente.",
    );
    expect(useUI.getState().onlineRole).toBeNull();
  });

  it("mostra sugestão de Wi-Fi/TURN após timeout de 15s quando não há TURN configurado", async () => {
    vi.useFakeTimers();
    await openRoom("ABC23");
    const guestPeer = FakePeer.instances[0]!;
    guestPeer.emit("open", "guest-local");

    await vi.advanceTimersByTimeAsync(15_000);
    expect(useUI.getState().onlineRole).toBeNull();
    expect(useUI.getState().onlineStatus).toContain(
      "Se vocês estão em redes diferentes ou no 4G, tente na mesma rede Wi-Fi ou peça ao dono do jogo para configurar um servidor TURN.",
    );
  });
});
