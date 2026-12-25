import { BIRTHPLACE_BY_ID, ORIGIN_BY_ID, REALM_BY_ID } from '../../content';
import {
  getAge,
  getRealmFor,
  getStageRequirement,
} from '../../engine';
import type { WorldState } from '../../engine/types';
import { formatWorldDate } from '../../engine/core/calendar';
import { fnv1a32 } from '../../engine/core/rng';
import { APP_VERSION, CONTENT_VERSION, FORMAT_VERSION, LEGACY_CONTENT_VERSIONS, SCHEMA_VERSION } from '../version';

export type SlotKind = 'auto' | 'manual' | 'quick';

export interface SaveMeta {
  characterName: string;
  originLabel: string;
  realmLabel: string;
  stageLabel: string;
  age: number;
  worldDateLabel: string;
  locationName: string;
  mode: 'normal';
  playtimeSeconds: number;
  turnCount: number;
  isAlive: boolean;
  endingLabel?: string;
  summary: string;
}

export interface ChecksumInfo {
  algorithm: 'SHA-256' | 'FNV-1a-32';
  digest: string;
}

export interface SaveEnvelope {
  formatVersion: number;
  schemaVersion: number;
  contentVersion: string;
  appVersion: string;
  saveId: string;
  slotId: string;
  slotKind: SlotKind;
  meta: SaveMeta;
  checksum: ChecksumInfo;
  createdAt: string;
  updatedAt: string;
  world: WorldState;
}

export const MAX_IMPORT_BYTES = 8 * 1024 * 1024;
export const MANUAL_SLOT_IDS = ['manual_1', 'manual_2', 'manual_3', 'manual_4', 'manual_5', 'manual_6'] as const;
export const AUTO_SLOT_IDS = ['auto_1', 'auto_2', 'auto_3'] as const;
export const QUICK_SLOT_ID = 'quick_1';

export function isSlotKind(value: string): value is SlotKind {
  return value === 'auto' || value === 'manual' || value === 'quick';
}

/** Stable JSON: object keys sorted, arrays ordered, undefined omitted. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    if (typeof value === 'number' && !Number.isFinite(value)) {
      throw new Error('无法序列化非有限数字');
    }
    if (typeof value === 'function' || typeof value === 'symbol' || typeof value === 'undefined') {
      return 'null';
    }
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item)).join(',')}]`;
  }
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record)
    .filter((key) => record[key] !== undefined)
    .sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`).join(',')}}`;
}

export async function sha256Hex(text: string): Promise<string | null> {
  try {
    const subtle = globalThis.crypto?.subtle;
    if (!subtle) return null;
    const bytes = new TextEncoder().encode(text);
    const digest = await subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest))
      .map((byte) => byte.toString(16).padStart(2, '0'))
      .join('');
  } catch {
    return null;
  }
}

export function checksumPayload(envelope: Omit<SaveEnvelope, 'checksum'> | SaveEnvelope): string {
  if ('checksum' in envelope) {
    const { checksum: _checksum, ...rest } = envelope;
    void _checksum;
    return canonicalJson(rest);
  }
  return canonicalJson(envelope);
}

export async function computeChecksum(envelope: Omit<SaveEnvelope, 'checksum'> | SaveEnvelope): Promise<ChecksumInfo> {
  const payload = checksumPayload(envelope);
  const sha = await sha256Hex(payload);
  if (sha) return { algorithm: 'SHA-256', digest: sha };
  return { algorithm: 'FNV-1a-32', digest: fnv1a32(payload) };
}

export async function sealEnvelope(
  input: Omit<SaveEnvelope, 'checksum'>,
): Promise<SaveEnvelope> {
  const checksum = await computeChecksum(input);
  return { ...input, checksum };
}

export async function verifyEnvelopeChecksum(envelope: SaveEnvelope): Promise<boolean> {
  if (!envelope.checksum || typeof envelope.checksum.digest !== 'string') return false;
  if (envelope.checksum.algorithm !== 'SHA-256' && envelope.checksum.algorithm !== 'FNV-1a-32') return false;
  if (envelope.checksum.algorithm === 'FNV-1a-32') {
    return fnv1a32(checksumPayload(envelope)) === envelope.checksum.digest;
  }
  const expected = await sha256Hex(checksumPayload(envelope));
  if (expected === null) {
    // Verification in an environment without WebCrypto cannot safely verify SHA-256; treat as failure.
    return false;
  }
  return expected === envelope.checksum.digest;
}

export function realmLabelFor(world: WorldState): { realmLabel: string; stageLabel: string } {
  const character = world.characters.find((c) => c.id === world.playerId) ?? world.characters[0];
  if (!character) return { realmLabel: '未知', stageLabel: '' };
  const realm = getRealmFor(character);
  return {
    realmLabel: realm.name,
    stageLabel: realm.stages[character.realm.stageIndex] ?? '',
  };
}

export function buildSaveMeta(world: WorldState, playtimeSeconds = 0): SaveMeta {
  const character = world.characters.find((c) => c.id === world.playerId) ?? world.characters[0];
  const realm = character ? REALM_BY_ID[character.realm.realmId] : null;
  const place = character ? BIRTHPLACE_BY_ID[character.birthPlaceId] : null;
  const origin = character ? ORIGIN_BY_ID[character.originId] : null;
  const age = character ? getAge(character, world.clock.absoluteDay) : 0;
  const ending = world.ending;
  const stageLabel = character && realm ? realm.stages[character.realm.stageIndex] ?? '' : '';
  const req = character ? getStageRequirement(character) : 0;
  const cultiv = character ? Math.round(character.realm.cultivation) : 0;
  return {
    characterName: character?.name ?? '无名',
    originLabel: character?.originLabel ?? origin?.name ?? '未知',
    realmLabel: realm?.name ?? '未知',
    stageLabel,
    age,
    worldDateLabel: formatWorldDate(world.clock.absoluteDay),
    locationName: place?.name ?? '未知之地',
    mode: 'normal',
    playtimeSeconds: Math.max(0, Math.round(playtimeSeconds)),
    turnCount: world.history.length,
    isAlive: !ending,
    endingLabel: ending?.title,
    summary: ending
      ? `${ending.title} · ${ending.age} 岁 · ${ending.realmLabel}·${ending.stageLabel}`
      : `${realm?.name ?? ''}·${stageLabel} · 修为 ${cultiv}/${req} · 第 ${world.clock.absoluteDay} 日`,
  };
}

export function newSaveId(): string {
  try {
    if (globalThis.crypto?.randomUUID) return `sv_${globalThis.crypto.randomUUID()}`;
  } catch {
    // fall through
  }
  return `sv_${Date.now().toString(36)}_${Math.floor(Math.random() * 1e9).toString(36)}`;
}

export async function buildEnvelope(
  world: WorldState,
  slotId: string,
  slotKind: SlotKind,
  existing?: SaveEnvelope | null,
  playtimeSeconds?: number,
): Promise<SaveEnvelope> {
  const now = new Date().toISOString();
  const base = {
    formatVersion: FORMAT_VERSION,
    schemaVersion: SCHEMA_VERSION,
    contentVersion: CONTENT_VERSION,
    appVersion: APP_VERSION,
    saveId: existing?.saveId ?? newSaveId(),
    slotId,
    slotKind,
    meta: buildSaveMeta(world, playtimeSeconds ?? existing?.meta.playtimeSeconds ?? 0),
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    world,
  };
  return sealEnvelope(base);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function findDangerousKey(value: unknown, path = '$'): string | null {
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      const bad = findDangerousKey(value[i], `${path}[${i}]`);
      if (bad) return bad;
    }
    return null;
  }
  if (!isRecord(value)) return null;
  for (const key of Object.keys(value)) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') return `${path}.${key}`;
    const bad = findDangerousKey(value[key], `${path}.${key}`);
    if (bad) return bad;
  }
  return null;
}

/** Structural validation for a loaded/imported world. It is intentionally strict about
 * required P1 fields, without running any code from the save. */
