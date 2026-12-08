import { MODULES, type ModuleKey } from "./epi";
import { normalizeDifficultyMode } from "./sim/difficulty";
import {
  defaultProgress,
  normalizeNames,
  parseProgress,
  PROGRESS_KEY,
  type Progress,
} from "./progress";

export const SAVES_INDEX_KEY = "turno-caotico:saves";
export const SAVE_KEY_PREFIX = "turno-caotico:save:";
export const LEGACY_TREINOS_KEY = "turno-caotico:treinos";
export const MAX_SAVES = 6;

export type TrainedLevels = [boolean, boolean];

export interface SaveMeta {
  id: string;
  nome: string;
  criadoEm: number;
  ultimoUsoEm: number;
}

export interface SavesIndex {
  version: 1;
  activeId: string;
  saves: SaveMeta[];
}

export interface SaveSlotSummary extends SaveMeta {
  active: boolean;
  progress: Progress;
  trainedLevels: TrainedLevels;
}

export type SaveActionResult<T = void> = { ok: true; data: T } | { ok: false; error: string };

interface ExportPayload {
  v: 1;
  nome: string;
  progress: Progress;
  trainedLevels: TrainedLevels;
  checksum: string;
}

export function saveProgressKey(id: string): string {
  return `${SAVE_KEY_PREFIX}${id}`;
}

export function saveTrainedKey(id: string): string {
  return `${SAVE_KEY_PREFIX}${id}:treinos`;
}

let activeIdMem: string | null = null;
let memIndex: SavesIndex | null = null;
const memProgress = new Map<string, Progress>();
const memTrained = new Map<string, TrainedLevels>();
let storageFailed = false;

export function isStorageUnavailable(): boolean {
  return storageFailed;
}

export function resetSavesRuntimeForTest(): void {
  activeIdMem = null;
  memIndex = null;
  memProgress.clear();
  memTrained.clear();
  storageFailed = false;
}

function safeGet(key: string): { ok: boolean; value: string | null } {
  try {
    return { ok: true, value: localStorage.getItem(key) };
  } catch {
    storageFailed = true;
    return { ok: false, value: null };
  }
}

function safeSet(key: string, value: string): boolean {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    storageFailed = true;
    return false;
  }
}

function safeRemove(key: string): boolean {
  try {
    localStorage.removeItem(key);
    return true;
  } catch {
    storageFailed = true;
    return false;
  }
}

function safeKeys(): string[] {
  try {
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (typeof k === "string") keys.push(k);
    }
    return keys;
  } catch {
    storageFailed = true;
    return [];
  }
}

function sanitizeSaveName(raw: string, fallback = "Save"): string {
  const cleaned = raw.trim().replace(/\s+/g, " ").slice(0, 24);
  return cleaned || fallback;
}

function parseTrainedRaw(raw: unknown): TrainedLevels {
  if (Array.isArray(raw)) {
    return [Boolean(raw[0]), Boolean(raw[1])];
  }
  return [false, false];
}

function readTrainedFromKey(key: string): TrainedLevels {
  const got = safeGet(key);
  if (!got.ok || !got.value) return [false, false];
  try {
    return parseTrainedRaw(JSON.parse(got.value));
  } catch {
    return [false, false];
  }
}

function readProgressFromStorageKey(key: string): Progress | null {
  const got = safeGet(key);
  if (!got.ok || !got.value) return null;
  try {
    const raw: unknown = JSON.parse(got.value);
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    return parseProgress(raw);
  } catch {
    return null;
  }
}

function nextSaveId(existingIds: Set<string>): string {
  let n = 1;
  while (existingIds.has(`save-${n}`)) n++;
  return `save-${n}`;
}

function saveExistsInStorage(id: string): boolean {
  if (memProgress.has(id)) return true;
  const got = safeGet(saveProgressKey(id));
  if (!got.ok || !got.value) return false;
  try {
    const parsed: unknown = JSON.parse(got.value);
    return Boolean(parsed && typeof parsed === "object" && !Array.isArray(parsed));
  } catch {
    return false;
  }
}

