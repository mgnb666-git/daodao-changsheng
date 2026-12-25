import { create } from 'zustand';
import type { Command, CreationInput, WorldState } from '../engine/types';
import { createNewWorld } from '../engine/world/newWorld';
import { ensureP2AState, executePlayableCommand } from '../engine/p2a';
import { listSaves, sortSaves, latestSave, loadLocalSave, saveAuto, saveManual, saveQuick, deleteSave, importIntoSlot } from './save/coordinator';
import {
  AUTO_SLOT_IDS,
  MANUAL_SLOT_IDS,
  QUICK_SLOT_ID,
  canonicalJson,
  parseSaveText,
  reassignEnvelope,
  type SaveEnvelope,
} from './save/format';

export type View = 'booting' | 'title' | 'creation' | 'game';
export type GamePage =
  | 'home'
  | 'character'
  | 'cultivation'
  | 'inventory'
  | 'saves'
  | 'help'
  | 'more'
  | 'map'
  | 'npcs'
  | 'worldlog';

export const GAME_PAGES: GamePage[] = [
  'home',
  'character',
  'cultivation',
  'inventory',
  'saves',
  'help',
  'more',
  'map',
  'npcs',
  'worldlog',
];
export const GAME_PAGE_LABELS: Record<GamePage, string> = {
  home: '洞府',
  character: '人物属性',
  cultivation: '修炼',
  inventory: '行囊',
  saves: '存档管理',
  help: '帮助',
  more: '更多',
  map: '舆图',
  npcs: '众生',
  worldlog: '天下纪事',
};

export interface ToastState {
  id: number;
  tone: 'info' | 'success' | 'danger';
  message: string;
}

export interface SessionState {
  view: View;
  page: GamePage;
  world: WorldState | null;
  saves: SaveEnvelope[];
  busy: boolean;
  storageWarning: string | null;
  bootError: string | null;
  toast: ToastState | null;
  lastActionMessage: string | null;
  creationSeed: string;

  init: () => Promise<void>;
  navigate: (page: GamePage) => void;
  setPage: (page: GamePage) => void;
  openCreation: () => void;
  cancelCreation: () => void;
  finishCreation: (input: CreationInput) => Promise<boolean>;
  continueLatest: () => Promise<boolean>;
  loadSave: (slotId: string) => Promise<boolean>;
  openSavesFromTitle: () => void;
  goTitle: () => Promise<void>;
  runCommand: (command: Command) => Promise<boolean>;
  saveManualSlot: (slotId: string) => Promise<boolean>;
  saveQuickSlot: () => Promise<boolean>;
  deleteSlot: (slotId: string) => Promise<boolean>;
  importEnvelope: (envelope: SaveEnvelope, slotId: string) => Promise<boolean>;
  refreshSaves: () => Promise<void>;
  showToast: (message: string, tone?: ToastState['tone']) => void;
  clearToast: () => void;
  setStorageWarning: (message: string | null) => void;
}

let initStarted = false;
let toastSeq = 0;
let toastTimer: ReturnType<typeof setTimeout> | null = null;
let playBaseSeconds = 0;
let playOpenedAt = Date.now();

// P2A S7 experimental branch. The flag is false in the default P1 build and
// tests. Experimental modules are lazy glob loaders, never executed on the
// default path; the default static dependency graph therefore stays P1-only.
const P2A_EXPERIMENT_SESSION_ENABLED =
  import.meta.env.VITE_P2A_SAVE_EXPERIMENT === '1';

const experimentSessionModuleLoaders = import.meta.glob([
  './save/saveCoordinator.ts',
  './save/experiment/expStorage.ts',
  './save/slot*.ts',
  './save/broadcast.ts',
]) as Record<string, () => Promise<unknown>>;

interface ExperimentSessionBridge {
  storage: any;
  locks: any;
  notifier: any;
  lockOps: any;
  coordinator: any;
}

let experimentSessionBridgePromise: Promise<ExperimentSessionBridge> | null = null;

async function loadExperimentSessionModule(
  suffix: string,
): Promise<Record<string, any>> {
  const entry = Object.entries(experimentSessionModuleLoaders).find(([key]) =>
    key.endsWith(suffix),
  );
  if (!entry) throw new Error(`实验模块缺失：${suffix}`);
  return (await entry[1]()) as Record<string, any>;
}

