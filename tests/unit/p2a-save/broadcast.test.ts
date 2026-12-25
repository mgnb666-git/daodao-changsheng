import * as fs from 'node:fs';
import * as path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  SAVE_BROADCAST_CHANNEL,
  createBroadcastSaveNotifier,
  type SaveBroadcastEvent,
} from '../../../src/app/save/broadcast';
import {
  createSaveCoordinator,
  type CommandDriver,
} from '../../../src/app/save/saveCoordinator';
import { EXP_DB_VERSION, EXP_SAVE_STORE } from '../../../src/app/save/experiment/expStorage';
import { EXP_DB_NAME } from '../../../src/app/save/experiment/config';
import { sealEnvelope, type SaveEnvelope } from '../../../src/app/save/format';
import type { LockProvider, LockRequestOptions } from '../../../src/app/save/slotLocks';
import type { Command } from '../../../src/engine';
import { withTestExperimentStorage } from '../../helpers/p2aSaveHarness';

const FIXTURE_PATH = path.resolve(process.cwd(), 'tests/fixtures/ending-v1.json');

class FakeBroadcastChannel {
  static groups = new Map<string, Set<FakeBroadcastChannel>>();
  readonly name: string;
  private listeners = new Set<(event: { data: unknown }) => void>();
  closed = false;

  constructor(name: string) {
    this.name = name;
    const group = FakeBroadcastChannel.groups.get(name) ?? new Set();
    group.add(this);
    FakeBroadcastChannel.groups.set(name, group);
  }

  addEventListener(type: string, listener: (event: { data: unknown }) => void): void {
    if (type === 'message') this.listeners.add(listener);
  }

  removeEventListener(type: string, listener: (event: { data: unknown }) => void): void {
    if (type === 'message') this.listeners.delete(listener);
  }

  postMessage(data: unknown): void {
    const group = FakeBroadcastChannel.groups.get(this.name);
    if (!group) return;
    for (const target of [...group]) {
      if (target === this || target.closed) continue;
      const cloned = structuredClone(data);
      for (const listener of [...target.listeners]) listener({ data: cloned });
    }
  }

  close(): void {
    this.closed = true;
    this.listeners.clear();
    FakeBroadcastChannel.groups.get(this.name)?.delete(this);
  }

  static reset(): void {
    for (const group of FakeBroadcastChannel.groups.values()) {
      for (const channel of group) channel.closed = true;
    }
    FakeBroadcastChannel.groups.clear();
  }
}

function installFakeBroadcastChannel(): void {
  vi.stubGlobal('BroadcastChannel', FakeBroadcastChannel as unknown as typeof BroadcastChannel);
}

afterEach(() => {
  FakeBroadcastChannel.reset();
  vi.unstubAllGlobals();
});

function readFixture(): SaveEnvelope {
  return JSON.parse(fs.readFileSync(FIXTURE_PATH, 'utf8')) as SaveEnvelope;
}

async function makeEnvelope(slotId: string, slotKind: 'auto' | 'manual'): Promise<SaveEnvelope> {
  const fixture = readFixture();
  const { checksum: ignored, ...rest } = fixture;
  void ignored;
  return sealEnvelope({
    ...rest,
    slotId,
    slotKind,
    saveId: `sv_s6_${slotId}`,
  });
}

async function putRaw(factory: IDBFactory, raw: unknown): Promise<void> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = factory.open(EXP_DB_NAME, EXP_DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(EXP_SAVE_STORE)) {
        db.createObjectStore(EXP_SAVE_STORE, { keyPath: 'slotId' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('open failed'));
  });
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(EXP_SAVE_STORE, 'readwrite');
      tx.objectStore(EXP_SAVE_STORE).put(raw);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('put failed'));
      tx.onabort = () => reject(tx.error ?? new Error('put aborted'));
    });
  } finally {
    db.close();
  }
}

class NoopLocks implements LockProvider {
  available = true;
  async request<T>(
    _key: string,
    _options: LockRequestOptions,
    fn: (lock: unknown) => Promise<T>,
  ): Promise<T> {
    return await fn({});
  }
}

const dummyCommand = { type: 's6-broadcast-noop' } as unknown as Command;
const tickDriver: CommandDriver = {
  async run({ initialDraft, checkpoint }) {
    initialDraft.clock.absoluteDay += 1;
    await checkpoint(initialDraft, 0);
    return { ok: true };
  },
};

