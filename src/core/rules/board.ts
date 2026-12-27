import { BALANCE } from "../../content/balance";
import { ENABLED_ITEMS, itemById } from "../../content/items";
import { other } from "../match";
import type { BoardData, ItemId, PlayerIndex, RuleCtx, SpaceData } from "../types";
import { addCoins, grantItem, removeItem } from "./economy";

export function space(board: BoardData, id: number): SpaceData {
  const s = board.spaces[id];
  if (!s) throw new Error(`Casa inexistente: ${id}`);
  return s;
}

export function rollDice(ctx: RuleCtx, count: 1 | 2): number[] {
  return Array.from({ length: count }, () => ctx.rng.int(1, BALANCE.dice.faces));
}

export interface ItemUse {
  item: ItemId;
  diceCount: 1 | 2;
  /** Moedas que saíram do rival (Ímã). */
  stolen: number;
  /** Troca-Troca: os dois trocaram de casa. */
  swapped: boolean;
}

/** Usa um item antes do dado (no máximo 1 por turno). */
export function useItem(ctx: RuleCtx, p: PlayerIndex, item: ItemId): ItemUse {
  const player = ctx.match.players[p];
  const rival = ctx.match.players[other(p)];
  if (!removeItem(player, item)) throw new Error(`Jogador ${p} não tem ${item}`);
  const use: ItemUse = { item, diceCount: 1, stolen: 0, swapped: false };
  switch (item) {
    case "dado_duplo":
      use.diceCount = 2;
      break;
    case "troca_troca":
      [player.spaceId, rival.spaceId] = [rival.spaceId, player.spaceId];
      use.swapped = true;
      break;
    case "ima":
      use.stolen = -addCoins(rival, -BALANCE.items.imaSteal);
      addCoins(player, use.stolen);
      break;
    case "escudo":
      player.shield = true;
      break;
  }
  return use;
}

/** Avança uma casa. `choice` é obrigatório quando a casa atual é uma bifurcação. */
export function step(ctx: RuleCtx, p: PlayerIndex, choice?: number): number {
  const player = ctx.match.players[p];
  const here = space(ctx.board, player.spaceId);
  let to = here.next[0]!;
  if (here.next.length > 1) {
    if (choice === undefined || !here.next.includes(choice))
      throw new Error("Bifurcação precisa de escolha válida");
    to = choice;
  }
  player.spaceId = to;
  return to;
}

/** Menor número de casas de `from` até `to`, seguindo o sentido do tabuleiro. 0 se já está lá. */
export function stepsBetween(board: BoardData, from: number, to: number): number {
  if (from === to) return 0;
  const dist = new Map<number, number>([[from, 0]]);
  const queue = [from];
  while (queue.length) {
    const cur = queue.shift()!;
    for (const n of space(board, cur).next) {
      if (dist.has(n)) continue;
      const d = dist.get(cur)! + 1;
      if (n === to) return d;
      dist.set(n, d);
      queue.push(n);
    }
  }
  return Number.POSITIVE_INFINITY;
}

export interface PathOption {
  spaceId: number;
  /** Casas até a estrela indo por aqui, contando a primeira casa do caminho. */
  toStar: number;
}

/** Opções de uma bifurcação, cada uma com a distância até a estrela. */
export function forkOptions(ctx: RuleCtx, from: number): PathOption[] {
  return space(ctx.board, from).next.map((n) => ({
    spaceId: n,
    toStar:
      ctx.match.starSpaceId < 0
        ? Number.POSITIVE_INFINITY
        : 1 + stepsBetween(ctx.board, n, ctx.match.starSpaceId),
  }));
}

export function canBuyStar(ctx: RuleCtx, p: PlayerIndex): boolean {
  const player = ctx.match.players[p];
  return player.spaceId === ctx.match.starSpaceId && player.coins >= BALANCE.starPrice;
}

/** Compra a estrela e a muda para outra casa candidata. */
export function buyStar(ctx: RuleCtx, p: PlayerIndex): { newStarSpaceId: number } {
  if (!canBuyStar(ctx, p)) throw new Error("Não dá para comprar a estrela agora");
  const player = ctx.match.players[p];
  addCoins(player, -BALANCE.starPrice);
  player.stars += 1;
  const options = ctx.board.starCandidates.filter((id) => id !== ctx.match.starSpaceId);
  ctx.match.starSpaceId = ctx.rng.pick(options);
  return { newStarSpaceId: ctx.match.starSpaceId };
}

export type LuckEvent = { kind: "coins"; delta: number } | { kind: "swap"; with: PlayerIndex };

export type SpaceOutcome =
  | { type: "blue" | "start"; coins: number }
  | { type: "red"; coins: number; shielded: boolean }
  | { type: "item"; item: ItemId | null; coins: number }
  | { type: "luck"; event: LuckEvent; coins: number }
  | { type: "shop"; offer: ItemId[] };

/** Efeito da casa onde o jogador parou. A loja só devolve a oferta: comprar é `buyItem`. */
export function landOn(ctx: RuleCtx, p: PlayerIndex): SpaceOutcome {
  const player = ctx.match.players[p];
  const s = space(ctx.board, player.spaceId);
  switch (s.type) {
    case "blue":
    case "start":
      return { type: s.type, coins: addCoins(player, BALANCE.space.blue) };
    case "red":
      if (player.shield) {
        player.shield = false;
        return { type: "red", coins: 0, shielded: true };
      }
      return { type: "red", coins: addCoins(player, BALANCE.space.red), shielded: false };
    case "item": {
      const item = ctx.rng.pick(ENABLED_ITEMS);
      if (grantItem(player, item)) return { type: "item", item, coins: 0 };
      return { type: "item", item: null, coins: addCoins(player, BALANCE.minigame.winnerCoinsWhenFull) };
    }
    case "luck": {
      player.luckHits += 1;
      if (ctx.rng.next() < 0.7) {
        const delta = ctx.rng.int(BALANCE.luck.coinsMin, BALANCE.luck.coinsMax);
        return { type: "luck", event: { kind: "coins", delta }, coins: addCoins(player, delta) };
      }
      const rival = ctx.match.players[other(p)];
      [player.spaceId, rival.spaceId] = [rival.spaceId, player.spaceId];
      return { type: "luck", event: { kind: "swap", with: other(p) }, coins: 0 };
    }
    case "shop":
      return { type: "shop", offer: shopOffer(ctx, p) };
  }
}

/** Itens que o jogador pode comprar agora (moedas e espaço no inventário). */
export function shopOffer(ctx: RuleCtx, p: PlayerIndex): ItemId[] {
  const player = ctx.match.players[p];
  if (player.items.length >= BALANCE.inventorySize) return [];
  return ENABLED_ITEMS.filter((id) => itemById(id).price <= player.coins);
}

export function buyItem(ctx: RuleCtx, p: PlayerIndex, item: ItemId): boolean {
  const player = ctx.match.players[p];
  const price = itemById(item).price;
  if (player.coins < price || !grantItem(player, item)) return false;
  addCoins(player, -price);
  return true;
}
