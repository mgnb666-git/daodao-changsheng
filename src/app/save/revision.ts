import { FORMAT_VERSION, SCHEMA_VERSION } from '../version';
import {
  AUTO_SLOT_IDS,
  canonicalJson,
  sha256Hex,
  validateWorldState,
  verifyEnvelopeChecksum,
  type SaveEnvelope,
} from './format';

export type AutoSlotId = (typeof AUTO_SLOT_IDS)[number];

export type AutoInvalidReason =
  | 'bad_shape'
  | 'bad_checksum'
  | 'bad_world'
  | 'bad_version'
  | 'slot_mismatch'
  | 'other';

export type AutoUnreadableReason = 'read_error' | 'fingerprint_error';

export type AutoChecksumAlgorithm = 'SHA-256' | 'FNV-1a-32';

export interface AutoRevisionToken {
  slotId: string;
  slotKind: 'auto';
  saveId: string;
  formatVersion: number;
  schemaVersion: number;
  contentVersion: string;
  appVersion: string;
  updatedAt: string;
  checksumAlgorithm: AutoChecksumAlgorithm;
  checksumDigest: string;
}

export type AutoSlotRevision =
  | { state: 'absent' }
  | { state: 'valid'; revisionDigest: string; token: AutoRevisionToken }
  | { state: 'invalid'; rawDigest: string; reason: AutoInvalidReason }
  | { state: 'unreadable'; reason: AutoUnreadableReason };

const REQUIRED_ENVELOPE_FIELDS = [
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
] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isChecksumAlgorithm(value: unknown): value is AutoChecksumAlgorithm {
  return value === 'SHA-256' || value === 'FNV-1a-32';
}

function isArrayIndexKey(key: string, length: number): boolean {
  if (!/^(0|[1-9]\d*)$/.test(key)) return false;
  const index = Number(key);
  return Number.isSafeInteger(index) && index >= 0 && index < length;
}

// Plan-A P1 compatibility exception (2026-12-25): only these known optional
// P1 fields may be absent or carry an own standard data value of undefined.
// Missing and undefined are intentionally canonical-equivalent for these paths;
// every other undefined value remains a fingerprint_error.
const P1_OPTIONAL_UNDEFINED_PATHS: readonly (readonly string[])[] = [
  ['meta', 'endingLabel'],
  ['world', 'characters', '*', 'root', 'specialElement'],
  ['world', 'items', '*', 'qualityId'],
  ['world', 'currentAction', 'data', 'pillDefId'],
  ['world', 'currentAction', 'data', 'minor'],
  ['world', 'currentAction', 'data', 'targetRealmId'],
  ['world', 'currentAction', 'data', 'targetStageIndex'],
  ['world', 'currentAction', 'data', 'useFoundationPill'],
  ['world', 'currentAction', 'data', 'force'],
  ['world', 'pendingDecision', 'subtitle'],
  ['world', 'pendingDecision', 'eventId'],
  ['world', 'pendingDecision', 'tone'],
  ['world', 'pendingDecision', 'options', '*', 'description'],
  ['world', 'pendingDecision', 'options', '*', 'disabledReason'],
  ['world', 'pendingDecision', 'options', '*', 'chanceLabel'],
  ['world', 'pendingDecision', 'options', '*', 'tone'],
  ['world', 'pendingQueue', '*', 'subtitle'],
  ['world', 'pendingQueue', '*', 'eventId'],
  ['world', 'pendingQueue', '*', 'tone'],
  ['world', 'pendingQueue', '*', 'options', '*', 'description'],
  ['world', 'pendingQueue', '*', 'options', '*', 'disabledReason'],
  ['world', 'pendingQueue', '*', 'options', '*', 'chanceLabel'],
  ['world', 'pendingQueue', '*', 'options', '*', 'tone'],
];

function isAllowedP1OptionalUndefined(path: readonly string[]): boolean {
  return P1_OPTIONAL_UNDEFINED_PATHS.some(
    (pattern) =>
      pattern.length === path.length &&
      pattern.every((segment, index) => {
        if (segment === '*') return /^\d+$/.test(path[index] ?? '');
        return segment === path[index];
      }),
  );
}

