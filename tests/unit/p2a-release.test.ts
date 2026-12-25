import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { APP_VERSION, CONTENT_VERSION, SCHEMA_VERSION } from '../../src/app/version';
import {
  buildSaveMeta,
  parseSaveText,
  sealEnvelope,
  type SaveEnvelope,
} from '../../src/app/save/format';
import { ensureP2AState, peekAttitude } from '../../src/engine/p2a';
import { baselineInput, makeWorld } from './helpers';

const FIXTURE = path.resolve(process.cwd(), 'tests/fixtures/ending-v1.json');

describe('P2A public playtest release compatibility', () => {
  it('uses P2A release branding while keeping the transitional v1 envelope', () => {
    expect(APP_VERSION).toBe('0.2.0');
    expect(CONTENT_VERSION).toBe('p2a-1.0.0');
    expect(SCHEMA_VERSION).toBe(1);
  });

  it('accepts the legacy P1 content version read-only and rejects unknown content', async () => {
    const text = fs.readFileSync(FIXTURE, 'utf8');
    const parsed = await parseSaveText(text);
    expect(parsed.ok).toBe(true);
    expect(parsed.envelope?.contentVersion).toBe('p1-1.0.0');
    expect(parsed.envelope?.world.ending?.causeId).toBe('lifespan');

    const unknown = JSON.parse(text) as SaveEnvelope;
    unknown.contentVersion = 'p9-future';
    expect((await parseSaveText(JSON.stringify(unknown))).error).toMatch(/内容版本/);
  });

  it('round-trips a P2A world under the current p2a content version', async () => {
    const world = makeWorld(baselineInput(), 'p2a-release-save');
    ensureP2AState(world);
    const envelope = await sealEnvelope({
      formatVersion: 1,
      schemaVersion: SCHEMA_VERSION,
      contentVersion: CONTENT_VERSION,
      appVersion: APP_VERSION,
      saveId: 'sv_p2a_release',
      slotId: 'manual_1',
      slotKind: 'manual',
      meta: buildSaveMeta(world),
      createdAt: '2026-12-25T00:00:00.000Z',
      updatedAt: '2026-12-25T00:00:00.000Z',
      world,
    });
    const parsed = await parseSaveText(JSON.stringify(envelope));
    expect(parsed.ok).toBe(true);
    expect(parsed.envelope?.contentVersion).toBe('p2a-1.0.0');
    expect(parsed.envelope?.world.p2a?.location.sublocationId).toBe('xiaxia_qingshi');
    expect(peekAttitude(parsed.envelope!.world.p2a!, 'player', 'lin_wanhe').familiarity).toBe(18);
  });
});
