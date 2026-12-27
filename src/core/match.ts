import { BALANCE } from "../content/balance";
import { createRng, type Rng } from "./rng";
import type { BoardData, CharacterId, MatchState, PlayerIndex, PlayerState, RuleCtx } from "./types";

export interface NewMatchOptions {
  seed: number;
  characters: [CharacterId, CharacterId];
  board: BoardData;
  minigames: readonly string[];
}

export function createMatch(opts: NewMatchOptions): { match: MatchState; rng: Rng } {
  if (opts.characters[0] === opts.characters[1])
    throw new Error("Os dois jogadores não podem pegar o mesmo bicho");
  const rng = createRng(opts.seed);
  const player = (index: PlayerIndex): PlayerState => ({
    index,
    character: opts.characters[index],
    coins: BALANCE.startCoins,
    stars: 0,
    items: [],
    spaceId: opts.board.startId,
    minigameWins: 0,
    luckHits: 0,
    shield: false,
    bonus: [],
  });
  const match: MatchState = {
    matchId: `m-${opts.seed.toString(36)}-${Date.now().toString(36)}`,
    boardId: opts.board.id,
    round: 1,
    maxRounds: BALANCE.maxRounds,
    turnPlayer: 0,
    players: [player(0), player(1)],
    starSpaceId: opts.board.rules === "classic" ? rng.pick(opts.board.starCandidates) : -1,
    buildings: Object.fromEntries(
      opts.board.buildings.map((b) => [b.id, { owner: null, value: 0, stars: b.stars }]),
    ),
    minigameBag: [...opts.minigames],
    seed: opts.seed,
    rngState: rng.state,
    finished: false,
  };
  return { match, rng };
}

/** Recria o contexto a partir de um snapshot (retomar partida depois de recarregar a página). */
export function resumeCtx(match: MatchState, board: BoardData): RuleCtx {
  return { match, board, rng: createRng(match.seed, match.rngState) };
}

/** Grava o estado do RNG no match. Chame antes de tirar um snapshot. */
export function syncRng(ctx: RuleCtx): void {
  ctx.match.rngState = ctx.rng.state;
}

export function other(p: PlayerIndex): PlayerIndex {
  return p === 0 ? 1 : 0;
}
