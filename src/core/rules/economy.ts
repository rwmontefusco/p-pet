import { BALANCE } from "../../content/balance";
import type { ItemId, PlayerState } from "../types";

/** Soma moedas sem deixar negativo. Retorna o quanto mudou de fato. */
export function addCoins(p: PlayerState, delta: number): number {
  const before = p.coins;
  p.coins = Math.max(0, p.coins + delta);
  return p.coins - before;
}

export function hasRoom(p: PlayerState): boolean {
  return p.items.length < BALANCE.inventorySize;
}

/** Dá um item. Com inventário cheio, devolve false e quem chamou decide a compensação. */
export function grantItem(p: PlayerState, item: ItemId): boolean {
  if (!hasRoom(p)) return false;
  p.items.push(item);
  return true;
}

export function removeItem(p: PlayerState, item: ItemId): boolean {
  const i = p.items.indexOf(item);
  if (i < 0) return false;
  p.items.splice(i, 1);
  return true;
}