describe('S6 BroadcastChannel notifier', () => {
  it('delivers advisory events only to other subscribers, ignores malformed events, and unsubscribes/closes', () => {
    installFakeBroadcastChannel();
    const sender = createBroadcastSaveNotifier();
    const receiver = createBroadcastSaveNotifier();
    const third = createBroadcastSaveNotifier();
    expect(sender.available).toBe(true);
    expect(sender.channelName).toBe(SAVE_BROADCAST_CHANNEL);
    const received: SaveBroadcastEvent[] = [];
    const receivedThird: SaveBroadcastEvent[] = [];
    const unsubscribe = receiver.subscribe((event) => received.push(event));
    third.subscribe((event) => receivedThird.push(event));

    sender.publish({ slotId: 'auto_1', revision: { state: 'valid', digest: 'abc' } });
    expect(received).toEqual([
      { slotId: 'auto_1', revision: { state: 'valid', digest: 'abc' } },
    ]);
    expect(receivedThird).toHaveLength(1);

    // A raw channel can send malformed messages; subscribers ignore them.
    const raw = new FakeBroadcastChannel(SAVE_BROADCAST_CHANNEL);
    raw.postMessage({ slotId: 123 });
    raw.postMessage(null);
    raw.postMessage({ slotId: 'manual_2' });
    expect(received).toHaveLength(2);
    expect(received[1]).toEqual({ slotId: 'manual_2' });

    unsubscribe();
    sender.publish({ slotId: 'auto_2' });
    expect(received).toHaveLength(2);
    expect(receivedThird).toHaveLength(3);

    receiver.close();
    sender.publish({ slotId: 'auto_3' });
    expect(received).toHaveLength(2);
    expect(receivedThird).toHaveLength(4);
    sender.close();
    third.close();
    raw.close();
  });

  it('isolates channel names and never lets a throwing listener break other listeners', () => {
    installFakeBroadcastChannel();
    const sender = createBroadcastSaveNotifier({ channelName: 'channel-a' });
    const receiver = createBroadcastSaveNotifier({ channelName: 'channel-a' });
    const otherChannel = createBroadcastSaveNotifier({ channelName: 'channel-b' });
    const events: string[] = [];
    receiver.subscribe(() => {
      throw new Error('bad listener');
    });
    receiver.subscribe((event) => events.push(event.slotId));
    otherChannel.subscribe((event) => events.push(`other:${event.slotId}`));
    sender.publish({ slotId: 'auto_1' });
    expect(events).toEqual(['auto_1']);
    sender.close();
    receiver.close();
    otherChannel.close();
  });

  it('is a no-op with BC disabled, unavailable, or constructor throwing', () => {
    const disabled = createBroadcastSaveNotifier({ enabled: false });
    expect(disabled.available).toBe(false);
    expect(() => disabled.publish({ slotId: 'auto_1' })).not.toThrow();
    const off = vi.fn();
    const unsubscribe = disabled.subscribe(off);
    expect(unsubscribe).toBeTypeOf('function');
    unsubscribe();
    disabled.close();

    vi.stubGlobal('BroadcastChannel', undefined);
    const unavailable = createBroadcastSaveNotifier();
    expect(unavailable.available).toBe(false);
    expect(() => unavailable.publish({ slotId: 'auto_1' })).not.toThrow();
    unavailable.close();

    class ThrowingChannel {
      constructor() {
        throw new Error('BC blocked');
      }
    }
    vi.stubGlobal('BroadcastChannel', ThrowingChannel as unknown as typeof BroadcastChannel);
    const blocked = createBroadcastSaveNotifier();
    expect(blocked.available).toBe(false);
    expect(() => blocked.publish({ slotId: 'auto_1' })).not.toThrow();
    blocked.close();
  });

  it('BC notification from a successful commit does not itself stale another coordinator; its next formal gate does', async () => {
    installFakeBroadcastChannel();
    await withTestExperimentStorage(async ({ storage, capturedIndexedDB }) => {
      await putRaw(capturedIndexedDB, await makeEnvelope('manual_1', 'manual'));
      const notifierA = createBroadcastSaveNotifier();
      const notifierB = createBroadcastSaveNotifier();
      const received: Array<{ slotId: string }> = [];
      notifierB.subscribe((event) => received.push(event));
      const coordinatorA = createSaveCoordinator({
        storage,
        locks: new NoopLocks(),
        notifier: notifierA,
      });
      const coordinatorB = createSaveCoordinator({
        storage,
        locks: new NoopLocks(),
        notifier: notifierB,
      });
      expect((await coordinatorA.loadSession('manual_1')).ok).toBe(true);
      expect((await coordinatorB.loadSession('manual_1')).ok).toBe(true);
      const bBefore = JSON.stringify(coordinatorB.getRuntime());

      const commit = await coordinatorA.runCommand(dummyCommand, tickDriver);
      expect(commit).toEqual({ ok: true, status: 'completed', checkpoints: 1 });
      // BC delivery is synchronous in this fake; the receiving coordinator is
      // still not stale and unchanged until its own formal gate.
      expect(received).toHaveLength(1);
      expect(received[0]?.slotId).toBe('auto_1');
      expect(coordinatorB.getRuntime()?.sessionStale).toBe(false);
      expect(JSON.stringify(coordinatorB.getRuntime())).toBe(bBefore);

      const stale = await coordinatorB.runCommand(dummyCommand, tickDriver);
      expect(stale).toEqual({
        ok: false,
        code: 'SESSION_STALE',
        reason: 'auto_mismatch',
        checkpoints: 0,
      });
      expect(coordinatorB.getRuntime()?.sessionStale).toBe(true);
      expect(JSON.stringify(coordinatorB.getRuntime())).not.toBe(bBefore);

      notifierA.close();
      notifierB.close();
    });
  });

  it('coordinator works without a notifier and with BC disabled', async () => {
    await withTestExperimentStorage(async ({ storage, capturedIndexedDB }) => {
      await putRaw(capturedIndexedDB, await makeEnvelope('manual_1', 'manual'));
      const disabledNotifier = createBroadcastSaveNotifier({ enabled: false });
      const coordinator = createSaveCoordinator({
        storage,
        locks: new NoopLocks(),
        notifier: disabledNotifier,
      });
      expect((await coordinator.loadSession('manual_1')).ok).toBe(true);
      expect(await coordinator.runCommand(dummyCommand, tickDriver)).toEqual({
        ok: true,
        status: 'completed',
        checkpoints: 1,
      });
      expect(await storage.readRaw('auto_1')).toBeDefined();
      disabledNotifier.close();

      const noNotifier = createSaveCoordinator({ storage, locks: new NoopLocks() });
      expect((await noNotifier.loadSession('manual_1')).ok).toBe(true);
      expect(await noNotifier.runCommand(dummyCommand, tickDriver)).toEqual({
        ok: true,
        status: 'completed',
        checkpoints: 1,
      });
    });
  });
});