function findStorageSaveIds(): string[] {
  const ids: string[] = [];
  const seen = new Set<string>();
  for (const key of safeKeys()) {
    if (!key.startsWith(SAVE_KEY_PREFIX)) continue;
    const rest = key.slice(SAVE_KEY_PREFIX.length);
    if (!rest || rest.includes(":")) continue;
    if (seen.has(rest)) continue;
    if (readProgressFromStorageKey(key)) {
      seen.add(rest);
      ids.push(rest);
    }
  }
  return ids.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

function persistIndex(index: SavesIndex): SavesIndex {
  memIndex = {
    version: 1,
    activeId: index.activeId,
    saves: index.saves.map((s) => ({ ...s })),
  };
  activeIdMem = index.activeId;
  safeSet(SAVES_INDEX_KEY, JSON.stringify(memIndex));
  return memIndex;
}

function persistSaveData(id: string, progress: Progress, trained: TrainedLevels): void {
  const normalized = parseProgress(progress);
  const normalizedTrained: TrainedLevels = [Boolean(trained[0]), Boolean(trained[1])];
  memProgress.set(id, normalized);
  memTrained.set(id, normalizedTrained);
  safeSet(saveProgressKey(id), JSON.stringify(normalized));
  safeSet(saveTrainedKey(id), JSON.stringify(normalizedTrained));
}

function buildRecoveredIndex(parsedRaw: unknown, foundIds: string[]): SavesIndex | null {
  const now = Date.now();
  const metaById = new Map<string, SaveMeta>();
  let preferredActiveId: string | null = null;

  if (parsedRaw && typeof parsedRaw === "object" && !Array.isArray(parsedRaw)) {
    const obj = parsedRaw as Record<string, unknown>;
    if (typeof obj.activeId === "string" && obj.activeId.trim()) {
      preferredActiveId = obj.activeId.trim();
    }
    if (Array.isArray(obj.saves)) {
      for (const entry of obj.saves) {
        if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
        const item = entry as Record<string, unknown>;
        const id = typeof item.id === "string" ? item.id.trim() : "";
        if (!id || id.includes(":") || metaById.has(id)) continue;
        if (!saveExistsInStorage(id)) continue;
        const criadoEm =
          typeof item.criadoEm === "number" && Number.isFinite(item.criadoEm) ? item.criadoEm : now;
        const ultimoUsoEm =
          typeof item.ultimoUsoEm === "number" && Number.isFinite(item.ultimoUsoEm)
            ? item.ultimoUsoEm
            : criadoEm;
        metaById.set(id, {
          id,
          nome: sanitizeSaveName(
            typeof item.nome === "string" ? item.nome : "",
            `Save ${metaById.size + 1}`,
          ),
          criadoEm,
          ultimoUsoEm,
        });
      }
    }
  }

  for (const id of foundIds) {
    if (metaById.size >= MAX_SAVES) break;
    if (metaById.has(id)) continue;
    metaById.set(id, {
      id,
      nome: `Save ${metaById.size + 1}`,
      criadoEm: now,
      ultimoUsoEm: now,
    });
  }

  const saves = Array.from(metaById.values()).slice(0, MAX_SAVES);
  if (saves.length === 0) return null;
  const activeId =
    preferredActiveId && saves.some((s) => s.id === preferredActiveId)
      ? preferredActiveId
      : saves[0]!.id;
  return { version: 1, activeId, saves };
}

function isCleanIndex(parsedRaw: unknown): parsedRaw is SavesIndex {
  if (!parsedRaw || typeof parsedRaw !== "object" || Array.isArray(parsedRaw)) return false;
  const obj = parsedRaw as Record<string, unknown>;
  if (obj.version !== 1 || typeof obj.activeId !== "string" || !Array.isArray(obj.saves)) {
    return false;
  }
  if (obj.saves.length === 0 || obj.saves.length > MAX_SAVES) return false;
  const ids = new Set<string>();
  for (const entry of obj.saves) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) return false;
    const item = entry as Record<string, unknown>;
    if (
      typeof item.id !== "string" ||
      !item.id ||
      item.id.includes(":") ||
      ids.has(item.id) ||
      typeof item.nome !== "string" ||
      !item.nome.trim() ||
      typeof item.criadoEm !== "number" ||
      !Number.isFinite(item.criadoEm) ||
      typeof item.ultimoUsoEm !== "number" ||
      !Number.isFinite(item.ultimoUsoEm)
    ) {
      return false;
    }
    if (!saveExistsInStorage(item.id)) return false;
    ids.add(item.id);
  }
  return ids.has(obj.activeId);
}

