/**
 * Barramento de eventos tipado. A HUD, o áudio e a telemetria só escutam;
 * quem muda o estado é o MatchFlow chamando as regras em core/rules.
 */
import type { SpaceOutcome } from "../core/rules/board";
import type { BonusAward, RewardOutcome } from "../core/rules/round";
import type { ItemId, MiniGameResult, PlayerIndex } from "../core/types";

export interface GameEvents {
  match_start: { matchId: string; seed: number; characters: string[] };
  turn_start: { player: PlayerIndex; round: number };
  dice_rolled: { player: PlayerIndex; values: number[] };
  item_used: { player: PlayerIndex; item: ItemId };
  item_bought: { player: PlayerIndex; item: ItemId };
  moved: { player: PlayerIndex; spaceId: number };
  star_bought: { player: PlayerIndex; round: number; newStarSpaceId: number };
  space_landed: { player: PlayerIndex; outcome: SpaceOutcome };
  minigame_start: { id: string };
  minigame_end: { id: string; result: MiniGameResult; reward: RewardOutcome };
  round_end: { round: number };
  bonus: { awards: BonusAward[] };
  match_end: { winner: PlayerIndex | -1; seconds: number };
  building_deposit: {
    player: PlayerIndex;
    id: string;
    amount: number;
    kind: "buy" | "take" | "reinforce";
    previousOwner: PlayerIndex | null;
  };
  error: { message: string };
  state_changed: Record<string, never>;
}

type Handler<K extends keyof GameEvents> = (payload: GameEvents[K]) => void;

export class EventBus {
  private handlers = new Map<keyof GameEvents, Set<Handler<never>>>();

  on<K extends keyof GameEvents>(name: K, fn: Handler<K>): () => void {
    let set = this.handlers.get(name);
    if (!set) {
      set = new Set();
      this.handlers.set(name, set);
    }
    set.add(fn as Handler<never>);
    return () => set.delete(fn as Handler<never>);
  }

  emit<K extends keyof GameEvents>(name: K, payload: GameEvents[K]): void {
    for (const fn of this.handlers.get(name) ?? []) (fn as Handler<K>)(payload);
    if (name !== "state_changed")
      for (const fn of this.handlers.get("state_changed") ?? []) (fn as Handler<"state_changed">)({});
  }
}

export const events = new EventBus();
