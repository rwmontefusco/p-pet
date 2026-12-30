import { minigameById } from "../content/minigames";
import type { MiniGameResult } from "../core/types";
import type { MiniGame, MiniGameContext } from "./_base/MiniGame";
import { AlmofadasGame } from "./almofadas/AlmofadasGame";
import { BarquinhosGame } from "./barquinhos/BarquinhosGame";
import { BichoSecretoGame } from "./bicho_secreto/BichoSecretoGame";
import { CaboGame } from "./cabo/CaboGame";
import { CopoGame } from "./copo/CopoGame";
import { FlechaGame } from "./flecha/FlechaGame";
import { FliperamaGame } from "./fliperama/FliperamaGame";
import { GravidadeGame } from "./gravidade/GravidadeGame";
import { HockeyGame } from "./hockey/HockeyGame";
import { MemoriaGame } from "./memoria/MemoriaGame";
import { MuralhaGame } from "./muralha/MuralhaGame";
import { ParRelampagoGame } from "./par_relampago/ParRelampagoGame";
import { PenaltiGame } from "./penalti/PenaltiGame";
import { PetiscoGame } from "./petisco/PetiscoGame";
import { QuatroGame } from "./quatro_na_linha/QuatroGame";
import { RaquetadaGame } from "./raquetada/RaquetadaGame";
import { VelhaGiganteGame } from "./velha_gigante/VelhaGiganteGame";

type Factory = (ctx: MiniGameContext) => MiniGame;

/** Liga o id do conteúdo à classe. Mini-game novo: crie a pasta, registre aqui e ligue `enabled`. */
const FACTORIES: Record<string, Factory> = {
  petisco: (c) => new PetiscoGame(c),
  hockey: (c) => new HockeyGame(c),
  penalti: (c) => new PenaltiGame(c),
  memoria: (c) => new MemoriaGame(c),
  quatro_na_linha: (c) => new QuatroGame(c),
  cabo: (c) => new CaboGame(c),
  bicho_secreto: (c) => new BichoSecretoGame(c),
  velha_gigante: (c) => new VelhaGiganteGame(c),
  copo: (c) => new CopoGame(c),
  raquetada: (c) => new RaquetadaGame(c),
  par_relampago: (c) => new ParRelampagoGame(c),
  fliperama: (c) => new FliperamaGame(c),
  flecha: (c) => new FlechaGame(c),
  gravidade: (c) => new GravidadeGame(c),
  muralha: (c) => new MuralhaGame(c),
  almofadas: (c) => new AlmofadasGame(c),
  barquinhos: (c) => new BarquinhosGame(c),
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