function ensureIndex(): SavesIndex {
  const indexGet = safeGet(SAVES_INDEX_KEY);
  const storageIds = indexGet.ok ? findStorageSaveIds() : [];

  // Se o localStorage foi limpo externamente (ex.: localStorage.clear() em testes), limpa cache em memória.
  if (indexGet.ok && indexGet.value === null && storageIds.length === 0 && !storageFailed) {
    memIndex = null;
    activeIdMem = null;
    memProgress.clear();
    memTrained.clear();
  }

  if (!indexGet.ok && memIndex && memIndex.saves.length > 0) {
    activeIdMem = memIndex.activeId;
    return memIndex;
  }

  if (indexGet.ok && indexGet.value !== null) {
    try {
      const parsed: unknown = JSON.parse(indexGet.value);
      if (isCleanIndex(parsed)) {
        // Garante também que chaves de saves órfãs criadas fora do índice não se percam.
        const indexedIds = new Set(parsed.saves.map((s) => s.id));
        const hasOrphans = storageIds.some((id) => !indexedIds.has(id));
        if (!hasOrphans) {
          memIndex = {
            version: 1,
            activeId: parsed.activeId,
            saves: parsed.saves.map((s) => ({ ...s })),
          };
          activeIdMem = parsed.activeId;
          return memIndex;
        }
        const merged = buildRecoveredIndex(parsed, storageIds);
        if (merged) return persistIndex(merged);
      }
      const repaired = buildRecoveredIndex(parsed, storageIds);
      if (repaired) return persistIndex(repaired);
    } catch {
      const repaired = buildRecoveredIndex(null, storageIds);
      if (repaired) return persistIndex(repaired);
    }
  } else if (storageIds.length > 0) {
    const repaired = buildRecoveredIndex(null, storageIds);
    if (repaired) return persistIndex(repaired);
  }

  if (memIndex && memIndex.saves.length > 0) {
    activeIdMem = memIndex.activeId;
    return memIndex;
  }

  // Sem índice nem chaves turno-caotico:save:*: migra legado (mantendo backup) ou cria Save 1 vazio.
  const now = Date.now();
  const id = "save-1";
  const legacyProgress = readProgressFromStorageKey(PROGRESS_KEY);
  const legacyTrained = readTrainedFromKey(LEGACY_TREINOS_KEY);
  const initialProgress = legacyProgress ?? defaultProgress();
  const initialTrained: TrainedLevels = legacyProgress ? legacyTrained : [false, false];

  persistSaveData(id, initialProgress, initialTrained);
  return persistIndex({
    version: 1,
    activeId: id,
    saves: [{ id, nome: "Save 1", criadoEm: now, ultimoUsoEm: now }],
  });
}

function readSaveProgress(id: string): Progress {
  const fromStorage = readProgressFromStorageKey(saveProgressKey(id));
  if (fromStorage) {
    memProgress.set(id, fromStorage);
    return fromStorage;
  }
  const fromMem = memProgress.get(id);
  if (fromMem) return parseProgress(fromMem);
  return defaultProgress();
}

function readSaveTrained(id: string): TrainedLevels {
  const got = safeGet(saveTrainedKey(id));
  if (got.ok && got.value) {
    try {
      const parsed = parseTrainedRaw(JSON.parse(got.value));
      memTrained.set(id, parsed);
      return parsed;
    } catch {
      /* fallback below */
    }
  }
  const fromMem = memTrained.get(id);
  return fromMem ? [Boolean(fromMem[0]), Boolean(fromMem[1])] : [false, false];
}