function isSafeArray(value: unknown[], seen: Set<object>, path: readonly string[]): boolean {
  if (Object.getPrototypeOf(value) !== Array.prototype) return false;
  const lengthDescriptor = Object.getOwnPropertyDescriptor(value, 'length');
  if (
    !lengthDescriptor ||
    !('value' in lengthDescriptor) ||
    typeof lengthDescriptor.value !== 'number' ||
    !Number.isSafeInteger(lengthDescriptor.value) ||
    lengthDescriptor.value < 0 ||
    lengthDescriptor.enumerable !== false ||
    lengthDescriptor.writable !== true ||
    lengthDescriptor.configurable !== false
  ) {
    return false;
  }
  const length = lengthDescriptor.value;
  const ownKeys = Reflect.ownKeys(value);
  if (ownKeys.length !== length + 1) return false;
  for (let index = 0; index < length; index += 1) {
    const descriptor = Object.getOwnPropertyDescriptor(value, String(index));
    if (
      !descriptor ||
      !('value' in descriptor) ||
      descriptor.enumerable !== true ||
      descriptor.writable !== true ||
      descriptor.configurable !== true
    ) {
      return false;
    }
    if (!isSafeValue(descriptor.value, seen, [...path, String(index)])) return false;
  }
  for (const key of ownKeys) {
    if (key === 'length') continue;
    if (typeof key !== 'string' || !isArrayIndexKey(key, length)) return false;
  }
  return true;
}

function isSafeObject(
  value: Record<string, unknown>,
  seen: Set<object>,
  path: readonly string[],
): boolean {
  if (Object.getPrototypeOf(value) !== Object.prototype) return false;
  for (const key of Reflect.ownKeys(value)) {
    if (typeof key !== 'string') return false;
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (
      !descriptor ||
      !('value' in descriptor) ||
      descriptor.enumerable !== true ||
      descriptor.writable !== true ||
      descriptor.configurable !== true
    ) {
      return false;
    }
    if (!isSafeValue(descriptor.value, seen, [...path, key])) return false;
  }
  return true;
}

function isSafeValue(value: unknown, seen: Set<object>, path: readonly string[]): boolean {
  if (value === null) return true;
  switch (typeof value) {
    case 'string':
    case 'boolean':
      return true;
    case 'number':
      return Number.isFinite(value) && !Object.is(value, -0);
    case 'undefined':
      return isAllowedP1OptionalUndefined(path);
    case 'bigint':
    case 'function':
    case 'symbol':
      return false;
    case 'object':
      break;
    default:
      return false;
  }

  if (seen.has(value)) return false;
  seen.add(value);
  try {
    if (Array.isArray(value)) return isSafeArray(value, seen, path);
    return isSafeObject(value as Record<string, unknown>, seen, path);
  } catch {
    return false;
  }
}

/**
 * D1 strict safe JSON-like predicate with the Plan-A P1 optional-field
 * undefined exception (only P1_OPTIONAL_UNDEFINED_PATHS). Rejects -0,
 * other undefined, exotic values, non-standard descriptors/prototypes,
 * cycles and shared object references. It never invokes getters.
 */
export function isSafeJsonLike(value: unknown): boolean {
  return isSafeValue(value, new Set<object>(), []);
}

export function createUnreadableRevision(
  reason: AutoUnreadableReason,
): Extract<AutoSlotRevision, { state: 'unreadable' }> {
  return { state: 'unreadable', reason };
}

function hasDangerousKey(value: unknown): boolean {
  if (Array.isArray(value)) {
    return value.some((item) => hasDangerousKey(item));
  }
  if (!isRecord(value)) return false;
  return Object.keys(value).some(
    (key) =>
      key === '__proto__' ||
      key === 'constructor' ||
      key === 'prototype' ||
      hasDangerousKey(value[key]),
  );
}

type EnvelopeValidation =
  | { ok: true; token: AutoRevisionToken }
  | { ok: false; reason: AutoInvalidReason };

