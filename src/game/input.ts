// Keyboard + gamepad → one PlayerInput per player per frame.
import type {
  DispatchLine,
  PlayerInput,
  ProductKind,
  TerminalDispatchRequest,
  TerminalPreviewSnapshot,
  TransportModal,
} from "./sim/types";

export interface KeyBinding {
  up: string[];
  down: string[];
  left: string[];
  right: string[];
  lookLeft: string[];
  lookRight: string[];
  lookUp: string[];
  lookDown: string[];
  lookReset: string[];
  pick: string[];
  interact: string[];
  dash: string[];
  forkUp: string[];
  forkDown: string[];
}

export const BINDINGS: KeyBinding[] = [
  {
    up: ["KeyW"],
    down: ["KeyS"],
    left: ["KeyA"],
    right: ["KeyD"],
    lookLeft: ["KeyZ"],
    lookRight: ["KeyX"],
    lookUp: ["KeyT"],
    lookDown: ["KeyG"],
    lookReset: ["KeyV"],
    pick: ["Space"],
    interact: ["KeyE"],
    dash: ["ShiftLeft", "KeyQ"],
    forkUp: ["KeyR"],
    forkDown: ["KeyF"],
  },
  {
    up: ["ArrowUp"],
    down: ["ArrowDown"],
    left: ["ArrowLeft"],
    right: ["ArrowRight"],
    lookLeft: ["Comma"],
    lookRight: ["Period"],
    lookUp: ["KeyI"],
    lookDown: ["KeyM"],
    lookReset: ["KeyN", "Numpad0"],
    pick: ["KeyK", "Numpad1", "Enter"],
    interact: ["KeyL", "Numpad2"],
    dash: ["KeyJ", "Numpad3", "ShiftRight"],
    forkUp: ["BracketRight", "Numpad8"],
    forkDown: ["BracketLeft", "Numpad5"],
  },
];

export interface ReadInputsOptions {
  singleLocalPlayer?: boolean;
  warehouseMode?: boolean;
  terminalUsers?: readonly boolean[];
}

