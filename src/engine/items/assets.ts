import type { CurrencyAccount, ItemDefId, ItemInstance, WorldState } from '../types';
import { ITEM_BY_ID } from '../../content';
import { nextId } from '../core/ids';

export interface OwnerRef {
  kind: 'character' | 'world';
  id: string;
}

export const PLAYER_OWNER: OwnerRef = { kind: 'character', id: 'player' };

function sameOwner(a: OwnerRef, b: OwnerRef): boolean {
  return a.kind === b.kind && a.id === b.id;
}

export function getAccount(state: WorldState, owner: OwnerRef = PLAYER_OWNER): CurrencyAccount {
  let account = state.accounts.find((candidate) => sameOwner(candidate.ownerRef, owner));
  if (!account) {
    account = { ownerRef: { ...owner }, stones: 0, special: {} };
    state.accounts.push(account);
  }
  return account;
}

export function getStones(state: WorldState, owner: OwnerRef = PLAYER_OWNER): number {
  return state.accounts.find((candidate) => sameOwner(candidate.ownerRef, owner))?.stones ?? 0;
}

export function addStones(state: WorldState, delta: number, owner: OwnerRef = PLAYER_OWNER): void {
  const account = getAccount(state, owner);
  account.stones = Math.max(0, account.stones + Math.round(delta));
}

export function canAffordStones(state: WorldState, amount: number, owner: OwnerRef = PLAYER_OWNER): boolean {
  return getStones(state, owner) >= amount;
}

export function spendStones(state: WorldState, amount: number, owner: OwnerRef = PLAYER_OWNER): boolean {
  if (amount < 0) return false;
  const account = getAccount(state, owner);
  if (account.stones < amount) return false;
  account.stones -= amount;
  return true;
}

export function getInventory(state: WorldState, owner: OwnerRef = PLAYER_OWNER): ItemInstance[] {
  return state.items.filter((item) => sameOwner(item.ownerRef, owner));
}

export function countItem(state: WorldState, defId: ItemDefId, owner: OwnerRef = PLAYER_OWNER): number {
  return getInventory(state, owner)
    .filter((item) => item.defId === defId)
    .reduce((total, item) => total + item.qty, 0);
}

export function addItem(
  state: WorldState,
  defId: ItemDefId,
  qty: number,
  owner: OwnerRef = PLAYER_OWNER,
): void {
  if (!ITEM_BY_ID[defId] || qty <= 0) return;
  const existing = state.items.find(
    (item) => sameOwner(item.ownerRef, owner) && item.defId === defId && item.slot === 'backpack',
  );
  if (existing) {
    existing.qty += Math.floor(qty);
    return;
  }
  const instance: ItemInstance = {
    uid: nextId(state, 'item'),
    defId,
    qty: Math.floor(qty),
    ownerRef: { ...owner },
    slot: 'backpack',
  };
  state.items.push(instance);
}

export function removeItem(
  state: WorldState,
  defId: ItemDefId,
  qty: number,
  owner: OwnerRef = PLAYER_OWNER,
): boolean {
  if (qty <= 0) return true;
  let remaining = qty;
  const owned = state.items.filter(
    (item) => sameOwner(item.ownerRef, owner) && item.defId === defId && item.slot === 'backpack',
  );
  const total = owned.reduce((sum, item) => sum + item.qty, 0);
  if (total < qty) return false;
  for (const item of owned) {
    if (remaining <= 0) break;
    const take = Math.min(item.qty, remaining);
    item.qty -= take;
    remaining -= take;
  }
  state.items = state.items.filter((item) => item.qty > 0);
  return true;
}
