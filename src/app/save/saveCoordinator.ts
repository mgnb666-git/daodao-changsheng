import type { Command, WorldState } from '../../engine';
import {
  AUTO_SLOT_IDS,
  MANUAL_SLOT_IDS,
  QUICK_SLOT_ID,
  buildEnvelope,
  canonicalJson,
  parseSaveText,
  validateWorldState,
  type SaveEnvelope,
  type SlotKind,
} from './format';
import { assertExperimentStorage } from './experiment/expStorage';
import {
  captureAutoBaselineFromStorage,
  type ExperimentStorage,
} from './saveStorage';
import {
  buildWFor,
  withSlotWriteLocks,
  SlotLockError,
  type LockErrorCode,
  type LockProvider,
} from './slotLocks';
import {
  runSaveTx,
  type SaveTxHooks,
  type SaveTxResult,
} from './saveTx';
import {
  selectAutoTarget,
  type AutoBaseline,
} from './autoBaseline';
import {
  deriveRevisionFromRaw,
  isSafeJsonLike,
  revisionEquals,
  type AutoSlotId,
  type AutoSlotRevision,
} from './revision';

export interface LoadedRevision {
  canonicalEnvelope: string;
  saveId: string;
  schemaVersion: number;
  contentVersion: string;
  updatedAt: string;
  checksumDigest: string;
}

export interface SessionRuntime {
  activeSlotId: string;
  loadedRevision: LoadedRevision;
  autoBaseline: AutoBaseline;
  committedWorld: WorldState;
  sessionStale: boolean;
}

export type GateFailureReason =
  | 'active_mismatch'
  | 'active_invalid'
  | 'auto_mismatch'
  | 'auto_unreadable'
  | 'fingerprint_error';

export type GateResult =
  | { ok: true }
  | { ok: false; code: 'SESSION_STALE'; reason: GateFailureReason };

export interface CommandDriver {
  run(input: {
    command: Command;
    initialDraft: WorldState;
    checkpoint: (stepDraft: WorldState, checkpointIndex: number) => Promise<void>;
  }): Promise<{ ok: true } | { ok: false; message: string }>;
}

export interface SaveNotifier {
  publish(event: { slotId: string; revision?: unknown }): void;
  subscribe(listener: (event: { slotId: string }) => void): () => void;
}

export interface CoordinatorOperationOptions {
  deadlineMs?: number;
  signal?: AbortSignal;
  explicitTargets?: readonly string[];
}

export type CoordinatorFailure =
  | { ok: false; code: 'SESSION_STALE'; reason: GateFailureReason; checkpoints?: number }
  | { ok: false; code: 'AUTO_TARGET_UNAVAILABLE'; checkpoints?: number }
  | { ok: false; code: 'NO_SESSION' }
  | { ok: false; code: 'DRIVER_FAILED'; message: string; checkpoints?: number }
  | { ok: false; code: LockErrorCode; message?: string }
  | {
      ok: false;
      code: 'SAVE_FAILED';
      stage: 'T2' | 'T3' | 'T4';
      saveTx: Extract<SaveTxResult, { ok: false }>;
      checkpoints?: number;
    }
  | { ok: false; code: 'TARGET_INVALID'; message?: string }
  | { ok: false; code: 'INVALID_WORLD'; message?: string }
  | { ok: false; code: 'SOURCE_UNAVAILABLE'; message?: string }
  | { ok: false; code: 'SOURCE_INVALID'; message?: string }
  | { ok: false; code: 'BASELINE_UNREADABLE'; autoBaseline: AutoBaseline };

export type CommandRunResult =
  | { ok: true; status: 'completed'; checkpoints: number }
  | CoordinatorFailure;

export type ExplicitSaveResult =
  | { ok: true; status: 'committed'; targetSlotId: string }
  | CoordinatorFailure;

export type LoadSessionResult =
  | { ok: true; status: 'loaded'; stale: boolean; autoBaseline: AutoBaseline }
  | CoordinatorFailure;

export type StartNewGameResult =
  | { ok: true; status: 'started'; activeSlotId: AutoSlotId }
  | CoordinatorFailure;

