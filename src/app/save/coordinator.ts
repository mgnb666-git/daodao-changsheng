import type { WorldState } from '../../engine/types';
import {
  AUTO_SLOT_IDS,
  MANUAL_SLOT_IDS,
  QUICK_SLOT_ID,
  buildEnvelope,
  parseSaveText,
  reassignEnvelope,
  type ImportResult,
  type SaveEnvelope,
  type SlotKind,
} from './format';
import {
  dbDeleteSave,
  dbGetAllSaves,
  dbGetSave,
  dbPutSave,
} from './db';

export const AUTO_SLOTS: string[] = [...AUTO_SLOT_IDS];
export const MANUAL_SLOTS: string[] = [...MANUAL_SLOT_IDS];
export const QUICK_SLOT = QUICK_SLOT_ID;

export function slotLabel(slotId: string): string {
  if (slotId.startsWith('auto_')) return `自动存档 ${slotId.slice(5)}`;
  if (slotId.startsWith('manual_')) return `手动存档 ${slotId.slice(7)}`;
  if (slotId === QUICK_SLOT_ID) return '快速存档';
  return slotId;
}

export function slotKindOf(slotId: string): SlotKind {
  if (slotId.startsWith('auto_')) return 'auto';
  if (slotId.startsWith('manual_')) return 'manual';
  return 'quick';
}

export function validateSlotId(slotId: string): boolean {
  return AUTO_SLOTS.includes(slotId) || MANUAL_SLOTS.includes(slotId) || slotId === QUICK_SLOT_ID;
}

export function sortSaves(envelopes: SaveEnvelope[]): SaveEnvelope[] {
  return [...envelopes].sort((a, b) => {
    const byTime = (b.updatedAt ?? '').localeCompare(a.updatedAt ?? '');
    if (byTime !== 0) return byTime;
    return a.slotId.localeCompare(b.slotId);
  });
}

export async function listSaves(): Promise<SaveEnvelope[]> {
  return sortSaves(await dbGetAllSaves());
}

export async function latestSave(): Promise<SaveEnvelope | null> {
  const saves = await listSaves();
  return saves[0] ?? null;
}

/**
 * Auto-save rotation: keep at most the three newest auto slots. If fewer than
 * three exist, use the next unused one; otherwise overwrite the oldest auto.
 */
export async function saveAuto(world: WorldState, playtimeSeconds?: number): Promise<SaveEnvelope> {
  const saves = await listSaves();
  const autos = saves.filter((env) => env.slotKind === 'auto' || env.slotId.startsWith('auto_'));
  let slotId: string;
  let existing: SaveEnvelope | null = null;
  if (autos.length < 3) {
    const used = new Set(autos.map((env) => env.slotId));
    slotId = AUTO_SLOTS.find((id) => !used.has(id)) ?? AUTO_SLOTS[0];
    existing = null;
  } else {
    const oldest = [...autos].sort((a, b) => (a.updatedAt ?? '').localeCompare(b.updatedAt ?? ''))[0];
    slotId = oldest.slotId;
    existing = oldest;
  }
  const envelope = await buildEnvelope(world, slotId, 'auto', existing, playtimeSeconds);
  await dbPutSave(envelope);
  return envelope;
}

export async function saveManual(
  world: WorldState,
  slotId: string,
  playtimeSeconds?: number,
): Promise<SaveEnvelope> {
  if (!MANUAL_SLOTS.includes(slotId)) throw new Error('无效的手动存档槽位。');
  const existing = await dbGetSave(slotId);
  const envelope = await buildEnvelope(world, slotId, 'manual', existing, playtimeSeconds);
  await dbPutSave(envelope);
  return envelope;
}

export async function saveQuick(world: WorldState, playtimeSeconds?: number): Promise<SaveEnvelope> {
  const existing = await dbGetSave(QUICK_SLOT_ID);
  const envelope = await buildEnvelope(world, QUICK_SLOT_ID, 'quick', existing, playtimeSeconds);
  await dbPutSave(envelope);
  return envelope;
}

export async function deleteSave(slotId: string): Promise<void> {
  await dbDeleteSave(slotId);
}

/** Load a local slot with the same checksum/schema checks as import. */
export async function loadLocalSave(slotId: string): Promise<ImportResult> {
  let raw: SaveEnvelope | null;
  try {
    raw = await dbGetSave(slotId);
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : '读取本地存档失败。' };
  }
  if (!raw) return { ok: false, error: '该存档槽位是空的。' };
  return parseSaveText(JSON.stringify(raw));
}

export async function importSaveText(text: string): Promise<ImportResult> {
  return parseSaveText(text);
}

/** Import a validated envelope into a local manual/quick slot. */
export async function importIntoSlot(
  envelope: SaveEnvelope,
  targetSlotId: string,
): Promise<SaveEnvelope> {
  if (!MANUAL_SLOTS.includes(targetSlotId) && targetSlotId !== QUICK_SLOT_ID) {
    throw new Error('导入只能写入手动存档槽或快速存档槽。');
  }
  const slotKind = targetSlotId === QUICK_SLOT_ID ? 'quick' : 'manual';
  const resealed = await reassignEnvelope(envelope, targetSlotId, slotKind);
  await dbPutSave(resealed);
  return resealed;
}

export function exportSaveText(envelope: SaveEnvelope): string {
  return JSON.stringify(envelope, null, 2);
}

export function exportFileName(envelope: SaveEnvelope): string {
  const safeName = envelope.meta.characterName.replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 24) || '无名';
  const date = (envelope.updatedAt ?? new Date().toISOString()).slice(0, 10);
  return `daodao-save-${safeName}-${date}.json`;
}

export { AUTO_SLOT_IDS, MANUAL_SLOT_IDS, QUICK_SLOT_ID };