export function validateWorldState(world: unknown): { ok: true; world: WorldState } | { ok: false; error: string } {
  if (!isRecord(world)) return { ok: false, error: '存档缺少世界数据。' };
  if (world.schemaVersion !== SCHEMA_VERSION) return { ok: false, error: '世界数据结构版本不匹配。' };
  if (typeof world.seed !== 'string' || !world.seed) return { ok: false, error: '世界缺少种子。' };
  if (!Array.isArray(world.characters) || world.characters.length === 0) return { ok: false, error: '世界缺少角色。' };
  if (typeof world.playerId !== 'string') return { ok: false, error: '世界缺少玩家标识。' };
  const player = world.characters.find((c) => isRecord(c) && c.id === world.playerId);
  if (!isRecord(player)) return { ok: false, error: '世界缺少玩家角色。' };
  if (!isRecord(player.realm) || typeof player.realm.realmId !== 'string' || typeof player.realm.stageIndex !== 'number') {
    return { ok: false, error: '角色境界数据缺失。' };
  }
  if (!REALM_BY_ID[player.realm.realmId as keyof typeof REALM_BY_ID]) return { ok: false, error: '角色境界未知。' };
  if (!isRecord(player.primary) || typeof player.primary.tiPo !== 'number' || typeof player.primary.wuXing !== 'number') {
    return { ok: false, error: '角色属性数据缺失。' };
  }
  if (typeof player.hp !== 'number' || typeof player.qi !== 'number') return { ok: false, error: '角色生命/灵力缺失。' };
  if (!isRecord(world.clock) || typeof world.clock.absoluteDay !== 'number' || !Number.isFinite(world.clock.absoluteDay)) {
    return { ok: false, error: '世界时间数据缺失。' };
  }
  if (!Array.isArray(world.items) || !Array.isArray(world.accounts) || !Array.isArray(world.history)) {
    return { ok: false, error: '世界资产或历史数据缺失。' };
  }
  if (!isRecord(world.rngStreams)) return { ok: false, error: '随机数流数据缺失。' };
  for (const key of ['event', 'breakthrough', 'misc'] as const) {
    const stream = world.rngStreams[key];
    if (!Array.isArray(stream) || stream.length !== 4 || stream.some((n) => typeof n !== 'number' || !Number.isFinite(n))) {
      return { ok: false, error: '随机数流损坏。' };
    }
  }
  if (!('currentAction' in world) || !('pendingDecision' in world) || !('ending' in world)) {
    return { ok: false, error: '世界运行状态字段缺失。' };
  }
  if (world.pendingDecision !== null) {
    const pending = world.pendingDecision;
    if (!isRecord(pending) || typeof pending.kind !== 'string' || !Array.isArray(pending.options)) {
      return { ok: false, error: '待处理决策数据损坏。' };
    }
  }
  return { ok: true, world: world as unknown as WorldState };
}