export interface SaveCoordinator {
  getRuntime(): Readonly<SessionRuntime> | null;
  runCommand(
    command: Command,
    driver: CommandDriver,
    options?: CoordinatorOperationOptions,
  ): Promise<CommandRunResult>;
  saveManual(
    targetSlotId: string,
    options?: CoordinatorOperationOptions,
  ): Promise<ExplicitSaveResult>;
  saveQuick(options?: CoordinatorOperationOptions): Promise<ExplicitSaveResult>;
  loadSession(
    sourceSlotId: string,
    options?: CoordinatorOperationOptions,
  ): Promise<LoadSessionResult>;
  startNewGame(
    world: WorldState,
    options?: CoordinatorOperationOptions,
  ): Promise<StartNewGameResult>;
}

export interface CreateSaveCoordinatorInput {
  storage: ExperimentStorage;
  locks: LockProvider;
  hooks?: SaveTxHooks;
  notifier?: SaveNotifier;
}

type StoredValidation =
  | { ok: true; raw: SaveEnvelope; canonical: string; envelope: SaveEnvelope }
  | { ok: false; reason: 'unreadable' | 'invalid' };

async function validateStoredEnvelope(raw: unknown): Promise<StoredValidation> {
  if (!isSafeJsonLike(raw)) return { ok: false, reason: 'unreadable' };
  let canonical: string;
  try {
    canonical = canonicalJson(raw);
  } catch {
    return { ok: false, reason: 'unreadable' };
  }
  let parsed: Awaited<ReturnType<typeof parseSaveText>>;
  try {
    parsed = await parseSaveText(canonical);
  } catch {
    return { ok: false, reason: 'invalid' };
  }
  if (!parsed.ok || !parsed.envelope) return { ok: false, reason: 'invalid' };
  return {
    ok: true,
    raw: raw as SaveEnvelope,
    canonical,
    envelope: parsed.envelope,
  };
}

function loadedRevisionFromEnvelope(
  envelope: SaveEnvelope,
  canonicalEnvelope: string,
): LoadedRevision {
  return {
    canonicalEnvelope,
    saveId: envelope.saveId,
    schemaVersion: envelope.schemaVersion,
    contentVersion: envelope.contentVersion,
    updatedAt: envelope.updatedAt,
    checksumDigest: envelope.checksum.digest,
  };
}

function cloneWorld(world: WorldState): WorldState {
  return structuredClone(world);
}

class CoordinatorAbortSignal extends Error {
  readonly failure: CoordinatorFailure;

  constructor(failure: CoordinatorFailure) {
    super('P2A coordinator operation aborted');
    this.name = 'CoordinatorAbortSignal';
    this.failure = failure;
  }
}

function lockErrorFailure(error: unknown): CoordinatorFailure | null {
  if (error instanceof SlotLockError) {
    return { ok: false, code: error.code, message: error.message };
  }
  return null;
}

function isManualSlot(slotId: string): boolean {
  return (MANUAL_SLOT_IDS as readonly string[]).includes(slotId);
}

function isExplicitSlot(slotId: string): boolean {
  return isManualSlot(slotId) || slotId === QUICK_SLOT_ID;
}

function slotKindForExplicit(slotId: string): SlotKind {
  return slotId === QUICK_SLOT_ID ? 'quick' : 'manual';
}

type TargetSnapshotPreparation =
  | {
      ok: true;
      expectation:
        | { mode: 'expectedAbsent' }
        | {
            mode: 'expectedExisting';
            snapshotCanonical: string;
            snapshotRawEnvelope: SaveEnvelope;
          };
      originalEnvelope: SaveEnvelope | null;
    }
  | { ok: false; reason: 'auto_mismatch' | 'auto_unreadable' };

class SaveCoordinatorImpl implements SaveCoordinator {
  private readonly storage: ExperimentStorage;
  private readonly locks: LockProvider;
  private readonly hooks?: SaveTxHooks;
  private readonly notifier?: SaveNotifier;
  private runtime: SessionRuntime | null = null;
  private staleReason: GateFailureReason | null = null;

  constructor(input: CreateSaveCoordinatorInput) {
    assertExperimentStorage(input.storage);
    this.storage = input.storage;
    this.locks = input.locks;
    this.hooks = input.hooks;
    this.notifier = input.notifier;
  }

