import * as fs from 'node:fs';
import * as path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildEnvelope,
  canonicalJson,
  checksumPayload,
  sealEnvelope,
  sha256Hex,
  verifyEnvelopeChecksum,
  type SaveEnvelope,
} from '../../../src/app/save/format';
import { fnv1a32 } from '../../../src/engine/core/rng';
import { baselineInput, makeWorld } from '../helpers';
import {
  createUnreadableRevision,
  deriveRevisionFromRaw,
  isSafeJsonLike,
  revisionEquals,
  type AutoRevisionToken,
  type AutoSlotRevision,
} from '../../../src/app/save/revision';

const FIXTURE_PATH = path.resolve(process.cwd(), 'tests/fixtures/ending-v1.json');

function loadFixture(): SaveEnvelope {
  return JSON.parse(fs.readFileSync(FIXTURE_PATH, 'utf8')) as SaveEnvelope;
}

async function makeValidAutoEnvelope(slotId: 'auto_1' | 'auto_2' | 'auto_3'): Promise<SaveEnvelope> {
  const fixture = loadFixture();
  const { checksum: ignored, ...rest } = fixture;
  void ignored;
  return sealEnvelope({
    ...rest,
    slotId,
    slotKind: 'auto',
    saveId: `${fixture.saveId}_${slotId}`,
  });
}

async function expectFingerprintError(raw: unknown): Promise<void> {
  expect(isSafeJsonLike(raw)).toBe(false);
  await expect(deriveRevisionFromRaw(raw, 'auto_1')).resolves.toEqual({
    state: 'unreadable',
    reason: 'fingerprint_error',
  });
}