export function getActiveSaveId(): string {
  const idx = ensureIndex();
  activeIdMem = idx.activeId;
  return idx.activeId;
}

export function getActiveSaveMeta(): SaveMeta {
  const idx = ensureIndex();
  return idx.saves.find((s) => s.id === idx.activeId) ?? idx.saves[0]!;
}

export function listSaves(): SaveSlotSummary[] {
  const idx = ensureIndex();
  return idx.saves.map((meta) => ({
    ...meta,
    active: meta.id === idx.activeId,
    progress: readSaveProgress(meta.id),
    trainedLevels: readSaveTrained(meta.id),
  }));
}

export function readActiveSaveProgress(): Progress {
  const id = getActiveSaveId();
  return readSaveProgress(id);
}

export function writeActiveSaveProgress(progress: Progress): void {
  const id = getActiveSaveId();
  const normalized = parseProgress(progress);
  memProgress.set(id, normalized);
  safeSet(saveProgressKey(id), JSON.stringify(normalized));
}

export function readActiveTrainedLevels(): TrainedLevels {
  const id = getActiveSaveId();
  return readSaveTrained(id);
}

export function writeActiveTrainedLevels(levels: TrainedLevels): void {
  const id = getActiveSaveId();
  const normalized: TrainedLevels = [Boolean(levels[0]), Boolean(levels[1])];
  memTrained.set(id, normalized);
  safeSet(saveTrainedKey(id), JSON.stringify(normalized));
}

export function createSaveSlot(rawName: string): SaveActionResult<SaveSlotSummary> {
  const idx = ensureIndex();
  if (idx.saves.length >= MAX_SAVES) {
    return { ok: false, error: `Limite de ${MAX_SAVES} saves atingido.` };
  }
  const nome = sanitizeSaveName(rawName, "");
  if (!nome) {
    return { ok: false, error: "Informe um nome para o novo save." };
  }

  const activeProgress = readSaveProgress(idx.activeId);
  const fresh: Progress = {
    ...defaultProgress(),
    graphics: activeProgress.graphics,
    reduced: activeProgress.reduced,
  };
  const trained: TrainedLevels = [false, false];
  const now = Date.now();
  const existingIds = new Set(idx.saves.map((s) => s.id));
  const id = nextSaveId(existingIds);

  persistSaveData(id, fresh, trained);
  const nextIndex: SavesIndex = {
    version: 1,
    activeId: id,
    saves: [...idx.saves, { id, nome, criadoEm: now, ultimoUsoEm: now }],
  };
  persistIndex(nextIndex);

  return {
    ok: true,
    data: {
      id,
      nome,
      criadoEm: now,
      ultimoUsoEm: now,
      active: true,
      progress: fresh,
      trainedLevels: trained,
    },
  };
}

export function activateSaveSlot(id: string): SaveActionResult<SaveSlotSummary> {
  const idx = ensureIndex();
  const target = idx.saves.find((s) => s.id === id);
  if (!target) {
    return { ok: false, error: "Save não encontrado." };
  }
  const now = Date.now();
  const nextSaves = idx.saves.map((s) => (s.id === id ? { ...s, ultimoUsoEm: now } : s));
  persistIndex({ version: 1, activeId: id, saves: nextSaves });
  return {
    ok: true,
    data: {
      ...target,
      ultimoUsoEm: now,
      active: true,
      progress: readSaveProgress(id),
      trainedLevels: readSaveTrained(id),
    },
  };
}

export function renameSaveSlot(id: string, rawName: string): SaveActionResult<SaveMeta> {
  const idx = ensureIndex();
  const target = idx.saves.find((s) => s.id === id);
  if (!target) {
    return { ok: false, error: "Save não encontrado." };
  }
  const nome = sanitizeSaveName(rawName, "");
  if (!nome) {
    return { ok: false, error: "Informe um nome válido para o save." };
  }
  const updated: SaveMeta = { ...target, nome };
  const nextSaves = idx.saves.map((s) => (s.id === id ? updated : s));
  persistIndex({ version: 1, activeId: idx.activeId, saves: nextSaves });
  return { ok: true, data: updated };
}