  getRuntime(): Readonly<SessionRuntime> | null {
    if (!this.runtime) return null;
    return {
      activeSlotId: this.runtime.activeSlotId,
      loadedRevision: { ...this.runtime.loadedRevision },
      autoBaseline: { ...this.runtime.autoBaseline },
      committedWorld: this.runtime.committedWorld,
      sessionStale: this.runtime.sessionStale,
    };
  }

  private markStale(reason: GateFailureReason): void {
    if (this.runtime) this.runtime.sessionStale = true;
    this.staleReason = reason;
  }

  private publish(slotId: string, revision: unknown): void {
    if (!this.notifier) return;
    try {
      this.notifier.publish({ slotId, revision });
    } catch {
      // Notification is advisory; a publish failure must never roll back a commit.
    }
  }

  private async evaluateGate(current: SessionRuntime): Promise<GateResult> {
    let activeRaw: unknown | undefined;
    try {
      activeRaw = await this.storage.readRaw(current.activeSlotId);
    } catch {
      return { ok: false, code: 'SESSION_STALE', reason: 'fingerprint_error' };
    }
    if (activeRaw === undefined) {
      return { ok: false, code: 'SESSION_STALE', reason: 'active_mismatch' };
    }
    const active = await validateStoredEnvelope(activeRaw);
    if (!active.ok) {
      return {
        ok: false,
        code: 'SESSION_STALE',
        reason: active.reason === 'unreadable' ? 'fingerprint_error' : 'active_invalid',
      };
    }
    if (active.envelope.slotId !== current.activeSlotId) {
      return { ok: false, code: 'SESSION_STALE', reason: 'active_mismatch' };
    }
    if (active.canonical !== current.loadedRevision.canonicalEnvelope) {
      return { ok: false, code: 'SESSION_STALE', reason: 'active_mismatch' };
    }

    let currentAuto: AutoBaseline;
    try {
      currentAuto = await captureAutoBaselineFromStorage(this.storage);
    } catch {
      return { ok: false, code: 'SESSION_STALE', reason: 'auto_unreadable' };
    }
    if (AUTO_SLOT_IDS.some((slotId) => currentAuto[slotId].state === 'unreadable')) {
      return { ok: false, code: 'SESSION_STALE', reason: 'auto_unreadable' };
    }
    if (
      AUTO_SLOT_IDS.some(
        (slotId) => !revisionEquals(currentAuto[slotId], current.autoBaseline[slotId]),
      )
    ) {
      return { ok: false, code: 'SESSION_STALE', reason: 'auto_mismatch' };
    }
    return { ok: true };
  }

  private async prepareAutoTargetSnapshot(
    baseline: AutoBaseline,
    target: AutoSlotId,
  ): Promise<TargetSnapshotPreparation> {
    const baselineRevision = baseline[target];
    let raw: unknown | undefined;
    try {
      raw = await this.storage.readRaw(target);
    } catch {
      return { ok: false, reason: 'auto_unreadable' };
    }
    if (baselineRevision.state === 'absent') {
      if (raw !== undefined) return { ok: false, reason: 'auto_mismatch' };
      return {
        ok: true,
        expectation: { mode: 'expectedAbsent' },
        originalEnvelope: null,
      };
    }
    if (baselineRevision.state !== 'valid') {
      return { ok: false, reason: 'auto_mismatch' };
    }
    if (raw === undefined) return { ok: false, reason: 'auto_mismatch' };
    let currentRevision: AutoSlotRevision;
    try {
      currentRevision = await deriveRevisionFromRaw(raw, target);
    } catch {
      return { ok: false, reason: 'auto_unreadable' };
    }
    if (currentRevision.state === 'unreadable') {
      return { ok: false, reason: 'auto_unreadable' };
    }
    if (
      currentRevision.state !== 'valid' ||
      !revisionEquals(currentRevision, baselineRevision)
    ) {
      return { ok: false, reason: 'auto_mismatch' };
    }
    let canonical: string;
    try {
      canonical = canonicalJson(raw);
    } catch {
      return { ok: false, reason: 'auto_unreadable' };
    }
    const rawEnvelope = raw as SaveEnvelope;
    return {
      ok: true,
      expectation: {
        mode: 'expectedExisting',
        snapshotCanonical: canonical,
        snapshotRawEnvelope: rawEnvelope,
      },
      originalEnvelope: rawEnvelope,
    };
  }

