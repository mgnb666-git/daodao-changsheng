import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  baselineEquals,
  captureAutoBaseline,
  compareAutoBaseline,
  createAutoBaseline,
  selectAutoTarget,
  type AutoBaseline,
} from '../../../src/app/save/autoBaseline';
import { sealEnvelope, type SaveEnvelope } from '../../../src/app/save/format';
import {
  createUnreadableRevision,
  type AutoRevisionToken,
  type AutoSlotId,
  type AutoSlotRevision,
} from '../../../src/app/save/revision';

const FIXTURE_PATH = path.resolve(process.cwd(), 'tests/fixtures/ending-v1.json');

function absent(): AutoSlotRevision {
  return { state: 'absent' };
}

function invalid(
  rawDigest = 'a'.repeat(64),
  reason: Extract<AutoSlotRevision, { state: 'invalid' }>['reason'] = 'bad_shape',
): AutoSlotRevision {
  return { state: 'invalid', rawDigest, reason };
}

function unreadable(
  reason: 'read_error' | 'fingerprint_error' = 'fingerprint_error',
): AutoSlotRevision {
  return createUnreadableRevision(reason);
}

function token(slotId: AutoSlotId, updatedAt: string): AutoRevisionToken {
  return {
    slotId,
    slotKind: 'auto',
    saveId: `sv_${slotId}`,
    formatVersion: 1,
    schemaVersion: 1,
    contentVersion: 'p1-1.0.0',
    appVersion: '0.1.0',
    updatedAt,
    checksumAlgorithm: 'SHA-256',
    checksumDigest: 'c'.repeat(64),
  };
}

function valid(
  slotId: AutoSlotId,
  updatedAt: string,
  revisionDigest = 'b'.repeat(64),
): AutoSlotRevision {
  return {
    state: 'valid',
    revisionDigest,
    token: token(slotId, updatedAt),
  };
}

function makeBaseline(
  auto1: AutoSlotRevision,
  auto2: AutoSlotRevision,
  auto3: AutoSlotRevision,
): AutoBaseline {
  return createAutoBaseline({ auto_1: auto1, auto_2: auto2, auto_3: auto3 });
}

function loadFixture(): SaveEnvelope {
  return JSON.parse(fs.readFileSync(FIXTURE_PATH, 'utf8')) as SaveEnvelope;
}