export function deleteSaveSlot(
  id: string,
  confirmationName: string,
): SaveActionResult<{ activeId: string }> {
  const idx = ensureIndex();
  if (idx.saves.length <= 1) {
    return {
      ok: false,
      error: "Não é possível excluir o único save restante. Use 'Zerar este save'.",
    };
  }
  const target = idx.saves.find((s) => s.id === id);
  if (!target) {
    return { ok: false, error: "Save não encontrado." };
  }
  if (confirmationName.trim() !== target.nome.trim()) {
    return { ok: false, error: "Digite o nome exato do save para confirmar a exclusão." };
  }

  memProgress.delete(id);
  memTrained.delete(id);
  safeRemove(saveProgressKey(id));
  safeRemove(saveTrainedKey(id));

  const remaining = idx.saves.filter((s) => s.id !== id);
  const nextActiveId = idx.activeId === id ? remaining[0]!.id : idx.activeId;
  const now = Date.now();
  const updatedRemaining = remaining.map((s) =>
    s.id === nextActiveId && idx.activeId === id ? { ...s, ultimoUsoEm: now } : s,
  );
  persistIndex({ version: 1, activeId: nextActiveId, saves: updatedRemaining });
  return { ok: true, data: { activeId: nextActiveId } };
}

export function resetSaveSlot(id: string): SaveActionResult<SaveSlotSummary> {
  const idx = ensureIndex();
  const target = idx.saves.find((s) => s.id === id);
  if (!target) {
    return { ok: false, error: "Save não encontrado." };
  }
  const current = readSaveProgress(id);
  const fresh: Progress = {
    ...defaultProgress(),
    graphics: current.graphics,
    reduced: current.reduced,
  };
  const trained: TrainedLevels = [false, false];
  const now = Date.now();
  persistSaveData(id, fresh, trained);
  const nextSaves = idx.saves.map((s) => (s.id === id ? { ...s, ultimoUsoEm: now } : s));
  persistIndex({ version: 1, activeId: idx.activeId, saves: nextSaves });

  return {
    ok: true,
    data: {
      ...target,
      ultimoUsoEm: now,
      active: idx.activeId === id,
      progress: fresh,
      trainedLevels: trained,
    },
  };
}

function fnv1aHex(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

function encodeBase64Utf8(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]!);
  return btoa(bin);
}

function decodeBase64Utf8(b64: string): string {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

export function exportSaveCode(id = getActiveSaveId()): SaveActionResult<string> {
  const idx = ensureIndex();
  const meta = idx.saves.find((s) => s.id === id);
  if (!meta) {
    return { ok: false, error: "Save não encontrado para exportar." };
  }
  const progress = readSaveProgress(id);
  const trainedLevels = readSaveTrained(id);
  const body = JSON.stringify({
    v: 1 as const,
    nome: meta.nome,
    progress,
    trainedLevels,
  });
  const payload: ExportPayload = {
    v: 1,
    nome: meta.nome,
    progress,
    trainedLevels,
    checksum: fnv1aHex(body),
  };
  try {
    return { ok: true, data: encodeBase64Utf8(JSON.stringify(payload)) };
  } catch {
    return { ok: false, error: "Não foi possível gerar o código de exportação." };
  }
}

function isValidImportedProgressObject(raw: unknown): raw is Record<string, unknown> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return false;
  const d = raw as Record<string, unknown>;
  if (typeof d.coins !== "number" || !Number.isFinite(d.coins) || d.coins < 0) return false;
  if (typeof d.agv !== "number" || !Number.isInteger(d.agv) || d.agv < 0 || d.agv > 3) return false;
  if (
    typeof d.unlocked !== "number" ||
    !Number.isInteger(d.unlocked) ||
    d.unlocked < 1 ||
    d.unlocked > 2
  )
    return false;
  if (!Array.isArray(d.bestStars) || d.bestStars.length !== 2) return false;
  for (const s of d.bestStars) {
    if (typeof s !== "number" || !Number.isInteger(s) || s < 0 || s > 3) return false;
  }
  if (!d.modules || typeof d.modules !== "object" || Array.isArray(d.modules)) return false;
  const mods = d.modules as Record<string, unknown>;
  for (const key of Object.keys(MODULES) as ModuleKey[]) {
    const lv = mods[key];
    if (typeof lv !== "number" || !Number.isInteger(lv) || lv < 0 || lv > 3) return false;
  }
  if (!Array.isArray(d.names) || d.names.length === 0 || d.names.some((n) => typeof n !== "string"))
    return false;
  if (d.graphics !== "alta" && d.graphics !== "media" && d.graphics !== "baixa") return false;
  if (typeof d.reduced !== "boolean") return false;
  if (normalizeDifficultyMode(d.difficultyMode) !== d.difficultyMode) return false;
  if (!d.stockByProduct || typeof d.stockByProduct !== "object" || Array.isArray(d.stockByProduct))
    return false;
  const stock = d.stockByProduct as Record<string, unknown>;
  for (const prod of ["lanterna", "radio", "controle"] as const) {
    const qty = stock[prod];
    if (typeof qty !== "number" || !Number.isInteger(qty) || qty < 0 || qty > 99) return false;
  }
  return true;
}