  private async prepareExplicitTarget(
    targetSlotId: string,
  ): Promise<
    | Extract<TargetSnapshotPreparation, { ok: true }>
    | { ok: false; failure: CoordinatorFailure }
  > {
    let raw: unknown | undefined;
    try {
      raw = await this.storage.readRaw(targetSlotId);
    } catch {
      return {
        ok: false,
        failure: { ok: false, code: 'TARGET_INVALID', message: '目标槽读取失败。' },
      };
    }
    if (raw === undefined) {
      return {
        ok: true,
        expectation: { mode: 'expectedAbsent' },
        originalEnvelope: null,
      };
    }
    const validated = await validateStoredEnvelope(raw);
    if (!validated.ok || validated.envelope.slotId !== targetSlotId) {
      return {
        ok: false,
        failure: { ok: false, code: 'TARGET_INVALID', message: '目标槽存档无效或不可安全读取。' },
      };
    }
    return {
      ok: true,
      expectation: {
        mode: 'expectedExisting',
        snapshotCanonical: validated.canonical,
        snapshotRawEnvelope: validated.raw,
      },
      originalEnvelope: validated.raw,
    };
  }

  async runCommand(
    command: Command,
    driver: CommandDriver,
    options: CoordinatorOperationOptions = {},
  ): Promise<CommandRunResult> {
    const current = this.runtime;
    if (!current) return { ok: false, code: 'NO_SESSION' };
    if (current.sessionStale) {
      return {
        ok: false,
        code: 'SESSION_STALE',
        reason: this.staleReason ?? 'auto_mismatch',
        checkpoints: 0,
      };
    }

    const slotIds = buildWFor({
      mode: 'command',
      activeSlotId: current.activeSlotId,
      explicitTargets: options.explicitTargets,
    });

    try {
      return await withSlotWriteLocks(
        this.locks,
        slotIds,
        async (lease) => {
          const startGate = await this.evaluateGate(current);
          if (!startGate.ok) {
            this.markStale(startGate.reason);
            return {
              ok: false,
              code: 'SESSION_STALE',
              reason: startGate.reason,
              checkpoints: 0,
            };
          }

          let checkpoints = 0;
          let abortFailure: CoordinatorFailure | null = null;
          const abortWith = (failure: CoordinatorFailure): never => {
            abortFailure = failure;
            throw new CoordinatorAbortSignal(failure);
          };

          const checkpoint = async (
            stepDraft: WorldState,
            _checkpointIndex: number,
          ): Promise<void> => {
            if (abortFailure) throw new CoordinatorAbortSignal(abortFailure);
            const runtimeNow = this.runtime;
            if (!runtimeNow) {
              return abortWith({ ok: false, code: 'NO_SESSION' });
            }
            if (runtimeNow.sessionStale) {
              return abortWith({
                ok: false,
                code: 'SESSION_STALE',
                reason: this.staleReason ?? 'auto_mismatch',
                checkpoints,
              });
            }

            const gate = await this.evaluateGate(runtimeNow);
            if (!gate.ok) {
              this.markStale(gate.reason);
              return abortWith({
                ok: false,
                code: 'SESSION_STALE',
                reason: gate.reason,
                checkpoints,
              });
            }

            const targetResult = selectAutoTarget(runtimeNow.autoBaseline);
            if (!targetResult.ok) {
              return abortWith({
                ok: false,
                code: 'AUTO_TARGET_UNAVAILABLE',
                checkpoints,
              });
            }
            const target = targetResult.autoTargetSlotId;

            try {
              // The W set for a command always covers all auto slots; this is
              // a final lease boundary assertion before any DB write.
              if (!lease.has(target)) {
                throw new SlotLockError(
                  'TARGET_NOT_IN_LEASE',
                  `TARGET_NOT_IN_LEASE: ${target}`,
                  { slotId: target },
                );
              }
            } catch (error) {
              const lockFailure = lockErrorFailure(error);
              if (lockFailure) return abortWith(lockFailure);
              throw error;
            }

            const prep = await this.prepareAutoTargetSnapshot(
              runtimeNow.autoBaseline,
              target,
            );
            if (!prep.ok) {
              this.markStale(prep.reason);
              return abortWith({
                ok: false,
                code: 'SESSION_STALE',
                reason: prep.reason,
                checkpoints,
              });
            }

            let nextEnvelope: SaveEnvelope;
            try {
              nextEnvelope = await buildEnvelope(
                stepDraft,
                target,
                'auto',
                prep.originalEnvelope,
              );
            } catch (error) {
              return abortWith({
                ok: false,
                code: 'TARGET_INVALID',
                message: error instanceof Error ? error.message : String(error),
              });
            }

            const saveResult = await runSaveTx(
              this.storage,
              {
                slotId: target,
                expectation: prep.expectation,
                nextEnvelope,
                originalEnvelope: prep.originalEnvelope,
              },
              this.hooks,
            );
            if (!saveResult.ok) {
              return abortWith({
                ok: false,
                code: 'SAVE_FAILED',
                stage: saveResult.stage,
                saveTx: saveResult,
                checkpoints,
              });
            }

            const nextRevision = await deriveRevisionFromRaw(nextEnvelope, target);
            if (nextRevision.state !== 'valid') {
              // T4 was confirmed on a parseable sealed envelope; this is a
              // defensive internal invariant, never a normal path.
              throw new Error('P2A coordinator derived a non-valid auto revision after T4');
            }
            const nextCanonical = canonicalJson(nextEnvelope);

            runtimeNow.committedWorld = cloneWorld(stepDraft);
            runtimeNow.activeSlotId = target;
            runtimeNow.loadedRevision = loadedRevisionFromEnvelope(
              nextEnvelope,
              nextCanonical,
            );
            runtimeNow.autoBaseline = {
              ...runtimeNow.autoBaseline,
              [target]: nextRevision,
            };
            checkpoints += 1;
            this.publish(target, nextRevision);
          };

          let driverOutcome: { ok: true } | { ok: false; message: string };
          try {
            driverOutcome = await driver.run({
              command,
              initialDraft: cloneWorld(current.committedWorld),
              checkpoint,
            });
          } catch (error) {
            if (abortFailure) return abortFailure;
            return {
              ok: false,
              code: 'DRIVER_FAILED',
              message: error instanceof Error ? error.message : String(error),
              checkpoints,
            };
          }
          if (abortFailure) return abortFailure;
          if (!driverOutcome.ok) {
            return {
              ok: false,
              code: 'DRIVER_FAILED',
              message: driverOutcome.message,
              checkpoints,
            };
          }
          return { ok: true, status: 'completed', checkpoints };
        },
        { deadlineMs: options.deadlineMs, signal: options.signal },
      );
    } catch (error) {
      if (error instanceof CoordinatorAbortSignal) return error.failure;
      const lockFailure = lockErrorFailure(error);
      if (lockFailure) return lockFailure;
      throw error;
    }
  }

