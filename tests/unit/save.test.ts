import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  AUTO_SLOTS,
  MANUAL_SLOTS,
  QUICK_SLOT,
  deleteSave,
  exportFileName,
  exportSaveText,
  importIntoSlot,
  importSaveText,
  latestSave,
  listSaves,
  loadLocalSave,
  saveAuto,
  saveManual,
  saveQuick,
  slotLabel,
  sortSaves,
} from '../../src/app/save/coordinator';
import { dbClearAllSaves } from '../../src/app/save/db';
import {
  canonicalJson,
  parseSaveText,
  sealEnvelope,
  verifyEnvelopeChecksum,
  buildSaveMeta,
  type SaveEnvelope,
} from '../../src/app/save/format';
import { baselineInput, cloneState, getPlayer, makeWorld } from './helpers';
import { runToStable } from '../../src/engine';

async function wait(ms = 6) {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

beforeEach(async () => {
  await dbClearAllSaves();
});

describe('save format and checksum', () => {
  it('canonicalJson sorts keys and is stable', () => {
    expect(canonicalJson({ b: 1, a: { z: 2, y: [3, { d: 4, c: 5 }] } })).toBe(
      '{"a":{"y":[3,{"c":5,"d":4}],"z":2},"b":1}',
    );
    expect(canonicalJson({ a: 1, b: undefined })).toBe(canonicalJson({ a: 1 }));
  });

  it('builds a sealed envelope that verifies, and detects tampering', async () => {
    const world = makeWorld(baselineInput(), 'format-seed');
    const env = await sealEnvelope({
      formatVersion: 1,
      schemaVersion: 1,
      contentVersion: 'p1-1.0.0',
      appVersion: '0.1.0',
      saveId: 'sv_test',
      slotId: 'manual_1',
      slotKind: 'manual',
      meta: buildSaveMeta(world),
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      world,
    });
    expect(env.checksum.algorithm).toBe('SHA-256');
    expect(await verifyEnvelopeChecksum(env)).toBe(true);
    const tampered = structuredClone(env);
    tampered.world.clock.absoluteDay = 99;
    expect(await verifyEnvelopeChecksum(tampered)).toBe(false);
  });

  it('parseSaveText rejects malformed, unsafe, over-versioned, tampered or mismatched saves', async () => {
    const world = makeWorld(baselineInput(), 'parse-seed');
    const env = await sealEnvelope({
      formatVersion: 1,
      schemaVersion: 1,
      contentVersion: 'p1-1.0.0',
      appVersion: '0.1.0',
      saveId: 'sv_test2',
      slotId: 'manual_1',
      slotKind: 'manual',
      meta: buildSaveMeta(world),
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      world,
    });
    const text = JSON.stringify(env);
    expect((await parseSaveText(text)).ok).toBe(true);
    expect((await parseSaveText('not json')).ok).toBe(false);
    expect((await parseSaveText('')).ok).toBe(false);
    expect((await parseSaveText('{"a": __proto__}')).ok).toBe(false);
    expect((await parseSaveText('{"__proto__":{"polluted":true}}')).ok).toBe(false);
    expect((await parseSaveText(JSON.stringify({ ...env, schemaVersion: 99 }))).error).toMatch(/过新|版本|字段/);
    expect((await parseSaveText(JSON.stringify({ ...env, contentVersion: 'future' }))).error).toMatch(/内容版本/);
    const bad = structuredClone(env);
    bad.world.clock.absoluteDay = 55;
    expect((await parseSaveText(JSON.stringify(bad))).error).toMatch(/校验和/);
    expect((await parseSaveText(JSON.stringify({ ...env, world: {} }))).ok).toBe(false);
    expect((await parseSaveText('x'.repeat(8 * 1024 * 1024 + 10))).ok).toBe(false);
  });

  it('builds readable meta and filenames', () => {
    const world = makeWorld(baselineInput(), 'meta-seed');
    const meta = buildSaveMeta(world);
    expect(meta.characterName).toBe('顾长生');
    expect(meta.realmLabel).toBe('凡人');
    expect(meta.stageLabel).toBe('凡胎');
    expect(meta.age).toBe(18);
    expect(meta.isAlive).toBe(true);
    expect(meta.worldDateLabel).toBe('太虚历 1024年 三月初一');
  });
});

describe('IndexedDB save manager', () => {
  it('rotates three auto saves and keeps newest last', async () => {
    const saves: SaveEnvelope[] = [];
    for (let i = 0; i < 4; i++) {
      const world = makeWorld(baselineInput(), `auto-${i}`);
      world.clock.absoluteDay = i * 7;
      await wait();
      saves.push(await saveAuto(world, i));
    }
    const all = await listSaves();
    const autos = all.filter((e) => e.slotKind === 'auto');
    expect(autos).toHaveLength(3);
    expect(new Set(autos.map((a) => a.slotId)).size).toBe(3);
    expect(autos.map((a) => a.world.clock.absoluteDay).sort((a, b) => a - b)).toEqual([7, 14, 21]);
    const latest = await latestSave();
    expect(latest?.world.clock.absoluteDay).toBe(21);
    expect(AUTO_SLOTS).toContain(latest?.slotId);
    expect(slotLabel('auto_2')).toBe('自动存档 2');
  });

  it('supports manual six slots and quick slot; overwrite preserves slot/createdAt, updates checksum', async () => {
    const w1 = makeWorld(baselineInput(), 'manual-1');
    const w2 = cloneState(w1);
    w2.clock.absoluteDay = 10;
    w2.characters[0].realm.cultivation = 50;
    const env1 = await saveManual(w1, 'manual_1');
    const env2 = await saveManual(w2, 'manual_1');
    expect(env2.slotId).toBe('manual_1');
    expect(env2.createdAt).toBe(env1.createdAt);
    expect(env2.saveId).toBe(env1.saveId);
    expect(env2.checksum.digest).not.toBe(env1.checksum.digest);
    expect(await verifyEnvelopeChecksum(env2)).toBe(true);
    const quick = await saveQuick(w2);
    expect(quick.slotId).toBe(QUICK_SLOT);
    expect(MANUAL_SLOTS).toHaveLength(6);
    const loaded = await loadLocalSave('manual_1');
    expect(loaded.ok).toBe(true);
    expect(loaded.envelope?.world.clock.absoluteDay).toBe(10);
    expect(loaded.envelope?.world.characters[0].realm.cultivation).toBe(50);
  });

  it('round-trips save -> export -> import -> load, and rejects bad target slots', async () => {
    const world = makeWorld(baselineInput(), 'export-seed');
    world.clock.absoluteDay = 12;
    const env = await saveManual(world, 'manual_2');
    const text = exportSaveText(env);
    expect(exportFileName(env)).toMatch(/^daodao-save-顾长生-\d{4}-\d{2}-\d{2}\.json$/);
    const parsed = await importSaveText(text);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok || !parsed.envelope) throw new Error('expected import');
    const stored = await importIntoSlot(parsed.envelope, 'manual_4');
    expect(stored.slotId).toBe('manual_4');
    expect(stored.slotKind).toBe('manual');
    expect(stored.saveId).not.toBe(parsed.envelope.saveId);
    expect(await verifyEnvelopeChecksum(stored)).toBe(true);
    const loaded = await loadLocalSave('manual_4');
    expect(loaded.ok).toBe(true);
    expect(loaded.envelope?.world.clock.absoluteDay).toBe(12);
    await expect(importIntoSlot(parsed.envelope, 'auto_1')).rejects.toThrow(/手动|快速/);
    await expect(saveManual(world, 'manual_99')).rejects.toThrow(/无效/);
  });

  it('delete removes only the requested slot; deleting a missing slot is harmless', async () => {
    const world = makeWorld(baselineInput(), 'del-seed');
    await saveManual(world, 'manual_1');
    await saveManual(world, 'manual_2');
    await deleteSave('manual_1');
    await deleteSave('manual_1');
    const saves = await listSaves();
    expect(saves.some((s) => s.slotId === 'manual_1')).toBe(false);
    expect(saves.some((s) => s.slotId === 'manual_2')).toBe(true);
  });

  it('tampering in IndexedDB is detected on load and does not silently load', async () => {
    const world = makeWorld(baselineInput(), 'tamper-seed');
    const env = await saveManual(world, 'manual_3');
    env.world.clock.absoluteDay = 777;
    // write raw tampered envelope directly through db API
    const db = await import('../../src/app/save/db');
    await db.dbPutSave(env);
    const loaded = await loadLocalSave('manual_3');
    expect(loaded.ok).toBe(false);
    expect(loaded.error).toMatch(/校验和/);
  });

  it('sortSaves orders by updatedAt descending; latest is deterministic', async () => {
    const w = makeWorld(baselineInput(), 'sort');
    await saveManual(w, 'manual_1');
    await wait();
    const w2 = cloneState(w);
    w2.clock.absoluteDay = 4;
    await saveManual(w2, 'manual_2');
    const sorted = sortSaves(await listSaves());
    expect(sorted[0].slotId).toBe('manual_2');
    expect((await latestSave())?.slotId).toBe('manual_2');
  });

  it('meta turnCount/history survive simulation actions', async () => {
    const w = makeWorld(baselineInput(), 'meta-sim');
    runToStable(w, { type: 'startAction', action: 'meditate', days: 7 });
    const env = await saveAuto(w);
    expect(env.meta.turnCount).toBeGreaterThanOrEqual(1);
    expect(env.meta.summary).toContain('凡人');
    expect(getPlayer(env.world).realm.cultivation).toBe(35);
  });
});