export function importSaveCode(rawCode: string): SaveActionResult<SaveSlotSummary> {
  const idx = ensureIndex();
  if (idx.saves.length >= MAX_SAVES) {
    return {
      ok: false,
      error: `Limite de ${MAX_SAVES} saves atingido. Exclua um save antes de importar.`,
    };
  }
  const trimmed = rawCode.trim();
  if (!trimmed) {
    return { ok: false, error: "Cole o código de save para importar." };
  }

  let decodedJson: unknown;
  try {
    const text = decodeBase64Utf8(trimmed);
    decodedJson = JSON.parse(text);
  } catch {
    return { ok: false, error: "Código inválido: formato Base64/JSON incorreto." };
  }

  if (!decodedJson || typeof decodedJson !== "object" || Array.isArray(decodedJson)) {
    return { ok: false, error: "Código inválido: estrutura incompatível." };
  }

  const obj = decodedJson as Record<string, unknown>;
  if (obj.v !== 1) {
    return { ok: false, error: "Versão do código não suportada." };
  }
  if (typeof obj.nome !== "string" || !obj.nome.trim()) {
    return { ok: false, error: "Código inválido: nome do save ausente." };
  }
  if (typeof obj.checksum !== "string" || !obj.checksum) {
    return { ok: false, error: "Código inválido: checksum ausente." };
  }
  if (
    !Array.isArray(obj.trainedLevels) ||
    obj.trainedLevels.length !== 2 ||
    obj.trainedLevels.some((v) => typeof v !== "boolean")
  ) {
    return { ok: false, error: "Código inválido: dados de treino inválidos." };
  }
  if (!isValidImportedProgressObject(obj.progress)) {
    return { ok: false, error: "Código inválido: progresso fora dos limites esperados." };
  }

  const expectedChecksum = fnv1aHex(
    JSON.stringify({
      v: 1,
      nome: obj.nome,
      progress: obj.progress,
      trainedLevels: obj.trainedLevels,
    }),
  );
  if (obj.checksum !== expectedChecksum) {
    return { ok: false, error: "Código inválido ou adulterado (checksum incorreto)." };
  }

  const sanitizedProgress = parseProgress(obj.progress);
  sanitizedProgress.names = normalizeNames(sanitizedProgress.names);
  const trained = parseTrainedRaw(obj.trainedLevels);
  const nome = sanitizeSaveName(obj.nome, "Save importado");
  const now = Date.now();
  const id = nextSaveId(new Set(idx.saves.map((s) => s.id)));

  persistSaveData(id, sanitizedProgress, trained);
  persistIndex({
    version: 1,
    activeId: idx.activeId,
    saves: [...idx.saves, { id, nome, criadoEm: now, ultimoUsoEm: now }],
  });

  return {
    ok: true,
    data: {
      id,
      nome,
      criadoEm: now,
      ultimoUsoEm: now,
      active: false,
      progress: sanitizedProgress,
      trainedLevels: trained,
    },
  };
}
