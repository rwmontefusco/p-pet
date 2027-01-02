import { BALANCE } from "../../content/balance";
import type { BoardData, BuildingDef, MatchState, PlayerIndex, RuleCtx } from "../types";
import { addCoins } from "./economy";

/**
 * Regra "casinhas": construções que guardam estrelas.
 * - Quem passa ou para na casa da frente de uma construção pode depositar moedas nela.
 * - Sem dono: depósito mínimo = preço da construção. Vira dono e leva as estrelas.
 * - Com dono rival: precisa depositar MAIS do que o dono depositou (pelo menos +1). O dono perde
 *   a construção e as estrelas, e não recebe as moedas de volta.
 * - O próprio dono pode reforçar, somando moedas ao depósito para ficar mais cara de tomar.
 */

export function buildingAtLot(board: BoardData, spaceId: number): BuildingDef | undefined {
  return board.buildings.find((b) => b.lotSpaceId === spaceId);
}

export function buildingById(board: BoardData, id: string): BuildingDef {
  const b = board.buildings.find((x) => x.id === id);
  if (!b) throw new Error(`Construção desconhecida: ${id}`);
  return b;
}

/** Estrelas das construções de `p`. */
export function ownedStars(m: MatchState, p: PlayerIndex): number {
  return Object.values(m.buildings)
    .filter((b) => b.owner === p)
    .reduce((sum, b) => sum + b.stars, 0);
}

/** Estrelas que contam no placar: as compradas e de bônus + as das construções. */
export function totalStars(m: MatchState, p: PlayerIndex): number {
  return m.players[p].stars + ownedStars(m, p);
}

export type BidKind = "buy" | "take" | "reinforce";

export interface BidOffer {
  kind: BidKind;
  /** Menor depósito aceito (mesmo que o jogador não tenha). */
  minimum: number;
  /** Maior depósito possível agora: todas as moedas do jogador. */
  maximum: number;
  /** Dá para depositar agora (tem pelo menos o mínimo). O jogador escolhe qualquer valor entre os dois. */
  affordable: boolean;
}

export function bidOffer(ctx: RuleCtx, p: PlayerIndex, id: string): BidOffer {
  const def = buildingById(ctx.board, id);
  const st = ctx.match.buildings[id]!;
  const coins = ctx.match.players[p].coins;
  let kind: BidKind;
  let minimum: number;
  if (st.owner === null) {
    kind = "buy";
    minimum = def.minPrice;
  } else if (st.owner === p) {
    kind = "reinforce";
    minimum = BALANCE.buildings.reinforceMin;
  } else {
    kind = "take";
    minimum = st.value + 1;
  }
  return { kind, minimum, maximum: coins, affordable: coins >= minimum };
}

export interface DepositResult {
  kind: BidKind;
  previousOwner: PlayerIndex | null;
  stars: number;
  value: number;
}

export function deposit(ctx: RuleCtx, p: PlayerIndex, id: string, amount: number): DepositResult {
  const offer = bidOffer(ctx, p, id);
  if (amount < offer.minimum) throw new Error(`Depósito abaixo do mínimo (${offer.minimum})`);
  const player = ctx.match.players[p];
  if (amount > player.coins) throw new Error("Moedas insuficientes");
  const st = ctx.match.buildings[id]!;
  const previousOwner = st.owner;
  addCoins(player, -amount);
  if (offer.kind === "reinforce") st.value += amount;
  else {
    st.owner = p;
    st.value = amount;
  }
  return { kind: offer.kind, previousOwner, stars: st.stars, value: st.value };
}

export interface NextBuilding {
  building: BuildingDef;
  steps: number;
}

/** Primeira construção que aparece seguindo um caminho a partir de `from` (contando `from`). */
export function nextBuildingOnPath(board: BoardData, from: number, maxSteps = 40): NextBuilding | null {
  let id = from;
  for (let steps = 1; steps <= maxSteps; steps++) {
    const b = buildingAtLot(board, id);
    if (b) return { building: b, steps };
    id = board.spaces[id]!.next[0]!;
  }
  return null;
}