const contextKeys = ["KeyE", "Enter"];
const cameraToggleKeys = ["KeyC", "Numpad7"];
const MODAL_SHORTCUT_KEYS: Record<string, TransportModal> = {
  Digit1: "rodoviario",
  Digit2: "ferroviario",
  Digit3: "aeroviario",
  Digit4: "maritimo",
};
const PREVENT = new Set(["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]);
const WHEEL_FORK_PULSE_MS = 140;

const held = new Set<string>();
const pressed = new Set<string>();
let queuedModalSelect: TransportModal | undefined;
const queuedTerminalClose = new Set<number>();
const queuedTerminalDispatch = new Map<number, TerminalDispatchRequest>();
const queuedTerminalPreview = new Map<number, TerminalPreviewSnapshot>();
let mouseX = 0;
let mouseY = 0;
let mousePickPressed = false;
let mouseInteractHeld = false;
let mouseInteractPressed = false;
let mouseLookResetPressed = false;
let wheelForkUpUntil = 0;
let wheelForkDownUntil = 0;

export function requestModalSelect(modal: TransportModal) {
  queuedModalSelect = modal;
}

export function requestTerminalClose(player = 0) {
  queuedTerminalClose.add(player);
}

export function reportTerminalPreview(player: number, preview: TerminalPreviewSnapshot) {
  queuedTerminalPreview.set(player, {
    lines: preview.lines.map((l) => ({ ...l })),
    modal: preview.modal,
    selectedOrderId: preview.selectedOrderId ?? null,
  });
}

export function requestTerminalDispatch(
  player: number,
  lines: DispatchLine[],
  modal: TransportModal,
): void;
export function requestTerminalDispatch(
  player: number,
  product: ProductKind,
  quantity: number,
  modal: TransportModal,
): void;
export function requestTerminalDispatch(
  player: number,
  linesOrProduct: DispatchLine[] | ProductKind,
  modalOrQuantity: TransportModal | number,
  maybeModal?: TransportModal,
) {
  if (Array.isArray(linesOrProduct)) {
    queuedTerminalDispatch.set(player, {
      lines: linesOrProduct,
      modal: modalOrQuantity as TransportModal,
    });
    return;
  }
  queuedTerminalDispatch.set(player, {
    product: linesOrProduct,
    quantity: Number(modalOrQuantity),
    modal: maybeModal as TransportModal,
  });
}

export function modalFromKeys(p: Set<string>): TransportModal | undefined {
  for (const [code, modal] of Object.entries(MODAL_SHORTCUT_KEYS)) {
    if (p.has(code)) return modal;
  }
  return undefined;
}

function resetMouseActions() {
  mousePickPressed = false;
  mouseInteractHeld = false;
  mouseInteractPressed = false;
  mouseLookResetPressed = false;
  wheelForkUpUntil = 0;
  wheelForkDownUntil = 0;
}

export function attachKeyboard(): () => void {
  let dragging = false;
  const down = (e: KeyboardEvent) => {
    if (
      e.target instanceof HTMLElement &&
      (e.target.matches("input, textarea, select") || e.target.isContentEditable)
    )
      return;
    if (PREVENT.has(e.code)) e.preventDefault();
    if (!e.repeat) pressed.add(e.code);
    held.add(e.code);
  };
  const up = (e: KeyboardEvent) => held.delete(e.code);
  const blur = () => {
    held.clear();
    dragging = false;
    resetMouseActions();
  };
  const mousedown = (e: MouseEvent) => {
    if (e.button === 0 && e.target instanceof HTMLCanvasElement) dragging = true;
    // Com pointer lock, o primeiro clique no canvas apenas trava o ponteiro e não dispara ações.
    if (!document.pointerLockElement) return;
    if (e.button === 0) {
      mousePickPressed = true;
    } else if (e.button === 2) {
      mouseInteractHeld = true;
      mouseInteractPressed = true;
    } else if (e.button === 1) {
      e.preventDefault();
      mouseLookResetPressed = true;
    }
  };
  const mouseup = (e: MouseEvent) => {
    if (e.button === 0) dragging = false;
    if (e.button === 2) mouseInteractHeld = false;
  };
  const mouse = (e: MouseEvent) => {
    if (!document.pointerLockElement && !(dragging && (e.buttons & 1) !== 0)) return;
    mouseX += e.movementX;
    mouseY += e.movementY;
  };
  const wheel = (e: WheelEvent) => {
    if (!document.pointerLockElement && !(e.target instanceof HTMLCanvasElement)) return;
    if (e.deltaY === 0) return;
    const now = typeof performance !== "undefined" ? performance.now() : 0;
    if (e.deltaY < 0) {
      wheelForkUpUntil = now + WHEEL_FORK_PULSE_MS;
      wheelForkDownUntil = 0;
    } else {
      wheelForkDownUntil = now + WHEEL_FORK_PULSE_MS;
      wheelForkUpUntil = 0;
    }
  };
  const pointerLockChange = () => {
    if (!document.pointerLockElement) resetMouseActions();
  };
  window.addEventListener("keydown", down);
  window.addEventListener("keyup", up);
  window.addEventListener("blur", blur);
  window.addEventListener("mousedown", mousedown);
  window.addEventListener("mouseup", mouseup);
  window.addEventListener("mousemove", mouse);
  window.addEventListener("wheel", wheel, { passive: true });
  document.addEventListener("pointerlockchange", pointerLockChange);
  return () => {
    window.removeEventListener("keydown", down);
    window.removeEventListener("keyup", up);
    window.removeEventListener("blur", blur);
    window.removeEventListener("mousedown", mousedown);
    window.removeEventListener("mouseup", mouseup);
    window.removeEventListener("mousemove", mouse);
    window.removeEventListener("wheel", wheel);
    document.removeEventListener("pointerlockchange", pointerLockChange);
  };
}

const any = (set: Set<string>, codes: string[]) => codes.some((c) => set.has(c));

/** Pure mapping, unit-tested. Screen up (W) is world -Z with the fixed camera. */
export function keyboardToInput(h: Set<string>, p: Set<string>, b: KeyBinding): PlayerInput {
  const lx = ((any(h, b.lookRight) ? 1 : 0) - (any(h, b.lookLeft) ? 1 : 0)) * 9;
  const ly = ((any(h, b.lookDown) ? 1 : 0) - (any(h, b.lookUp) ? 1 : 0)) * 7;
  return {
    moveX: (any(h, b.right) ? 1 : 0) - (any(h, b.left) ? 1 : 0),
    moveZ: (any(h, b.down) ? 1 : 0) - (any(h, b.up) ? 1 : 0),
    pick: any(p, b.pick),
    interact: any(h, b.interact),
    interactPressed: any(p, b.interact),
    dash: any(p, b.dash),
    sprint: any(h, b.dash),
    lookX: lx === 0 ? 0 : lx,
    lookY: ly === 0 ? 0 : ly,
    lookReset: any(p, b.lookReset),
    forkUp: any(h, b.forkUp),
    forkDown: any(h, b.forkDown),
  };
}

function merge(a: PlayerInput, b: PlayerInput): PlayerInput {
  const mx = a.moveX + b.moveX;
  const mz = a.moveZ + b.moveZ;
  return {
    moveX: Math.max(-1, Math.min(1, mx)),
    moveZ: Math.max(-1, Math.min(1, mz)),
    pick: a.pick || b.pick,
    interact: a.interact || b.interact,
    interactPressed: a.interactPressed || b.interactPressed,
    dash: a.dash || b.dash,
    sprint: a.sprint === true || b.sprint === true,
    lookX: (a.lookX ?? 0) + (b.lookX ?? 0),
    lookY: (a.lookY ?? 0) + (b.lookY ?? 0),
    lookReset: a.lookReset === true || b.lookReset === true,
    forkUp: a.forkUp === true || b.forkUp === true,
    forkDown: a.forkDown === true || b.forkDown === true,
    contextPressed: a.contextPressed === true || b.contextPressed === true,
    cameraToggle: a.cameraToggle === true || b.cameraToggle === true,
    ...(a.modalSelect || b.modalSelect ? { modalSelect: a.modalSelect ?? b.modalSelect } : {}),
  };
}

const padPrev: Record<number, boolean[]> = {};

export function gamepadToInput(
  pad: { axes: readonly number[]; buttons: readonly { pressed: boolean }[] },
  idx: number,
): PlayerInput {
  let x = pad.axes[0] ?? 0;
  let z = pad.axes[1] ?? 0;
  const m = Math.hypot(x, z);
  const DZ = 0.18;
  if (m < DZ) {
    x = 0;
    z = 0;
  } else {
    const s = (m - DZ) / (1 - DZ) / m;
    x *= s;
    z *= s;
  }
  const btn = (i: number) => !!pad.buttons[i]?.pressed;
  if (btn(14)) x = -1;
  if (btn(15)) x = 1;
  if (btn(12)) z = -1;
  if (btn(13)) z = 1;
  const prev = padPrev[idx] ?? [];
  const now = pad.buttons.map((b) => b.pressed);
  padPrev[idx] = now;
  const edge = (i: number) => !!now[i] && !prev[i];
  return {
    moveX: x,
    moveZ: z,
    pick: edge(0), // A
    interact: btn(2) || btn(3), // X / Y
    interactPressed: edge(2) || edge(3),
    dash: edge(1) || edge(5), // B / RB
    sprint: btn(1) || btn(5),
    lookX: Math.abs(pad.axes[2] ?? 0) > 0.16 ? (pad.axes[2] ?? 0) * 9 : 0,
    lookY: Math.abs(pad.axes[3] ?? 0) > 0.16 ? (pad.axes[3] ?? 0) * 9 : 0,
    lookReset: edge(4) || edge(10), // LB / L3
    forkUp: btn(7),
    forkDown: btn(6),
    contextPressed: edge(2),
    cameraToggle: edge(11), // R3
  };
}

export function connectedPads(): number {
  if (typeof navigator === "undefined" || !navigator.getGamepads) return 0;
  return Array.from(navigator.getGamepads()).filter(Boolean).length;
}

/**
 * Player 1: WASD (+ arrows when solo/online) + pad 1.
 * Player 2 (2P local): arrows + numpad + mouse (warehouse) + pad 2.
 * Players 3–4: pads 3–4.
 */
export function readInputs(playerCount: number, options?: ReadInputsOptions): PlayerInput[] {
  const pads =
    typeof navigator !== "undefined" && navigator.getGamepads
      ? Array.from(navigator.getGamepads()).filter(Boolean)
      : [];
  const singleLocal = Boolean(options?.singleLocalPlayer) || playerCount === 1;
  const splitTwoPlayers = !singleLocal && playerCount === 2;
  const allowMouseActions = splitTwoPlayers && options?.warehouseMode !== false;
  const out: PlayerInput[] = [];
  for (let i = 0; i < playerCount; i++) {
    const b = BINDINGS[i];
    let inp =
      singleLocal && i > 0
        ? keyboardToInput(new Set(), new Set(), BINDINGS[0]!)
        : b
          ? keyboardToInput(held, pressed, b)
          : keyboardToInput(new Set(), new Set(), (BINDINGS[0] ?? BINDINGS[1]) as KeyBinding);
    if (singleLocal && i === 0) {
      inp = merge(inp, keyboardToInput(held, pressed, (BINDINGS[1] ?? BINDINGS[0]) as KeyBinding));
    }
    const pad = pads[i];
    if (pad && (!singleLocal || i === 0)) inp = merge(inp, gamepadToInput(pad, pad.index));
    const contextKey = contextKeys[i];
    const extraContext =
      singleLocal && i === 0
        ? contextKeys.some((k) => pressed.has(k))
        : Boolean(contextKey && pressed.has(contextKey));
    inp.contextPressed = inp.contextPressed === true || extraContext;
    const camKey = cameraToggleKeys[i];
    const extraCam =
      singleLocal && i === 0
        ? cameraToggleKeys.some((k) => pressed.has(k))
        : Boolean(camKey && pressed.has(camKey));
    inp.cameraToggle = inp.cameraToggle === true || extraCam;
    if (queuedTerminalClose.has(i)) inp.terminalClose = true;
    const queuedDispatch = queuedTerminalDispatch.get(i);
    if (queuedDispatch) inp.terminalDispatch = queuedDispatch;
    const queuedPreview = queuedTerminalPreview.get(i);
    if (queuedPreview) inp.terminalPreview = queuedPreview;
    out.push(inp);
  }
  const modalSelect = queuedModalSelect ?? modalFromKeys(pressed);
  queuedModalSelect = undefined;
  queuedTerminalClose.clear();
  queuedTerminalDispatch.clear();
  queuedTerminalPreview.clear();

  const mouseTargetIdx = splitTwoPlayers ? 1 : 0;
  const mouseTarget = out[mouseTargetIdx];
  if (mouseTarget) {
    mouseTarget.lookX = (mouseTarget.lookX ?? 0) + mouseX;
    mouseTarget.lookY = (mouseTarget.lookY ?? 0) + mouseY;
    if (allowMouseActions) {
      mouseTarget.pick = mouseTarget.pick || mousePickPressed;
      mouseTarget.interact = mouseTarget.interact || mouseInteractHeld;
      mouseTarget.interactPressed = mouseTarget.interactPressed || mouseInteractPressed;
      mouseTarget.lookReset = Boolean(mouseTarget.lookReset || mouseLookResetPressed);
      const now = typeof performance !== "undefined" ? performance.now() : 0;
      if (wheelForkUpUntil > now) mouseTarget.forkUp = true;
      if (wheelForkDownUntil > now) mouseTarget.forkDown = true;
    }
  }

  if (out[0] && modalSelect) out[0].modalSelect = modalSelect;

  // No modo 2P local na Fase 2, confirmações do terminal (E no J1; L/Numpad2/Enter no J2)
  // não devem fechar nem interagir fora enquanto o painel desse jogador estiver aberto.
  if (splitTwoPlayers && options?.warehouseMode !== false && options?.terminalUsers) {
    for (let i = 0; i < 2; i++) {
      const inp = out[i];
      if (!inp || !options.terminalUsers[i]) continue;
      inp.interact = false;
      inp.interactPressed = false;
      inp.contextPressed = false;
      inp.pick = false;
      inp.dash = false;
      inp.sprint = false;
    }
  }

  mouseX = 0;
  mouseY = 0;
  mousePickPressed = false;
  mouseInteractPressed = false;
  mouseLookResetPressed = false;
  pressed.clear();
  return out;
}

export function clearPressed() {
  pressed.clear();
  queuedModalSelect = undefined;
  queuedTerminalClose.clear();
  queuedTerminalDispatch.clear();
  queuedTerminalPreview.clear();
  mouseX = 0;
  mouseY = 0;
  resetMouseActions();
}