async function makeValidAutoEnvelope(slotId: AutoSlotId): Promise<SaveEnvelope> {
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

describe('S1 complete auto baseline', () => {
  it('captures all three slots from raw values (absent, invalid, valid) and never drops a key', async () => {
    const validAuto3 = await makeValidAutoEnvelope('auto_3');
    const baseline = await captureAutoBaseline({
      auto_1: undefined,
      auto_2: { bad: true },
      auto_3: validAuto3,
    });

    expect(Object.keys(baseline).sort()).toEqual(['auto_1', 'auto_2', 'auto_3']);
    expect(baseline.auto_1).toEqual({ state: 'absent' });
    expect(baseline.auto_2).toMatchObject({ state: 'invalid', reason: 'bad_shape' });
    expect(baseline.auto_3).toMatchObject({ state: 'valid' });
    expect(selectAutoTarget(baseline)).toEqual({ ok: true, autoTargetSlotId: 'auto_1' });
  });

  it('captures all-absent baseline and keeps all three keys', async () => {
    const baseline = await captureAutoBaseline({});
    expect(baseline).toEqual({
      auto_1: { state: 'absent' },
      auto_2: { state: 'absent' },
      auto_3: { state: 'absent' },
    });
    expect(selectAutoTarget(baseline)).toEqual({ ok: true, autoTargetSlotId: 'auto_1' });
  });

  it('createAutoBaseline requires every auto slot and returns a complete copy', () => {
    const baseline = makeBaseline(absent(), absent(), absent());
    expect(Object.keys(baseline).sort()).toEqual(['auto_1', 'auto_2', 'auto_3']);
    expect(() =>
      createAutoBaseline({ auto_1: absent(), auto_2: absent() } as unknown as Record<
        AutoSlotId,
        AutoSlotRevision
      >),
    ).toThrow(/auto_3/);
  });
});

describe('S1 baseline comparison', () => {
  it('passes only when all three current revisions equal the complete baseline', () => {
    const baseline = makeBaseline(
      valid('auto_1', '2026-01-01T00:00:00.000Z'),
      invalid(),
      unreadable(),
    );

    expect(compareAutoBaseline(baseline, baseline)).toEqual({
      equal: false,
      mismatchedSlotIds: ['auto_3'],
      unreadableSlotIds: ['auto_3'],
    });
    expect(baselineEquals(baseline, baseline)).toBe(false);

    const comparable = makeBaseline(
      valid('auto_1', '2026-01-01T00:00:00.000Z'),
      invalid(),
      absent(),
    );
    expect(compareAutoBaseline(comparable, comparable)).toEqual({
      equal: true,
      mismatchedSlotIds: [],
      unreadableSlotIds: [],
    });
    expect(baselineEquals(comparable, comparable)).toBe(true);

    const changed = makeBaseline(
      valid('auto_1', '2026-01-01T00:00:00.000Z'),
      absent(),
      absent(),
    );
    expect(compareAutoBaseline(changed, comparable)).toEqual({
      equal: false,
      mismatchedSlotIds: ['auto_2'],
      unreadableSlotIds: [],
    });
  });

  it('treats matching stable invalid as equal but changes to rawDigest or reason as stale', () => {
    const current = makeBaseline(absent(), invalid('d'.repeat(64), 'bad_checksum'), absent());
    const baseline = makeBaseline(absent(), invalid('d'.repeat(64), 'bad_checksum'), absent());
    expect(baselineEquals(current, baseline)).toBe(true);

    expect(
      baselineEquals(
        makeBaseline(absent(), invalid('e'.repeat(64), 'bad_checksum'), absent()),
        baseline,
      ),
    ).toBe(false);
    expect(
      baselineEquals(
        makeBaseline(absent(), invalid('d'.repeat(64), 'bad_world'), absent()),
        baseline,
      ),
    ).toBe(false);
  });

  it('never lets unreadable compare equal, even against an identical unreadable baseline', () => {
    const baseline = makeBaseline(absent(), absent(), unreadable('fingerprint_error'));
    const current = makeBaseline(absent(), absent(), unreadable('fingerprint_error'));
    const comparison = compareAutoBaseline(current, baseline);
    expect(comparison.equal).toBe(false);
    expect(comparison.mismatchedSlotIds).toEqual(['auto_3']);
    expect(comparison.unreadableSlotIds).toEqual(['auto_3']);
    expect(baselineEquals(current, baseline)).toBe(false);
  });

  it('detects per-slot changes for absent, valid and invalid states independently', () => {
    const baseline = makeBaseline(
      valid('auto_1', '2026-01-01T00:00:00.000Z', '1'.repeat(64)),
      valid('auto_2', '2026-01-02T00:00:00.000Z', '2'.repeat(64)),
      invalid('3'.repeat(64), 'bad_shape'),
    );

    const changedValidDigest = makeBaseline(
      valid('auto_1', '2026-01-01T00:00:00.000Z', '4'.repeat(64)),
      baseline.auto_2,
      baseline.auto_3,
    );
    expect(compareAutoBaseline(changedValidDigest, baseline).mismatchedSlotIds).toEqual(['auto_1']);

    const changedValidToken = makeBaseline(
      valid('auto_1', '2026-01-03T00:00:00.000Z', '1'.repeat(64)),
      baseline.auto_2,
      baseline.auto_3,
    );
    expect(compareAutoBaseline(changedValidToken, baseline).mismatchedSlotIds).toEqual(['auto_1']);

    const changedInvalidReason = makeBaseline(
      baseline.auto_1,
      baseline.auto_2,
      invalid('3'.repeat(64), 'bad_world'),
    );
    expect(compareAutoBaseline(changedInvalidReason, baseline).mismatchedSlotIds).toEqual(['auto_3']);
  });
});

describe('S1 auto target selection', () => {
  it('prioritizes absent slots by ascending slotId, even when valid slots exist', () => {
    const baseline = makeBaseline(
      valid('auto_1', '2026-01-01T00:00:00.000Z'),
      absent(),
      absent(),
    );
    expect(selectAutoTarget(baseline)).toEqual({ ok: true, autoTargetSlotId: 'auto_2' });

    const auto1Absent = makeBaseline(absent(), valid('auto_2', '2026-01-01T00:00:00.000Z'), valid('auto_3', '2026-01-01T00:00:00.000Z'));
    expect(selectAutoTarget(auto1Absent)).toEqual({ ok: true, autoTargetSlotId: 'auto_1' });
  });

  it('never chooses invalid or unreadable slots', () => {
    const baseline = makeBaseline(
      invalid(),
      unreadable(),
      valid('auto_3', '2026-01-01T00:00:00.000Z'),
    );
    expect(selectAutoTarget(baseline)).toEqual({ ok: true, autoTargetSlotId: 'auto_3' });
  });

  it('returns AUTO_TARGET_UNAVAILABLE when no absent or valid target exists', () => {
    expect(selectAutoTarget(makeBaseline(invalid(), invalid('b'.repeat(64), 'bad_checksum'), unreadable()))).toEqual({
      ok: false,
      code: 'AUTO_TARGET_UNAVAILABLE',
    });
    expect(selectAutoTarget(makeBaseline(unreadable('read_error'), unreadable(), invalid()))).toEqual({
      ok: false,
      code: 'AUTO_TARGET_UNAVAILABLE',
    });
  });

  it('chooses the oldest valid updatedAt, breaking ties by ascending slotId', () => {
    const baseline = makeBaseline(
      valid('auto_1', '2026-01-03T00:00:00.000Z'),
      valid('auto_2', '2026-01-01T00:00:00.000Z'),
      valid('auto_3', '2026-01-01T00:00:00.000Z'),
    );
    expect(selectAutoTarget(baseline)).toEqual({ ok: true, autoTargetSlotId: 'auto_2' });

    const olderAuto3 = makeBaseline(
      valid('auto_1', '2026-01-03T00:00:00.000Z'),
      valid('auto_2', '2026-01-01T00:00:00.000Z'),
      valid('auto_3', '2025-12-31T00:00:00.000Z'),
    );
    expect(selectAutoTarget(olderAuto3)).toEqual({ ok: true, autoTargetSlotId: 'auto_3' });
  });

  it('keeps stable invalid baseline gated while yielding AUTO_TARGET_UNAVAILABLE', () => {
    const baseline = makeBaseline(invalid(), invalid('b'.repeat(64), 'bad_checksum'), absent());
    const comparison = compareAutoBaseline(baseline, baseline);
    expect(comparison.equal).toBe(true);
    expect(selectAutoTarget(baseline)).toEqual({ ok: true, autoTargetSlotId: 'auto_3' });

    const allInvalid = makeBaseline(invalid(), invalid('b'.repeat(64), 'bad_world'), invalid('c'.repeat(64), 'bad_version'));
    expect(baselineEquals(allInvalid, allInvalid)).toBe(true);
    expect(selectAutoTarget(allInvalid)).toEqual({ ok: false, code: 'AUTO_TARGET_UNAVAILABLE' });
  });
});