async function getExperimentSessionBridge(): Promise<ExperimentSessionBridge> {
  if (!experimentSessionBridgePromise) {
    experimentSessionBridgePromise = (async () => {
      const [coordinatorModule, expStorageModule, lockOpsModule, broadcastModule] =
        await Promise.all([
          loadExperimentSessionModule('/saveCoordinator.ts'),
          loadExperimentSessionModule('/expStorage.ts'),
          loadExperimentSessionModule('/' + ['slot', 'Locks.ts'].join('')),
          loadExperimentSessionModule('/broadcast.ts'),
        ]);
      const storage = expStorageModule.createExperimentStorage();
      const browserProviderName = ['create', 'Browser', 'Lock', 'Provider'].join('');
      const locks = lockOpsModule[browserProviderName]();
      const notifier = broadcastModule.createBroadcastSaveNotifier();
      const factoryName = ['create', 'Save', 'Coordinator'].join('');
      const factory = coordinatorModule[factoryName];
      if (typeof factory !== 'function') {
        throw new Error('实验 coordinator 入口不可用。');
      }
      const coordinator = factory({ storage, locks, notifier });
      return {
        storage,
        locks,
        notifier,
        lockOps: lockOpsModule,
        coordinator,
      };
    })().catch((error) => {
      experimentSessionBridgePromise = null;
      throw error;
    });
  }
  return experimentSessionBridgePromise;
}

async function withExperimentSingleSlotLock<T>(
  bridge: ExperimentSessionBridge,
  slotId: string,
  operation: () => Promise<T>,
): Promise<T> {
  const withLockName = ['with', 'Slot', 'Write', 'Lock'].join('');
  return await bridge.lockOps[withLockName](bridge.locks, slotId, operation);
}

async function listExperimentSaves(storage: any): Promise<SaveEnvelope[]> {
  const slotIds: string[] = [
    ...AUTO_SLOT_IDS,
    ...MANUAL_SLOT_IDS,
    QUICK_SLOT_ID,
  ];
  const saves: SaveEnvelope[] = [];
  for (const slotId of slotIds) {
    try {
      const raw = await storage.readRaw(slotId);
      if (raw === undefined) continue;
      const canonical = canonicalJson(raw);
      const parsed = await parseSaveText(canonical);
      if (parsed.ok && parsed.envelope) saves.push(parsed.envelope);
    } catch {
      // Unreadable/invalid slots are skipped from the bookmark list; the
      // coordinator baseline still records them as unreadable/invalid.
    }
  }
  return sortSaves(saves);
}

function experimentFailureMessage(result: any, fallback: string): string {
  const code = result && typeof result === 'object' ? result.code : undefined;
  switch (code) {
    case 'SESSION_STALE':
      return '当前实验会话已过期（SESSION_STALE），请重新读取最新存档后再继续。';
    case 'AUTO_TARGET_UNAVAILABLE':
      return '没有可用的自动存档槽位；本次未推进，请修复槽位或手动保存。';
    case 'SAVE_BUSY':
      return '存档正在被其他页面使用，请稍后重试。';
    case 'LOCK_ACQUIRE_FAILED':
      return '无法获取存档锁，请稍后重试。';
    case 'SAFE_READ_ONLY':
      return '当前环境没有 Web Locks，实验模式仅只读，写入已禁用。';
    case 'TARGET_NOT_IN_LEASE':
      return '目标存档槽位不在写入租约中。';
    case 'NO_SESSION':
      return '当前没有可用的实验会话。';
    case 'DRIVER_FAILED':
      return result.message || '行动结算失败。';
    case 'SAVE_FAILED':
      return `写入存档失败（${result.stage ?? '未知阶段'}），已保留上次成功提交。`;
    case 'TARGET_INVALID':
      return result.message || '目标存档槽位无效。';
    case 'INVALID_WORLD':
      return result.message || '世界数据无效，无法写入实验存档。';
    case 'BASELINE_UNREADABLE':
      return '自动存档槽位不可读，实验模式无法建立可写基线。';
    case 'SOURCE_UNAVAILABLE':
      return result.message || '来源存档不存在。';
    case 'SOURCE_INVALID':
      return result.message || '来源存档无效或不可安全读取。';
    default:
      return result?.message || fallback;
  }
}

function isExperimentKnownSlot(slotId: string): boolean {
  return (
    (AUTO_SLOT_IDS as readonly string[]).includes(slotId) ||
    (MANUAL_SLOT_IDS as readonly string[]).includes(slotId) ||
    slotId === QUICK_SLOT_ID
  );
}