  async saveManual(
    targetSlotId: string,
    options: CoordinatorOperationOptions = {},
  ): Promise<ExplicitSaveResult> {
    if (!isManualSlot(targetSlotId)) {
      return { ok: false, code: 'TARGET_INVALID', message: '手动存档槽位无效。' };
    }
    return this.saveExplicit(targetSlotId, options);
  }

  async saveQuick(
    options: CoordinatorOperationOptions = {},
  ): Promise<ExplicitSaveResult> {
    return this.saveExplicit(QUICK_SLOT_ID, options);
  }

  private async saveExplicit(
    targetSlotId: string,
    options: CoordinatorOperationOptions = {},
  ): Promise<ExplicitSaveResult> {
    const current = this.runtime;
    if (!current) return { ok: false, code: 'NO_SESSION' };
    if (current.sessionStale) {
      return {
        ok: false,
        code: 'SESSION_STALE',
        reason: this.staleReason ?? 'auto_mismatch',
      };
    }
    if (!isExplicitSlot(targetSlotId)) {
      return { ok: false, code: 'TARGET_INVALID', message: '显式保存目标必须是 manual/quick 槽。' };
    }
    const slotKind = slotKindForExplicit(targetSlotId);
    const slotIds = buildWFor({
      mode: 'explicitSave',
      activeSlotId: current.activeSlotId,
      targetSlotId,
    });

    try {
      return await withSlotWriteLocks(
        this.locks,
        slotIds,
        async (lease) => {
          const runtimeNow = this.runtime;
          if (!runtimeNow) return { ok: false, code: 'NO_SESSION' };
          const gate = await this.evaluateGate(runtimeNow);
          if (!gate.ok) {
            this.markStale(gate.reason);
            return { ok: false, code: 'SESSION_STALE', reason: gate.reason };
          }
          if (!lease.has(targetSlotId)) {
            return {
              ok: false,
              code: 'TARGET_NOT_IN_LEASE',
              message: `TARGET_NOT_IN_LEASE: ${targetSlotId}`,
            };
          }
          const prep = await this.prepareExplicitTarget(targetSlotId);
          if (!prep.ok) return prep.failure;

          let nextEnvelope: SaveEnvelope;
          try {
            nextEnvelope = await buildEnvelope(
              runtimeNow.committedWorld,
              targetSlotId,
              slotKind,
              prep.originalEnvelope,
            );
          } catch (error) {
            return {
              ok: false,
              code: 'TARGET_INVALID',
              message: error instanceof Error ? error.message : String(error),
            };
          }

          const saveResult = await runSaveTx(
            this.storage,
            {
              slotId: targetSlotId,
              expectation: prep.expectation,
              nextEnvelope,
              originalEnvelope: prep.originalEnvelope,
            },
            this.hooks,
          );
          if (!saveResult.ok) {
            return {
              ok: false,
              code: 'SAVE_FAILED',
              stage: saveResult.stage,
              saveTx: saveResult,
            };
          }

          const canonical = canonicalJson(nextEnvelope);
          runtimeNow.activeSlotId = targetSlotId;
          runtimeNow.loadedRevision = loadedRevisionFromEnvelope(nextEnvelope, canonical);
          // Explicit save: committedWorld and all autoBaseline entries stay unchanged.
          this.publish(targetSlotId, runtimeNow.loadedRevision);
          return { ok: true, status: 'committed', targetSlotId };
        },
        { deadlineMs: options.deadlineMs, signal: options.signal },
      );
    } catch (error) {
      const lockFailure = lockErrorFailure(error);
      if (lockFailure) return lockFailure;
      throw error;
    }
  }