async function validateRawEnvelope(
  raw: unknown,
  expectedSlotId: AutoSlotId,
): Promise<EnvelopeValidation> {
  if (!isRecord(raw)) return { ok: false, reason: 'bad_shape' };
  if (hasDangerousKey(raw)) return { ok: false, reason: 'bad_shape' };

  for (const key of REQUIRED_ENVELOPE_FIELDS) {
    if (!Object.prototype.hasOwnProperty.call(raw, key)) {
      return { ok: false, reason: 'bad_shape' };
    }
  }

  const {
    formatVersion,
    schemaVersion,
    contentVersion,
    appVersion,
    saveId,
    slotId,
    slotKind,
    meta,
    checksum,
    createdAt,
    updatedAt,
    world,
  } = raw;

  if (
    typeof formatVersion !== 'number' ||
    typeof schemaVersion !== 'number' ||
    !Number.isInteger(formatVersion) ||
    !Number.isInteger(schemaVersion) ||
    typeof contentVersion !== 'string' ||
    typeof appVersion !== 'string' ||
    typeof saveId !== 'string' ||
    typeof slotId !== 'string' ||
    typeof slotKind !== 'string' ||
    typeof createdAt !== 'string' ||
    typeof updatedAt !== 'string' ||
    !isRecord(meta)
  ) {
    return { ok: false, reason: 'bad_shape' };
  }

  if (slotId !== expectedSlotId || slotKind !== 'auto') {
    return { ok: false, reason: 'slot_mismatch' };
  }
  if (formatVersion !== FORMAT_VERSION || schemaVersion !== SCHEMA_VERSION) {
    return { ok: false, reason: 'bad_version' };
  }

  if (!isRecord(checksum)) return { ok: false, reason: 'bad_shape' };
  const { algorithm, digest } = checksum;
  if (typeof algorithm !== 'string' || typeof digest !== 'string') {
    return { ok: false, reason: 'bad_checksum' };
  }
  if (!isChecksumAlgorithm(algorithm) || digest.length === 0) {
    return { ok: false, reason: 'bad_checksum' };
  }

  const envelope = raw as unknown as SaveEnvelope;
  try {
    const checksumOk = await verifyEnvelopeChecksum(envelope);
    if (!checksumOk) return { ok: false, reason: 'bad_checksum' };
  } catch {
    // A SHA-256/canonicalization failure is fail-closed, not a stable invalid.
    throw new Error('fingerprint_error');
  }

  const worldResult = validateWorldState(world);
  if (!worldResult.ok) return { ok: false, reason: 'bad_world' };

  return {
    ok: true,
    token: {
      slotId,
      slotKind,
      saveId,
      formatVersion,
      schemaVersion,
      contentVersion,
      appVersion,
      updatedAt,
      checksumAlgorithm: algorithm,
      checksumDigest: digest,
    },
  };
}

/**
 * Derive an AutoSlotRevision from one raw auto-slot value.
 * `undefined` is the only absent value. Unsafe raw is fail-closed unreadable.
 * revisionDigest/rawDigest are SHA-256 only; SHA-256 unavailability is
 * fingerprint_error/unreadable, never FNV or stable invalid.
 */
export async function deriveRevisionFromRaw(
  raw: unknown,
  expectedSlotId: AutoSlotId,
): Promise<AutoSlotRevision> {
  if (raw === undefined) return { state: 'absent' };
  if (!isSafeJsonLike(raw)) return createUnreadableRevision('fingerprint_error');

  let canonical: string;
  try {
    canonical = canonicalJson(raw);
  } catch {
    return createUnreadableRevision('fingerprint_error');
  }

  let digest: string | null;
  try {
    digest = await sha256Hex(canonical);
  } catch {
    return createUnreadableRevision('fingerprint_error');
  }
  if (digest === null || !/^[0-9a-f]{64}$/.test(digest)) {
    return createUnreadableRevision('fingerprint_error');
  }

  try {
    const validation = await validateRawEnvelope(raw, expectedSlotId);
    if (validation.ok) {
      return {
        state: 'valid',
        revisionDigest: digest,
        token: validation.token,
      };
    }
    return {
      state: 'invalid',
      rawDigest: digest,
      reason: validation.reason,
    };
  } catch {
    return createUnreadableRevision('fingerprint_error');
  }
}

function tokensEqual(left: AutoRevisionToken, right: AutoRevisionToken): boolean {
  return (
    left.slotId === right.slotId &&
    left.slotKind === right.slotKind &&
    left.saveId === right.saveId &&
    left.formatVersion === right.formatVersion &&
    left.schemaVersion === right.schemaVersion &&
    left.contentVersion === right.contentVersion &&
    left.appVersion === right.appVersion &&
    left.updatedAt === right.updatedAt &&
    left.checksumAlgorithm === right.checksumAlgorithm &&
    left.checksumDigest === right.checksumDigest
  );
}

/**
 * Strict revision equality for complete auto baselines.
 * absent==absent; valid needs digest + full token; invalid needs rawDigest+reason;
 * unreadable never compares equal (fail-closed).
 */
export function revisionEquals(
  left: AutoSlotRevision,
  right: AutoSlotRevision,
): boolean {
  if (left.state !== right.state) return false;
  switch (left.state) {
    case 'absent':
      return true;
    case 'valid':
      return (
        right.state === 'valid' &&
        left.revisionDigest === right.revisionDigest &&
        tokensEqual(left.token, right.token)
      );
    case 'invalid':
      return (
        right.state === 'invalid' &&
        left.rawDigest === right.rawDigest &&
        left.reason === right.reason
      );
    case 'unreadable':
      return false;
  }
}

export { AUTO_SLOT_IDS };