async function shaFor(value: unknown): Promise<string> {
  const digest = await sha256Hex(canonicalJson(value));
  if (!digest) throw new Error('test environment lacks SHA-256');
  return digest;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('S1 D1 safe JSON-like domain', () => {
  it('accepts null, primitives, dense arrays and ordinary JSON objects recursively', () => {
    expect(isSafeJsonLike(null)).toBe(true);
    expect(isSafeJsonLike(true)).toBe(true);
    expect(isSafeJsonLike('text')).toBe(true);
    expect(isSafeJsonLike(0)).toBe(true);
    expect(isSafeJsonLike(Number.MAX_VALUE)).toBe(true);
    expect(isSafeJsonLike(Number.MIN_VALUE)).toBe(true);
    expect(isSafeJsonLike(Number.EPSILON)).toBe(true);
    expect(isSafeJsonLike(-1)).toBe(true);
    expect(isSafeJsonLike(1e21)).toBe(true);
    expect(isSafeJsonLike({ a: [1, 'x', null, true, 0], nested: { b: [] } })).toBe(true);
  });

  it('rejects -0 at root, direct property, nested property, array element and deep nesting', async () => {
    await expectFingerprintError(-0);
    await expectFingerprintError({ value: -0 });
    await expectFingerprintError({ nested: { value: -0 } });
    await expectFingerprintError([-0]);
    await expectFingerprintError({ deep: { list: [{ value: -0 }] } });
  });

  it('rejects undefined in properties and arrays, sparse arrays, and holes', async () => {
    await expectFingerprintError({ value: undefined });
    await expectFingerprintError([undefined]);
    const sparse: unknown[] = [];
    sparse[2] = 'tail';
    await expectFingerprintError(sparse);
    const hole = [1, , 3];
    await expectFingerprintError(hole);
  });

  it('rejects symbol keys, custom array properties and non-standard array descriptors', async () => {
    const symbolObject: Record<string | symbol, unknown> = { a: 1 };
    symbolObject[Symbol('s')] = 2;
    await expectFingerprintError(symbolObject);

    const extraProperty = [1] as unknown[] & { extra?: number };
    extraProperty.extra = 2;
    await expectFingerprintError(extraProperty);

    const nonEnumerableIndex = [1];
    Object.defineProperty(nonEnumerableIndex, '0', {
      value: 1,
      enumerable: false,
      writable: true,
      configurable: true,
    });
    await expectFingerprintError(nonEnumerableIndex);

    const nonStandardArray = [1];
    Object.defineProperty(nonStandardArray, '0', {
      value: 1,
      enumerable: true,
      writable: false,
      configurable: true,
    });
    await expectFingerprintError(nonStandardArray);
  });

  it('rejects getters/setters without invoking them, non-enumerable and non-standard object descriptors', async () => {
    let getterCalls = 0;
    const accessorObject = {};
    Object.defineProperty(accessorObject, 'value', {
      enumerable: true,
      configurable: true,
      get() {
        getterCalls += 1;
        return 1;
      },
    });
    await expectFingerprintError(accessorObject);
    expect(getterCalls).toBe(0);

    const nonEnumerable = { a: 1 };
    Object.defineProperty(nonEnumerable, 'a', {
      value: 1,
      enumerable: false,
      writable: true,
      configurable: true,
    });
    await expectFingerprintError(nonEnumerable);

    await expectFingerprintError(Object.freeze({ a: 1 }));

    const setterOnly = {};
    Object.defineProperty(setterOnly, 'value', {
      enumerable: true,
      configurable: true,
      set() {
        // setter must never be called
      },
    });
    await expectFingerprintError(setterOnly);
  });

  it('rejects non-ordinary prototypes and exotic built-ins', async () => {
    await expectFingerprintError(Object.create(null));
    class ExampleClass {
      value = 1;
    }
    await expectFingerprintError(new ExampleClass());
    await expectFingerprintError(new Date());
    await expectFingerprintError(new Map());
    await expectFingerprintError(new Set());
    await expectFingerprintError(/x/);
    await expectFingerprintError(new ArrayBuffer(4));
    await expectFingerprintError(new Uint8Array(2));
  });

  it('rejects cycles and shared references, including nested and array aliases', async () => {
    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;
    await expectFingerprintError(cyclic);

    const shared = { value: 1 };
    await expectFingerprintError({ left: shared, right: shared });
    await expectFingerprintError({ deep: [{ a: shared }, { b: shared }] });

    const sharedArray = [1];
    await expectFingerprintError([sharedArray, sharedArray]);
  });

  it('rejects non-finite numbers, BigInt, function and symbol values', async () => {
    await expectFingerprintError(NaN);
    await expectFingerprintError(Number.POSITIVE_INFINITY);
    await expectFingerprintError(Number.NEGATIVE_INFINITY);
    await expectFingerprintError(1n);
    await expectFingerprintError(() => 1);
    await expectFingerprintError(Symbol('value'));
    await expectFingerprintError({ nested: [NaN, Infinity, 1n, () => 1, Symbol('value')] });
  });

  it('treats object key insertion order as intentional canonical equivalence, but distinguishes values', async () => {
    const first = { b: 1, a: 2 };
    const second = { a: 2, b: 1 };
    expect(isSafeJsonLike(first)).toBe(true);
    expect(isSafeJsonLike(second)).toBe(true);
    expect(canonicalJson(first)).toBe(canonicalJson(second));

    const firstRevision = await deriveRevisionFromRaw(first, 'auto_1');
    const secondRevision = await deriveRevisionFromRaw(second, 'auto_1');
    expect(firstRevision.state).toBe('invalid');
    expect(secondRevision.state).toBe('invalid');
    if (firstRevision.state !== 'invalid' || secondRevision.state !== 'invalid') {
      throw new Error('expected invalid revisions');
    }
    expect(firstRevision.rawDigest).toBe(secondRevision.rawDigest);
    expect(firstRevision.reason).toBe('bad_shape');

    const different = await deriveRevisionFromRaw({ a: 2, b: 2 }, 'auto_1');
    expect(different.state).toBe('invalid');
    if (different.state === 'invalid') {
      expect(different.rawDigest).not.toBe(firstRevision.rawDigest);
    }
  });

  it('preserves string/Unicode differences without normalization and handles escapes', async () => {
    const composed = await deriveRevisionFromRaw({ text: 'é' }, 'auto_1');
    const decomposed = await deriveRevisionFromRaw({ text: 'e\u0301' }, 'auto_1');
    expect(composed.state).toBe('invalid');
    expect(decomposed.state).toBe('invalid');
    if (composed.state === 'invalid' && decomposed.state === 'invalid') {
      expect(composed.rawDigest).not.toBe(decomposed.rawDigest);
    }
    expect(isSafeJsonLike({ text: '\u0000\n"\\', nested: ['\u2028', '中文'] })).toBe(true);
  });

  it('accepts the real P1 v1 fixture as safe JSON-like data', () => {
    expect(isSafeJsonLike(loadFixture())).toBe(true);
  });

  it('accepts a freshly built normal P1 v1 auto envelope with optional undefined fields (Plan A)', async () => {
    const world = makeWorld(baselineInput(), 's1-normal-envelope');
    expect(world.ending).toBeNull();
    const envelope = await buildEnvelope(world, 'auto_1', 'auto', null, 0);

    expect(Object.prototype.hasOwnProperty.call(envelope.meta, 'endingLabel')).toBe(true);
    expect(envelope.meta.endingLabel).toBeUndefined();
    expect(Object.prototype.hasOwnProperty.call(envelope.world.characters[0]?.root, 'specialElement')).toBe(true);
    expect(envelope.world.characters[0]?.root.specialElement).toBeUndefined();

    const structured = structuredClone(envelope);
    expect(Object.prototype.hasOwnProperty.call(structured.meta, 'endingLabel')).toBe(true);
    expect(structured.meta.endingLabel).toBeUndefined();

    expect(isSafeJsonLike(envelope)).toBe(true);
    const revision = await deriveRevisionFromRaw(envelope, 'auto_1');
    expect(revision.state).toBe('valid');
    if (revision.state !== 'valid') throw new Error('expected normal P1 envelope valid');
    expect(revision.revisionDigest).toBe(await shaFor(envelope));

    // P1 optional undefined and absent are intentionally canonical-equivalent.
    const withoutEndingLabel = structuredClone(envelope);
    delete withoutEndingLabel.meta.endingLabel;
    expect(isSafeJsonLike(withoutEndingLabel)).toBe(true);
    const withoutRevision = await deriveRevisionFromRaw(withoutEndingLabel, 'auto_1');
    expect(withoutRevision.state).toBe('valid');
    if (withoutRevision.state === 'valid') {
      expect(withoutRevision.revisionDigest).toBe(revision.revisionDigest);
    }
  });

  it('allows only declared P1 optional undefined paths and still rejects every other undefined', async () => {
    const allowedP1OptionalPaths = {
      meta: { endingLabel: undefined },
      world: {
        characters: [{ root: { specialElement: undefined } }],
        items: [{ qualityId: undefined }],
        currentAction: {
          data: {
            pillDefId: undefined,
            minor: undefined,
            targetRealmId: undefined,
            targetStageIndex: undefined,
            useFoundationPill: undefined,
            force: undefined,
          },
        },
        pendingDecision: {
          subtitle: undefined,
          eventId: undefined,
          tone: undefined,
          options: [
            {
              description: undefined,
              disabledReason: undefined,
              chanceLabel: undefined,
              tone: undefined,
            },
          ],
        },
        pendingQueue: [
          {
            subtitle: undefined,
            eventId: undefined,
            tone: undefined,
            options: [
              {
                description: undefined,
                disabledReason: undefined,
                chanceLabel: undefined,
                tone: undefined,
              },
            ],
          },
        ],
      },
    };
    expect(isSafeJsonLike(allowedP1OptionalPaths)).toBe(true);

    const disallowedUndefinedPaths: unknown[] = [
      { meta: { endingLabel: undefined, newField: undefined } },
      { meta: { nested: { endingLabel: undefined } } },
      { endingLabel: undefined },
      { world: { characters: [{ root: { specialElement: undefined, extra: undefined } }] } },
      { world: { flags: { bad: undefined } } },
      { world: { pendingDecision: { options: [{ extra: undefined }] } } },
      { world: { pendingQueue: [{ extra: undefined }] } },
      { world: { items: [{ qualityId: undefined, extra: undefined }] } },
    ];
    for (const raw of disallowedUndefinedPaths) {
      expect(isSafeJsonLike(raw)).toBe(false);
      await expect(deriveRevisionFromRaw(raw, 'auto_1')).resolves.toEqual({
        state: 'unreadable',
        reason: 'fingerprint_error',
      });
    }

    let getterCalls = 0;
    const accessorMeta = {};
    Object.defineProperty(accessorMeta, 'endingLabel', {
      enumerable: true,
      configurable: true,
      get() {
        getterCalls += 1;
        return undefined;
      },
    });
    const accessorRaw = { meta: accessorMeta };
    expect(isSafeJsonLike(accessorRaw)).toBe(false);
    expect(getterCalls).toBe(0);
    await expect(deriveRevisionFromRaw(accessorRaw, 'auto_1')).resolves.toEqual({
      state: 'unreadable',
      reason: 'fingerprint_error',
    });
    expect(getterCalls).toBe(0);
  });
});

describe('S1 revision classification and comparison', () => {
  it('classifies undefined as absent, not unreadable or invalid', async () => {
    expect(isSafeJsonLike(undefined)).toBe(false);
    await expect(deriveRevisionFromRaw(undefined, 'auto_1')).resolves.toEqual({
      state: 'absent',
    });
  });

  it('classifies a real P1 v1 envelope relabeled as auto and recomputed with SHA-256 as valid', async () => {
    const envelope = await makeValidAutoEnvelope('auto_1');
    const revision = await deriveRevisionFromRaw(envelope, 'auto_1');
    expect(revision.state).toBe('valid');
    if (revision.state !== 'valid') throw new Error('expected valid revision');

    expect(revision.revisionDigest).toMatch(/^[0-9a-f]{64}$/);
    expect(revision.revisionDigest).toBe(await shaFor(envelope));
    expect(revision.token).toEqual({
      slotId: 'auto_1',
      slotKind: 'auto',
      saveId: envelope.saveId,
      formatVersion: envelope.formatVersion,
      schemaVersion: envelope.schemaVersion,
      contentVersion: envelope.contentVersion,
      appVersion: envelope.appVersion,
      updatedAt: envelope.updatedAt,
      checksumAlgorithm: envelope.checksum.algorithm,
      checksumDigest: envelope.checksum.digest,
    });
  });

  it('classifies real P1 v1 manual fixture against auto_1 as slot_mismatch invalid', async () => {
    const fixture = loadFixture();
    const revision = await deriveRevisionFromRaw(fixture, 'auto_1');
    expect(revision.state).toBe('invalid');
    if (revision.state === 'invalid') {
      expect(revision.reason).toBe('slot_mismatch');
      expect(revision.rawDigest).toBe(await shaFor(fixture));
    }
  });

  it('classifies stable invalid data and compares rawDigest/reason without treating it as absent', async () => {
    const valid = await makeValidAutoEnvelope('auto_1');
    const invalidRaw = {
      ...valid,
      checksum: { ...valid.checksum, digest: '0'.repeat(64) },
    };
    const revision = await deriveRevisionFromRaw(invalidRaw, 'auto_1');
    expect(revision.state).toBe('invalid');
    if (revision.state !== 'invalid') throw new Error('expected invalid revision');
    expect(revision.reason).toBe('bad_checksum');
    expect(revision.rawDigest).toBe(await shaFor(invalidRaw));
    expect(revisionEquals(revision, { ...revision })).toBe(true);
    expect(revisionEquals(revision, { ...revision, reason: 'other' })).toBe(false);
    expect(revisionEquals(revision, { ...revision, rawDigest: 'f'.repeat(64) })).toBe(false);
    expect(revisionEquals(revision, { state: 'absent' })).toBe(false);
  });

  it('classifies bad_shape, bad_version, bad_world and slot_mismatch deterministically', async () => {
    await expect(deriveRevisionFromRaw({ bad: true }, 'auto_1')).resolves.toMatchObject({
      state: 'invalid',
      reason: 'bad_shape',
    });

    const valid = await makeValidAutoEnvelope('auto_1');
    await expect(deriveRevisionFromRaw({ ...valid, schemaVersion: 2 }, 'auto_1')).resolves.toMatchObject({
      state: 'invalid',
      reason: 'bad_version',
    });
    await expect(deriveRevisionFromRaw(valid, 'auto_2')).resolves.toMatchObject({
      state: 'invalid',
      reason: 'slot_mismatch',
    });
    await expect(deriveRevisionFromRaw({ ...valid, slotKind: 'manual' }, 'auto_1')).resolves.toMatchObject({
      state: 'invalid',
      reason: 'slot_mismatch',
    });

    const invalidWorldClone = JSON.parse(JSON.stringify(valid)) as SaveEnvelope;
    invalidWorldClone.world = { ...invalidWorldClone.world, seed: '' };
    const { checksum: ignored, ...invalidWorldRest } = invalidWorldClone;
    void ignored;
    const badWorld = await sealEnvelope(invalidWorldRest);
    await expect(deriveRevisionFromRaw(badWorld, 'auto_1')).resolves.toMatchObject({
      state: 'invalid',
      reason: 'bad_world',
    });

    const dangerous = JSON.parse('{"__proto__":{"x":1}}') as unknown;
    expect(isSafeJsonLike(dangerous)).toBe(true);
    await expect(deriveRevisionFromRaw(dangerous, 'auto_1')).resolves.toMatchObject({
      state: 'invalid',
      reason: 'bad_shape',
    });
  });

  it('rejects -0 and unsafe raw as fingerprint_error rather than stable invalid', async () => {
    for (const raw of [
      -0,
      { value: -0 },
      { nested: { value: -0 } },
      [-0],
      { list: [{ value: -0 }] },
      { value: undefined },
      [undefined],
      NaN,
      Infinity,
    ]) {
      const unsafe = isSafeJsonLike(raw) === false;
      if (!unsafe) throw new Error('test input unexpectedly safe');
      await expect(deriveRevisionFromRaw(raw, 'auto_1')).resolves.toEqual({
        state: 'unreadable',
        reason: 'fingerprint_error',
      });
    }
  });

  it('fails closed when SHA-256 is unavailable or throws; never falls back to FNV', async () => {
    const envelope = await makeValidAutoEnvelope('auto_1');

    vi.stubGlobal('crypto', {});
    await expect(deriveRevisionFromRaw(envelope, 'auto_1')).resolves.toEqual({
      state: 'unreadable',
      reason: 'fingerprint_error',
    });

    vi.stubGlobal('crypto', {
      subtle: {
        digest: async () => {
          throw new Error('SHA-256 failure');
        },
      },
    });
    await expect(deriveRevisionFromRaw(envelope, 'auto_1')).resolves.toEqual({
      state: 'unreadable',
      reason: 'fingerprint_error',
    });
  });

  it('keeps token fields in valid equality and detects every token-field change', async () => {
    const envelope = await makeValidAutoEnvelope('auto_1');
    const revision = await deriveRevisionFromRaw(envelope, 'auto_1');
    expect(revision.state).toBe('valid');
    if (revision.state !== 'valid') throw new Error('expected valid revision');

    expect(revisionEquals(revision, { ...revision, token: { ...revision.token } })).toBe(true);
    expect(
      revisionEquals(revision, { ...revision, revisionDigest: 'f'.repeat(64) }),
    ).toBe(false);

    const tokenKeys: Array<keyof AutoRevisionToken> = [
      'slotId',
      'slotKind',
      'saveId',
      'formatVersion',
      'schemaVersion',
      'contentVersion',
      'appVersion',
      'updatedAt',
      'checksumAlgorithm',
      'checksumDigest',
    ];
    for (const key of tokenKeys) {
      const changed = {
        ...revision,
        token: {
          ...revision.token,
          [key]: key === 'formatVersion' || key === 'schemaVersion' ? 99 : 'changed',
        },
      } as AutoSlotRevision;
      expect(revisionEquals(revision, changed)).toBe(false);
    }
  });

  it('supports ABA current-state equality and rejects any different revision', async () => {
    const original = await makeValidAutoEnvelope('auto_1');
    const originalRevision = await deriveRevisionFromRaw(original, 'auto_1');
    const sameState = await deriveRevisionFromRaw(JSON.parse(JSON.stringify(original)), 'auto_1');
    expect(revisionEquals(originalRevision, sameState)).toBe(true);

    const changedEnvelope = { ...original, updatedAt: '2026-12-25T00:00:00.000Z' };
    const changedRevision = await deriveRevisionFromRaw(changedEnvelope, 'auto_1');
    expect(revisionEquals(originalRevision, changedRevision)).toBe(false);

    const restoredRevision = await deriveRevisionFromRaw(JSON.parse(JSON.stringify(original)), 'auto_1');
    expect(revisionEquals(originalRevision, restoredRevision)).toBe(true);
  });

  it('never treats unreadable as equal and exposes read_error reason', () => {
    const unreadable = createUnreadableRevision('fingerprint_error');
    expect(unreadable).toEqual({ state: 'unreadable', reason: 'fingerprint_error' });
    expect(revisionEquals(unreadable, { ...unreadable })).toBe(false);
    expect(revisionEquals(createUnreadableRevision('read_error'), { state: 'unreadable', reason: 'read_error' })).toBe(false);
  });

  it('accepts a valid P1 v1 FNV-checksum envelope while revisionDigest remains SHA-256', async () => {
    const original = await makeValidAutoEnvelope('auto_1');
    const { checksum: ignored, ...rest } = original;
    void ignored;
    const fnvEnvelope: SaveEnvelope = {
      ...rest,
      checksum: {
        algorithm: 'FNV-1a-32',
        digest: fnv1a32(checksumPayload(rest)),
      },
    };
    expect(await verifyEnvelopeChecksum(fnvEnvelope)).toBe(true);

    const revision = await deriveRevisionFromRaw(fnvEnvelope, 'auto_1');
    expect(revision.state).toBe('valid');
    if (revision.state !== 'valid') throw new Error('expected valid revision');
    expect(revision.token.checksumAlgorithm).toBe('FNV-1a-32');
    expect(revision.revisionDigest).toMatch(/^[0-9a-f]{64}$/);
    expect(revision.revisionDigest).toBe(await shaFor(fnvEnvelope));
  });

  it('bounded generated safe JSON domain: canonical key-order equivalence and distinct digests', async () => {
    let seed = 0x5eed1234;
    const nextRandom = (): number => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 0x1_0000_0000;
    };
    const randomString = (): string => {
      const samples = ['', 'alpha', '中文', 'é', 'e\u0301', '\u0000', 'line\nbreak', 'quote"\\'];
      return samples[Math.floor(nextRandom() * samples.length)] ?? 'fallback';
    };
    const randomNumber = (): number => {
      const samples = [
        0,
        1,
        -1,
        Number.MAX_VALUE,
        Number.MIN_VALUE,
        Number.EPSILON,
        1e21,
        -0.5,
        42.125,
      ];
      return samples[Math.floor(nextRandom() * samples.length)] ?? 0;
    };
    const generateSafe = (depth: number): unknown => {
      if (depth <= 0) {
        const kind = Math.floor(nextRandom() * 4);
        if (kind === 0) return null;
        if (kind === 1) return nextRandom() > 0.5;
        if (kind === 2) return randomString();
        return randomNumber();
      }
      const kind = Math.floor(nextRandom() * 4);
      if (kind === 0) return null;
      if (kind === 1) return randomString();
      if (kind === 2) return randomNumber();
      if (kind === 3) {
        const result: Record<string, unknown> = {};
        const keys = ['a', 'b', 'c', 'd'].slice(0, Math.floor(nextRandom() * 5));
        for (const key of keys) result[key] = generateSafe(depth - 1);
        return result;
      }
      const result: unknown[] = [];
      const count = Math.floor(nextRandom() * 4);
      for (let index = 0; index < count; index += 1) result.push(generateSafe(depth - 1));
      return result;
    };
    const reorderKeys = (value: unknown): unknown => {
      if (Array.isArray(value)) return value.map((item) => reorderKeys(item));
      if (value !== null && typeof value === 'object') {
        const reversed: Record<string, unknown> = {};
        const keys = Object.keys(value as Record<string, unknown>).reverse();
        for (const key of keys) {
          reversed[key] = reorderKeys((value as Record<string, unknown>)[key]);
        }
        return reversed;
      }
      return value;
    };

    for (let index = 0; index < 40; index += 1) {
      const probe = { probe: generateSafe(3) };
      expect(isSafeJsonLike(probe)).toBe(true);
      const canonical = canonicalJson(probe);
      const original = await deriveRevisionFromRaw(probe, 'auto_1');
      expect(original.state).toBe('invalid');
      if (original.state !== 'invalid') throw new Error('generated probe must be invalid');
      expect(original.rawDigest).toBe(await shaFor(probe));

      const reordered = { probe: reorderKeys(probe.probe) };
      expect(isSafeJsonLike(reordered)).toBe(true);
      expect(canonicalJson(reordered)).toBe(canonical);
      const reorderedRevision = await deriveRevisionFromRaw(reordered, 'auto_1');
      expect(reorderedRevision.state).toBe('invalid');
      if (reorderedRevision.state === 'invalid') {
        expect(reorderedRevision.rawDigest).toBe(original.rawDigest);
      }
    }
  });
});