  async loadSession(
    sourceSlotId: string,
    options: CoordinatorOperationOptions = {},
  ): Promise<LoadSessionResult> {
    const slotIds = buildWFor({ mode: 'loadSession', sourceSlotId });
    try {
      return await withSlotWriteLocks(
        this.locks,
        slotIds,
        async () => {
          let raw: unknown | undefined;
          try {
            raw = await this.storage.readRaw(sourceSlotId);
          } catch {
            return { ok: false, code: 'SOURCE_INVALID', message: '读取来源槽失败。' };
          }
          if (raw === undefined) {
            return { ok: false, code: 'SOURCE_UNAVAILABLE', message: '来源槽不存在。' };
          }
          const validated = await validateStoredEnvelope(raw);
          if (!validated.ok || validated.envelope.slotId !== sourceSlotId) {
            return { ok: false, code: 'SOURCE_INVALID', message: '来源槽存档无效或不可安全读取。' };
          }

          const baseline = await captureAutoBaselineFromStorage(this.storage);
          const stale = AUTO_SLOT_IDS.some(
            (slotId) => baseline[slotId].state === 'unreadable',
          );
          const nextRuntime: SessionRuntime = {
            activeSlotId: sourceSlotId,
            loadedRevision: loadedRevisionFromEnvelope(
              validated.envelope,
              validated.canonical,
            ),
            autoBaseline: baseline,
            committedWorld: cloneWorld(validated.envelope.world),
            sessionStale: stale,
          };
          this.runtime = nextRuntime;
          this.staleReason = stale ? 'auto_unreadable' : null;
          return {
            ok: true,
            status: 'loaded',
            stale,
            autoBaseline: baseline,
          };
        },
        { deadlineMs: options.deadlineMs, signal: options.signal },
      );
    } catch (error) {
      const lockFailure = lockErrorFailure(error);
      if (lockFailure) return lockFailure;
      throw error;
    }
  }

