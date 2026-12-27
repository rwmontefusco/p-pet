import { BALANCE } from "../../content/balance";
import { ENABLED_ITEMS } from "../../content/items";
import { other } from "../match";
import type { BonusId, ItemId, MiniGameResult, PlayerIndex, RuleCtx } from "../types";
import { totalStars } from "./buildings";
import { addCoins, grantItem } from "./economy";

/** Tira um mini-game do saco, sem repetir até todos terem saído. */
export function drawMinigame(ctx: RuleCtx, all: readonly string[]): string {
  if (ctx.match.minigameBag.length === 0) ctx.match.minigameBag = [...all];
  const bag = ctx.match.minigameBag;
  const i = ctx.rng.int(0, bag.length - 1);
  const [id] = bag.splice(i, 1);
  return id!;
}

export type RewardOutcome =
  | { kind: "tie"; coins: [number, number] }
  | {
      kind: "win";
      winner: PlayerIndex;
      item: ItemId | null;
      winnerCoins: number;
      loserCoins: number;
      shielded: boolean;
    };

export function applyMinigameResult(ctx: RuleCtx, result: MiniGameResult): RewardOutcome {
  const m = BALANCE.minigame;
  if (result.winner === -1) {
    return {
      kind: "tie",
      coins: [addCoins(ctx.match.players[0], m.tieCoins), addCoins(ctx.match.players[1], m.tieCoins)],
    };
  }
  const w = ctx.match.players[result.winner];
  const l = ctx.match.players[other(result.winner)];
  w.minigameWins += 1;
  const item = ctx.rng.pick(ENABLED_ITEMS);
  const got = grantItem(w, item);
  const winnerCoins = addCoins(w, m.winnerCoins + (got ? 0 : m.winnerCoinsWhenFull));
  // TODO(GDD): penalidade sorteada entre -3 moedas e voltar 2 casas. Por ora só -3.
  const shielded = l.shield;
  if (shielded) l.shield = false;
  const loserCoins = shielded ? 0 : addCoins(l, m.loserCoins);
  return { kind: "win", winner: result.winner, item: got ? item : null, winnerCoins, loserCoins, shielded };
}

/** Passa a vez. Retorna se a rodada acabou (os dois jogaram) e se a partida acabou. */
export function endTurn(ctx: RuleCtx): { roundOver: boolean } {
  if (ctx.match.turnPlayer === 0) {
    ctx.match.turnPlayer = 1;
    return { roundOver: false };
  }
  ctx.match.turnPlayer = 0;
  return { roundOver: true };
}

export function endRound(ctx: RuleCtx): { matchOver: boolean } {
  if (ctx.match.round >= ctx.match.maxRounds) return { matchOver: true };
  ctx.match.round += 1;
  return { matchOver: false };
}

export interface BonusAward {
  id: BonusId;
  to: PlayerIndex[];
}

/** Estrelas bônus do fim da partida. Empate: os dois levam (regra do GDD). */
export function awardBonusStars(ctx: RuleCtx): BonusAward[] {
  const [a, b] = ctx.match.players;
  const award = (id: BonusId, va: number, vb: number): BonusAward => {
    const to: PlayerIndex[] = va === vb ? [0, 1] : va > vb ? [0] : [1];
    for (const p of to) {
      ctx.match.players[p].stars += 1;
      ctx.match.players[p].bonus.push(id);
    }
    return { id, to };
  };
  const out = [
    award("rei_minigames", a.minigameWins, b.minigameWins),
    award("sortudo", a.luckHits, b.luckHits),
  ];
  ctx.match.finished = true;
  return out;
}

/** Vencedor por estrelas (contando as das construções), desempate por moedas. -1 = empate total. */
export function finalWinner(ctx: RuleCtx): PlayerIndex | -1 {
  const [a, b] = ctx.match.players;
  const sa = totalStars(ctx.match, 0);
  const sb = totalStars(ctx.match, 1);
  if (sa !== sb) return sa > sb ? 0 : 1;
  if (a.coins !== b.coins) return a.coins > b.coins ? 0 : 1;
  return -1;
}