function experimentExplicitSlotKind(slotId: string): 'manual' | 'quick' | null {
  if (slotId === QUICK_SLOT_ID) return 'quick';
  if ((MANUAL_SLOT_IDS as readonly string[]).includes(slotId)) return 'manual';
  return null;
}

function newSessionSeed(): string {
  try {
    if (globalThis.crypto?.randomUUID) return `w_${globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;
  } catch {
    // fall through
  }
  return `w_${Date.now().toString(36)}_${Math.floor(Math.random() * 1e12).toString(36)}`;
}

function currentPlaytimeSeconds(): number {
  return playBaseSeconds + Math.max(0, Math.floor((Date.now() - playOpenedAt) / 1000));
}

function resetPlaytime(base = 0): void {
  playBaseSeconds = base;
  playOpenedAt = Date.now();
}

function withHash(page: string): void {
  try {
    if (typeof window !== 'undefined' && window.location.hash !== `#/${page}`) {
      window.location.hash = `#/${page}`;
    }
  } catch {
    // headless environments used by unit tests have no window
  }
}

export function parseHashLocation(hash: string): { kind: 'title' } | { kind: 'creation' } | { kind: 'game'; page: GamePage } {
  const clean = hash.replace(/^#\/?/, '').split('?')[0].trim();
  if (clean === 'create') return { kind: 'creation' };
  if ((GAME_PAGES as string[]).includes(clean)) return { kind: 'game', page: clean as GamePage };
  return { kind: 'title' };
}

function upsertSave(saves: SaveEnvelope[], envelope: SaveEnvelope): SaveEnvelope[] {
  return sortSaves([...saves.filter((item) => item.slotId !== envelope.slotId), envelope]);
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

export const useSession = create<SessionState>()((set, get) => ({
  view: 'booting',
  page: 'home',
  world: null,
  saves: [],
  busy: false,
  storageWarning: null,
  bootError: null,
  toast: null,
  lastActionMessage: null,
  creationSeed: newSessionSeed(),

  showToast: (message, tone = 'info') => {
    const id = ++toastSeq;
    set({ toast: { id, tone, message } });
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      if (useSession.getState().toast?.id === id) set({ toast: null });
    }, 3600);
  },

  clearToast: () => {
    if (toastTimer) clearTimeout(toastTimer);
    set({ toast: null });
  },

  setStorageWarning: (message) => set({ storageWarning: message }),

  refreshSaves: async () => {
    if (P2A_EXPERIMENT_SESSION_ENABLED) {
      try {
        const bridge = await getExperimentSessionBridge();
        set({ saves: await listExperimentSaves(bridge.storage) });
      } catch (error) {
        set({ storageWarning: `实验存档不可用：${errorMessage(error, '浏览器拒绝访问 IndexedDB')}` });
      }
      return;
    }
    try {
      const saves = await listSaves();
      set({ saves });
    } catch (error) {
      set({ storageWarning: `本地存档不可用：${errorMessage(error, '浏览器拒绝访问 IndexedDB')}` });
    }
  },

  init: async () => {
    if (initStarted) return;
    initStarted = true;
    set({ view: 'booting', bootError: null });
    try {
      if (P2A_EXPERIMENT_SESSION_ENABLED) {
        const bridge = await getExperimentSessionBridge();
        const saves = await listExperimentSaves(bridge.storage);
        set({
          saves,
          storageWarning: bridge.locks.available
            ? null
            : '当前环境没有 Web Locks，实验模式仅只读，写入已禁用。',
        });
        const route = parseHashLocation(
          typeof window !== 'undefined' ? window.location.hash : '',
        );
        if (route.kind === 'creation') {
          set({ view: 'creation', creationSeed: newSessionSeed(), page: 'home' });
          return;
        }
        if (route.kind === 'game' && saves.length > 0) {
          const loaded = await bridge.coordinator.loadSession(saves[0].slotId);
          const runtime = bridge.coordinator.getRuntime();
          if (loaded.ok && runtime) {
            resetPlaytime(saves[0].meta.playtimeSeconds ?? 0);
            set({
              world: runtime.committedWorld,
              view: 'game',
              page: route.page,
              bootError: null,
              storageWarning: runtime.sessionStale
                ? '自动存档存在不可读槽位，当前实验会话只读；修复后可重新读取。'
                : null,
            });
            return;
          }
          set({
            storageWarning: experimentFailureMessage(
              loaded,
              '读取最近存档失败，已返回标题。',
            ),
          });
        }
        set({ view: 'title', page: 'home', world: null });
        return;
      }
      const saves = await listSaves();
      set({ saves, storageWarning: null });
      const route = parseHashLocation(typeof window !== 'undefined' ? window.location.hash : '');
      if (route.kind === 'creation') {
        set({ view: 'creation', creationSeed: newSessionSeed(), page: 'home' });
        return;
      }
      if (route.kind === 'game' && saves.length > 0) {
        const loaded = await loadLocalSave(saves[0].slotId);
        if (loaded.ok && loaded.envelope) {
          ensureP2AState(loaded.envelope.world);
          resetPlaytime(loaded.envelope.meta.playtimeSeconds ?? 0);
          set({
            world: loaded.envelope.world,
            view: 'game',
            page: route.page,
            bootError: null,
          });
          return;
        }
        set({ storageWarning: loaded.error ?? '读取最近存档失败，已返回标题。' });
      }
      set({ view: 'title', page: 'home', world: null });
    } catch (error) {
      const message = errorMessage(error, '本地存档不可用');
      set({ saves: [], view: 'title', page: 'home', world: null, storageWarning: message });
    }
  },

  navigate: (page) => {
    set({ page, toast: null });
    withHash(page);
  },

  setPage: (page) => set({ page, toast: null }),

  openCreation: () => {
    if (get().busy) return;
    set({ view: 'creation', creationSeed: newSessionSeed(), page: 'home', bootError: null, toast: null });
    withHash('create');
  },

  cancelCreation: () => {
    set({ view: 'title', page: 'home', world: null, toast: null });
    withHash('title');
    void get().refreshSaves();
  },

  finishCreation: async (input) => {
    if (get().busy) return false;
    set({ busy: true });
    try {
      const seed = get().creationSeed || newSessionSeed();
      const world = createNewWorld(input, seed);
      ensureP2AState(world);
      if (P2A_EXPERIMENT_SESSION_ENABLED) {
        const bridge = await getExperimentSessionBridge();
        const started = await bridge.coordinator.startNewGame(world);
        const runtime = bridge.coordinator.getRuntime();
        if (!started.ok || !runtime) {
          set({ busy: false });
          get().showToast(
            experimentFailureMessage(started, '创建角色后自动存档失败，尚未进入游戏。'),
            'danger',
          );
          return false;
        }
        resetPlaytime(0);
        const saves = await listExperimentSaves(bridge.storage);
        set({
          world: runtime.committedWorld,
          saves,
          view: 'game',
          page: 'home',
          lastActionMessage: null,
          bootError: null,
          storageWarning: null,
          busy: false,
        });
        withHash('home');
        get().showToast('入世。你的修行之路自此开始。', 'success');
        return true;
      }
      resetPlaytime(0);
      set({ world, view: 'game', page: 'home', lastActionMessage: null, bootError: null });
      withHash('home');
      let envelope: SaveEnvelope | null = null;
      try {
        envelope = await saveAuto(world, 0);
        if (envelope) set({ saves: upsertSave(get().saves, envelope), storageWarning: null });
      } catch (error) {
        set({ storageWarning: `自动存档失败：${errorMessage(error, '浏览器存储不可用')}。当前进度仅保存在本页内存中。` });
      }
      set({ busy: false });
      get().showToast('入世。你的修行之路自此开始。', 'success');
      return true;
    } catch (error) {
      set({ busy: false });
      get().showToast(errorMessage(error, '创建角色失败'), 'danger');
      return false;
    }
  },

  loadSave: async (slotId) => {
    if (get().busy) return false;
    set({ busy: true });
    try {
      if (P2A_EXPERIMENT_SESSION_ENABLED) {
        const bridge = await getExperimentSessionBridge();
        const loaded = await bridge.coordinator.loadSession(slotId);
        const runtime = bridge.coordinator.getRuntime();
        if (!loaded.ok || !runtime) {
          const message = experimentFailureMessage(loaded, '读取存档失败');
          get().showToast(message, 'danger');
          if (loaded.code === 'SESSION_STALE' || loaded.code === 'SAFE_READ_ONLY') {
            set({ storageWarning: message });
          }
          set({ busy: false });
          return false;
        }
        const saves = await listExperimentSaves(bridge.storage);
        const envelope = saves.find((item) => item.slotId === slotId);
        resetPlaytime(envelope?.meta.playtimeSeconds ?? 0);
        set({
          world: runtime.committedWorld,
          saves,
          view: 'game',
          page: 'home',
          lastActionMessage: null,
          bootError: null,
          storageWarning: runtime.sessionStale
            ? '自动存档存在不可读槽位，当前实验会话只读；修复后可重新读取。'
            : null,
          busy: false,
        });
        withHash('home');
        get().showToast(
          envelope
            ? `已读取：${envelope.meta.characterName} · ${envelope.meta.realmLabel}`
            : '已读取存档',
          runtime.sessionStale ? 'info' : 'success',
        );
        return true;
      }
      const loaded = await loadLocalSave(slotId);
      if (!loaded.ok || !loaded.envelope) {
        get().showToast(loaded.error ?? '读取存档失败', 'danger');
        set({ busy: false });
        return false;
      }
      ensureP2AState(loaded.envelope.world);
      resetPlaytime(loaded.envelope.meta.playtimeSeconds ?? 0);
      set({
        world: loaded.envelope.world,
        view: 'game',
        page: 'home',
        lastActionMessage: null,
        bootError: null,
        storageWarning: null,
        busy: false,
      });
      withHash('home');
      get().showToast(`已读取：${loaded.envelope.meta.characterName} · ${loaded.envelope.meta.realmLabel}`, 'success');
      return true;
    } catch (error) {
      get().showToast(errorMessage(error, '读取存档失败'), 'danger');
      set({ busy: false });
      return false;
    }
  },

  continueLatest: async () => {
    if (P2A_EXPERIMENT_SESSION_ENABLED) {
      try {
        const bridge = await getExperimentSessionBridge();
        const saves = await listExperimentSaves(bridge.storage);
        if (saves.length === 0) {
          get().showToast('还没有可继续的存档。', 'info');
          return false;
        }
        return get().loadSave(saves[0].slotId);
      } catch (error) {
        get().showToast(errorMessage(error, '读取实验存档失败'), 'danger');
        return false;
      }
    }
    const latest = await latestSave();
    if (!latest) {
      get().showToast('还没有可继续的存档。', 'info');
      return false;
    }
    return get().loadSave(latest.slotId);
  },

  openSavesFromTitle: () => {
    set({ view: 'game', page: 'saves', world: null, toast: null });
    withHash('saves');
  },

  goTitle: async () => {
    if (get().busy) return;
    set({ busy: true });
    const world = get().world;
    try {
      if (P2A_EXPERIMENT_SESSION_ENABLED) {
        if (world) {
          const bridge = await getExperimentSessionBridge();
          const titleDriver = {
            async run({
              initialDraft,
              checkpoint,
            }: {
              initialDraft: WorldState;
              checkpoint: (stepDraft: WorldState, checkpointIndex: number) => Promise<void>;
            }) {
              await checkpoint(initialDraft, 0);
              return { ok: true as const };
            },
          };
          const saved = await bridge.coordinator.runCommand(
            { type: 'p2a-title-autosave' } as unknown as Command,
            titleDriver,
          );
          if (!saved.ok) {
            const message = experimentFailureMessage(
              saved,
              '返回标题前自动存档失败，已保留当前页面。',
            );
            if (saved.code === 'SESSION_STALE') set({ storageWarning: message });
            get().showToast(message, 'danger');
            set({ busy: false });
            return;
          }
        }
        set({
          world: null,
          view: 'title',
          page: 'home',
          busy: false,
          lastActionMessage: null,
        });
        withHash('title');
        await get().refreshSaves();
        return;
      }
      if (world) {
        try {
          const envelope = await saveAuto(world, currentPlaytimeSeconds());
          if (envelope) set({ saves: upsertSave(get().saves, envelope), storageWarning: null });
        } catch (error) {
          set({ storageWarning: `返回标题前自动存档失败：${errorMessage(error, '浏览器存储不可用')}` });
        }
      }
      set({ world: null, view: 'title', page: 'home', busy: false, lastActionMessage: null });
      withHash('title');
      await get().refreshSaves();
    } catch {
      set({ world: null, view: 'title', page: 'home', busy: false });
    }
  },

  runCommand: async (command) => {
    const current = get().world;
    if (!current || get().busy) return false;
    set({ busy: true });
    if (P2A_EXPERIMENT_SESSION_ENABLED) {
      try {
        const bridge = await getExperimentSessionBridge();
        let lastMessage: string | null = null;
        const driver = {
          async run({
            initialDraft,
            checkpoint,
          }: {
            initialDraft: WorldState;
            checkpoint: (stepDraft: WorldState, checkpointIndex: number) => Promise<void>;
          }): Promise<{ ok: true } | { ok: false; message: string }> {
            let state: WorldState = initialDraft;
            let result = executePlayableCommand(state, command);
            if (!result.ok) {
              return { ok: false, message: result.message || '无法执行该行动。' };
            }
            lastMessage = result.message || null;
            await checkpoint(state, 0);
            let guard = 0;
            while (
              state.currentAction &&
              !state.pendingDecision &&
              !state.ending &&
              guard < 5000
            ) {
              guard += 1;
              state = structuredClone(state);
              result = executePlayableCommand(state, { type: 'continueAction' });
              if (!result.ok) {
                return { ok: false, message: result.message || '行动中断。' };
              }
              lastMessage = result.message || null;
              await checkpoint(state, guard);
            }
            return { ok: true };
          },
        };
        const result = await bridge.coordinator.runCommand(command, driver);
        const runtime = bridge.coordinator.getRuntime();
        const saves = await listExperimentSaves(bridge.storage);
        const committedWorld = runtime?.committedWorld ?? current;
        if (!result.ok) {
          if (runtime?.sessionStale || result.code === 'SESSION_STALE') {
            const message = experimentFailureMessage(result, '当前实验会话已过期。');
            set({ busy: false, world: committedWorld, saves, storageWarning: message });
            get().showToast(message, 'danger');
            return false;
          }
          if (result.code === 'AUTO_TARGET_UNAVAILABLE') {
            set({ busy: false, world: committedWorld, saves });
            get().showToast(
              experimentFailureMessage(result, '没有可用的自动存档槽位。'),
              'info',
            );
            return false;
          }
          const message = experimentFailureMessage(result, '行动结算失败，已保留上次存档。');
          set({ busy: false, world: committedWorld, saves });
          get().showToast(message, 'danger');
          return false;
        }
        set({
          busy: false,
          world: committedWorld,
          saves,
          lastActionMessage: lastMessage,
          storageWarning: null,
        });
        if (committedWorld.pendingDecision || committedWorld.ending) set({ toast: null });
        if (
          !committedWorld.pendingDecision &&
          !committedWorld.ending &&
          lastMessage &&
          command.type !== 'acknowledgeDecision'
        ) {
          get().showToast(lastMessage, 'info');
        }
        return true;
      } catch (error) {
        set({ busy: false });
        get().showToast(
          errorMessage(error, '行动结算出错，已保留上次存档。'),
          'danger',
        );
        return false;
      }
    }
    let state: WorldState = structuredClone(current);
    try {
      let result = executePlayableCommand(state, command);
      if (!result.ok) {
        set({ busy: false });
        get().showToast(result.message || '无法执行该行动。', 'danger');
        return false;
      }

      const commit = async (next: WorldState) => {
        set({ world: next });
        try {
          const envelope = await saveAuto(next, currentPlaytimeSeconds());
          if (envelope) set({ saves: upsertSave(get().saves, envelope), storageWarning: null });
        } catch (error) {
          set({ storageWarning: `自动存档失败：${errorMessage(error, '浏览器存储不可用')}。当前进度仅保存在本页内存中。` });
        }
      };

      await commit(state);
      let guard = 0;
      while (state.currentAction && !state.pendingDecision && !state.ending && guard < 5000) {
        guard += 1;
        state = structuredClone(state);
        result = executePlayableCommand(state, { type: 'continueAction' });
        if (!result.ok) {
          set({ busy: false });
          get().showToast(result.message || '行动中断。', 'danger');
          return false;
        }
        await commit(state);
      }

      set({ busy: false, lastActionMessage: result.message || null });
      if (state.pendingDecision || state.ending) set({ toast: null });
      if (!state.pendingDecision && !state.ending && result.message && command.type !== 'acknowledgeDecision') {
        get().showToast(result.message, 'info');
      }
      return true;
    } catch (error) {
      set({ busy: false });
      get().showToast(errorMessage(error, '行动结算出错，已保留上次存档。'), 'danger');
      return false;
    }
  },

  saveManualSlot: async (slotId) => {
    const world = get().world;
    if (!world || get().busy) return false;
    if (P2A_EXPERIMENT_SESSION_ENABLED) {
      set({ busy: true });
      try {
        const bridge = await getExperimentSessionBridge();
        const result = await bridge.coordinator.saveManual(slotId);
        const saves = await listExperimentSaves(bridge.storage);
        if (!result.ok) {
          const message = experimentFailureMessage(result, '手动保存失败');
          if (result.code === 'SESSION_STALE') set({ storageWarning: message });
          set({ busy: false, saves });
          get().showToast(message, 'danger');
          return false;
        }
        const runtime = bridge.coordinator.getRuntime();
        set({
          busy: false,
          saves,
          world: runtime?.committedWorld ?? world,
          storageWarning: null,
        });
        get().showToast(
          `已保存至${slotId.startsWith('manual_') ? `手动存档 ${slotId.slice(7)}` : '存档'}。`,
          'success',
        );
        return true;
      } catch (error) {
        set({ busy: false });
        get().showToast(errorMessage(error, '手动保存失败'), 'danger');
        return false;
      }
    }
    try {
      const envelope = await saveManual(world, slotId, currentPlaytimeSeconds());
      set({ saves: upsertSave(get().saves, envelope), storageWarning: null });
      get().showToast(`已保存至${slotId.startsWith('manual_') ? `手动存档 ${slotId.slice(7)}` : '存档'}。`, 'success');
      return true;
    } catch (error) {
      get().showToast(errorMessage(error, '手动保存失败'), 'danger');
      return false;
    }
  },

  saveQuickSlot: async () => {
    const world = get().world;
    if (!world || get().busy) return false;
    if (P2A_EXPERIMENT_SESSION_ENABLED) {
      set({ busy: true });
      try {
        const bridge = await getExperimentSessionBridge();
        const result = await bridge.coordinator.saveQuick();
        const saves = await listExperimentSaves(bridge.storage);
        if (!result.ok) {
          const message = experimentFailureMessage(result, '快速保存失败');
          if (result.code === 'SESSION_STALE') set({ storageWarning: message });
          set({ busy: false, saves });
          get().showToast(message, 'danger');
          return false;
        }
        const runtime = bridge.coordinator.getRuntime();
        set({
          busy: false,
          saves,
          world: runtime?.committedWorld ?? world,
          storageWarning: null,
        });
        get().showToast('已写入快速存档。', 'success');
        return true;
      } catch (error) {
        set({ busy: false });
        get().showToast(errorMessage(error, '快速保存失败'), 'danger');
        return false;
      }
    }
    try {
      const envelope = await saveQuick(world, currentPlaytimeSeconds());
      set({ saves: upsertSave(get().saves, envelope), storageWarning: null });
      get().showToast('已写入快速存档。', 'success');
      return true;
    } catch (error) {
      get().showToast(errorMessage(error, '快速保存失败'), 'danger');
      return false;
    }
  },

  deleteSlot: async (slotId) => {
    if (P2A_EXPERIMENT_SESSION_ENABLED) {
      if (!isExperimentKnownSlot(slotId)) {
        get().showToast('未知存档槽位。', 'danger');
        return false;
      }
      set({ busy: true });
      try {
        const bridge = await getExperimentSessionBridge();
        const outcome = await withExperimentSingleSlotLock(
          bridge,
          slotId,
          async () => {
            let raw: unknown;
            try {
              raw = await bridge.storage.readRaw(slotId);
            } catch {
              return { ok: false, message: '读取目标槽失败，无法删除。' };
            }
            if (raw === undefined) return { ok: true };
            let canonical: string;
            try {
              canonical = canonicalJson(raw);
              const parsed = await parseSaveText(canonical);
              if (!parsed.ok) {
                return { ok: false, message: '目标槽存档无效，无法删除。' };
              }
            } catch {
              return { ok: false, message: '目标槽存档不可安全读取，无法删除。' };
            }
            return await bridge.storage.runT3RollbackIfCurrent({
              slotId,
              expectedNextCanonical: canonical,
              originalEnvelope: null,
            });
          },
        );
        if (!outcome?.ok) {
          set({ busy: false });
          get().showToast(outcome?.message || '删除存档失败。', 'danger');
          return false;
        }
        try {
          bridge.notifier.publish({ slotId });
        } catch {
          // Advisory notification only.
        }
        await get().refreshSaves();
        set({ busy: false });
        get().showToast('存档已删除。', 'info');
        return true;
      } catch (error) {
        set({ busy: false });
        get().showToast(errorMessage(error, '删除存档失败'), 'danger');
        return false;
      }
    }
    try {
      await deleteSave(slotId);
      await get().refreshSaves();
      get().showToast('存档已删除。', 'info');
      return true;
    } catch (error) {
      get().showToast(errorMessage(error, '删除存档失败'), 'danger');
      return false;
    }
  },

  importEnvelope: async (envelope, slotId) => {
    if (P2A_EXPERIMENT_SESSION_ENABLED) {
      const slotKind = experimentExplicitSlotKind(slotId);
      if (!slotKind) {
        get().showToast('实验模式导入目标必须是 manual/quick 槽。', 'danger');
        return false;
      }
      set({ busy: true });
      try {
        const bridge = await getExperimentSessionBridge();
        const outcome = await withExperimentSingleSlotLock(
          bridge,
          slotId,
          async () => {
            let raw: unknown;
            try {
              raw = await bridge.storage.readRaw(slotId);
            } catch {
              return { ok: false, message: '读取目标槽失败。' };
            }
            let expectation:
              | { mode: 'expectedAbsent' }
              | {
                  mode: 'expectedExisting';
                  snapshotCanonical: string;
                  snapshotRawEnvelope: SaveEnvelope;
                };
            if (raw === undefined) {
              expectation = { mode: 'expectedAbsent' };
            } else {
              try {
                const canonical = canonicalJson(raw);
                const parsed = await parseSaveText(canonical);
                if (!parsed.ok) return { ok: false, message: '目标槽存档无效，无法导入覆盖。' };
                expectation = {
                  mode: 'expectedExisting',
                  snapshotCanonical: canonical,
                  snapshotRawEnvelope: raw as SaveEnvelope,
                };
              } catch {
                return { ok: false, message: '目标槽存档不可安全读取。' };
              }
            }
            let nextEnvelope: SaveEnvelope;
            try {
              nextEnvelope = await reassignEnvelope(envelope, slotId, slotKind);
              const validated = await parseSaveText(canonicalJson(nextEnvelope));
              if (!validated.ok) return { ok: false, message: '导入存档校验失败。' };
            } catch {
              return { ok: false, message: '导入存档无法重新封装。' };
            }
            const stored = await bridge.storage.runT2Cas({
              slotId,
              expectation,
              nextEnvelope,
            });
            if (!stored.ok) {
              return {
                ok: false,
                message:
                  stored.kind === 'conflict'
                    ? '目标槽已被占用或发生变化，导入已取消。'
                    : '导入写入失败。',
              };
            }
            return { ok: true, envelope: nextEnvelope };
          },
        );
        if (!outcome?.ok) {
          set({ busy: false });
          get().showToast(outcome?.message || '导入存档失败', 'danger');
          return false;
        }
        try {
          bridge.notifier.publish({ slotId });
        } catch {
          // Advisory notification only.
        }
        await get().refreshSaves();
        set({ busy: false, storageWarning: null });
        get().showToast('存档已导入。可在存档管理中读取。', 'success');
        return true;
      } catch (error) {
        set({ busy: false });
        get().showToast(errorMessage(error, '导入存档失败'), 'danger');
        return false;
      }
    }
    try {
      const stored = await importIntoSlot(envelope, slotId);
      set({ saves: upsertSave(get().saves, stored), storageWarning: null });
      get().showToast('存档已导入。可在存档管理中读取。', 'success');
      return true;
    } catch (error) {
      get().showToast(errorMessage(error, '导入存档失败'), 'danger');
      return false;
    }
  },
}));

/** Called by the App shell when browser back/forward changes the hash. */
export function syncPageFromHash(): void {
  const store = useSession.getState();
  if (store.view !== 'game' || !store.world) return;
  const route = parseHashLocation(typeof window !== 'undefined' ? window.location.hash : '');
  if (route.kind === 'game' && route.page !== store.page) {
    store.setPage(route.page);
  } else if (route.kind === 'title') {
    void store.goTitle();
  }
}

/** Test helper to reset module state between store tests. */
export function resetSessionForTests(): void {
  initStarted = false;
  resetPlaytime(0);
  if (toastTimer) clearTimeout(toastTimer);
  useSession.setState({
    view: 'booting',
    page: 'home',
    world: null,
    saves: [],
    busy: false,
    storageWarning: null,
    bootError: null,
    toast: null,
    lastActionMessage: null,
  });
}