  async startNewGame(
    world: WorldState,
    options: CoordinatorOperationOptions = {},
  ): Promise<StartNewGameResult> {
    // P1 optional undefined paths are defined relative to the envelope's
    // `world.*` prefix; wrapping once applies the same allowlist to a bare world.
    if (!isSafeJsonLike({ world })) {
      return { ok: false, code: 'INVALID_WORLD', message: '新世界不在安全 JSON-like 域。' };
    }
    const worldValidation = validateWorldState(world);
    if (!worldValidation.ok) {
      return { ok: false, code: 'INVALID_WORLD', message: worldValidation.error };
    }
    const newWorld = cloneWorld(worldValidation.world);
    const slotIds = buildWFor({ mode: 'newGame' });
    try {
      return await withSlotWriteLocks(
        this.locks,
        slotIds,
        async (lease) => {
          const baseline = await captureAutoBaselineFromStorage(this.storage);
          if (
            AUTO_SLOT_IDS.some((slotId) => baseline[slotId].state === 'unreadable')
          ) {
            return {
              ok: false,
              code: 'BASELINE_UNREADABLE',
              autoBaseline: baseline,
            };
          }
          const targetResult = selectAutoTarget(baseline);
          if (!targetResult.ok) {
            return { ok: false, code: 'AUTO_TARGET_UNAVAILABLE' };
          }
          const target = targetResult.autoTargetSlotId;
          if (!lease.has(target)) {
            return {
              ok: false,
              code: 'TARGET_NOT_IN_LEASE',
              message: `TARGET_NOT_IN_LEASE: ${target}`,
            };
          }
          const prep = await this.prepareAutoTargetSnapshot(baseline, target);
          if (!prep.ok) {
            if (prep.reason === 'auto_unreadable') {
              return { ok: false, code: 'BASELINE_UNREADABLE', autoBaseline: baseline };
            }
            return { ok: false, code: 'AUTO_TARGET_UNAVAILABLE' };
          }

          let nextEnvelope: SaveEnvelope;
          try {
            nextEnvelope = await buildEnvelope(
              newWorld,
              target,
              'auto',
              prep.originalEnvelope,
            );
          } catch (error) {
            return {
              ok: false,
              code: 'INVALID_WORLD',
              message: error instanceof Error ? error.message : String(error),
            };
          }
          const saveResult = await runSaveTx(
            this.storage,
            {
              slotId: target,
              expectation: prep.expectation,
              nextEnvelope,
              originalEnvelope: prep.originalEnvelope,
            },
            this.hooks,
          );
          if (!saveResult.ok) {
            return {
              ok: false,
              code: 'SAVE_FAILED',
              stage: saveResult.stage,
              saveTx: saveResult,
            };
          }

          const nextRevision = await deriveRevisionFromRaw(nextEnvelope, target);
          if (nextRevision.state !== 'valid') {
            throw new Error('P2A coordinator derived a non-valid auto revision after T4');
          }
          const nextCanonical = canonicalJson(nextEnvelope);
          const newBaseline: AutoBaseline = {
            ...baseline,
            [target]: nextRevision,
          };
          this.runtime = {
            activeSlotId: target,
            loadedRevision: loadedRevisionFromEnvelope(nextEnvelope, nextCanonical),
            autoBaseline: newBaseline,
            committedWorld: cloneWorld(newWorld),
            sessionStale: false,
          };
          this.staleReason = null;
          this.publish(target, nextRevision);
          return { ok: true, status: 'started', activeSlotId: target };
        },
        { deadlineMs: options.deadlineMs, signal: options.signal },
      );
    } catch (error) {
      const lockFailure = lockErrorFailure(error);
      if (lockFailure) return lockFailure;
      throw error;
    }
  }
}

export function createSaveCoordinator(
  input: CreateSaveCoordinatorInput,
): SaveCoordinator {
  return new SaveCoordinatorImpl(input);
}