export interface ImportResult {
  ok: boolean;
  error?: string;
  envelope?: SaveEnvelope;
  warnings?: string[];
}

function validateEnvelopeShape(value: unknown): { ok: true; envelope: SaveEnvelope } | { ok: false; error: string } {
  if (!isRecord(value)) return { ok: false, error: '文件内容不是有效的存档对象。' };
  const required = [
    'formatVersion',
    'schemaVersion',
    'contentVersion',
    'appVersion',
    'saveId',
    'slotId',
    'slotKind',
    'meta',
    'checksum',
    'createdAt',
    'updatedAt',
    'world',
  ];
  for (const key of required) {
    if (!(key in value)) return { ok: false, error: `存档缺少字段：${key}` };
  }
  if (value.formatVersion !== FORMAT_VERSION) {
    return { ok: false, error: `存档格式版本不受支持（${String(value.formatVersion)}）。` };
  }
  if (typeof value.schemaVersion !== 'number') return { ok: false, error: '存档结构版本无效。' };
  if (!isRecord(value.checksum) || typeof value.checksum.algorithm !== 'string' || typeof value.checksum.digest !== 'string') {
    return { ok: false, error: '存档校验和信息缺失。' };
  }
  if (!isRecord(value.meta)) return { ok: false, error: '存档摘要数据损坏。' };
  return { ok: true, envelope: value as unknown as SaveEnvelope };
}

/**
 * Parse, validate and verify an imported save payload.
 * P2A public playtest uses schema v1 + additive world.p2a; legacy P1 content
 * version `p1-1.0.0` is accepted read-only (session ensures P2A state; next
 * save writes CONTENT_VERSION). Future schemas/unknown content are rejected.
 */
export async function parseSaveText(text: string): Promise<ImportResult> {
  if (typeof text !== 'string' || !text.trim()) return { ok: false, error: '文件是空的。' };
  if (text.length > MAX_IMPORT_BYTES) return { ok: false, error: '存档文件超过 8MB 上限，已拒绝导入。' };
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, error: '文件不是有效的 JSON，无法读取。' };
  }
  const dangerous = findDangerousKey(parsed);
  if (dangerous) return { ok: false, error: '存档包含不安全的字段名，已拒绝导入。' };
  const shaped = validateEnvelopeShape(parsed);
  if (!shaped.ok) return shaped;
  const envelope = shaped.envelope;
  if (envelope.schemaVersion > SCHEMA_VERSION) {
    return { ok: false, error: `存档版本过新（schema v${envelope.schemaVersion}），请使用更新版本的游戏读取。` };
  }
  if (envelope.schemaVersion < SCHEMA_VERSION) {
    return { ok: false, error: '该存档来自旧版本，P1 尚未提供旧版迁移器。' };
  }
  const isLegacyP1Content = (LEGACY_CONTENT_VERSIONS as readonly string[]).includes(
    envelope.contentVersion,
  );
  if (envelope.contentVersion !== CONTENT_VERSION && !isLegacyP1Content) {
    return {
      ok: false,
      error: `存档内容版本（${envelope.contentVersion}）与当前版本（${CONTENT_VERSION}）不一致，暂不支持迁移。`,
    };
  }
  const verified = await verifyEnvelopeChecksum(envelope);
  if (!verified) return { ok: false, error: '校验和不匹配，存档可能已损坏或被修改，已拒绝导入。' };
  const world = validateWorldState(envelope.world);
  if (!world.ok) return { ok: false, error: world.error };
  envelope.world = world.world;
  return { ok: true, envelope };
}

/** Re-seal an imported envelope into a chosen local slot (manual/quick). */
export async function reassignEnvelope(
  envelope: SaveEnvelope,
  slotId: string,
  slotKind: SlotKind,
): Promise<SaveEnvelope> {
  const now = new Date().toISOString();
  const { checksum: _checksum, ...rest } = envelope;
  void _checksum;
  return sealEnvelope({
    ...rest,
    slotId,
    slotKind,
    saveId: newSaveId(),
    updatedAt: now,
    createdAt: now,
  });
}

export function summarizeEnvelope(envelope: SaveEnvelope): string {
  const m = envelope.meta;
  return `${m.characterName} · ${m.realmLabel}${m.stageLabel ? `·${m.stageLabel}` : ''} · ${m.age} 岁 · ${m.worldDateLabel}`;
}
