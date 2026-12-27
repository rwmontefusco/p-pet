import { minigameById } from "../content/minigames";
import type { MiniGameResult } from "../core/types";
import type { MiniGame, MiniGameContext } from "./_base/MiniGame";
import { CaboGame } from "./cabo/CaboGame";
import { HockeyGame } from "./hockey/HockeyGame";
import { MemoriaGame } from "./memoria/MemoriaGame";
import { PenaltiGame } from "./penalti/PenaltiGame";
import { PetiscoGame } from "./petisco/PetiscoGame";
import { QuatroGame } from "./quatro_na_linha/QuatroGame";

type Factory = (ctx: MiniGameContext) => MiniGame;

/** Liga o id do conteúdo à classe. Mini-game novo: crie a pasta, registre aqui e ligue `enabled`. */
const FACTORIES: Record<string, Factory> = {
  petisco: (c) => new PetiscoGame(c),
  hockey: (c) => new HockeyGame(c),
  penalti: (c) => new PenaltiGame(c),
  memoria: (c) => new MemoriaGame(c),
  quatro_na_linha: (c) => new QuatroGame(c),
  cabo: (c) => new CaboGame(c),
};

export function isImplemented(id: string): boolean {
  return id in FACTORIES;
}

export async function runMinigame(id: string, ctx: Omit<MiniGameContext, "def">): Promise<MiniGameResult> {
  const factory = FACTORIES[id];
  if (!factory) throw new Error(`Mini-game sem implementação: ${id}`);
  const game = factory({ ...ctx, def: minigameById(id) });
  return game.play();
}
