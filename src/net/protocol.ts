import type { BonusAward } from "../core/rules/round";
import type { CharacterId, MatchState, PlayerIndex } from "../core/types";
import type { AskOption } from "../ui/hud";

/** Mensagens entre o aparelho que criou a sala (anfitrião, jogador 1) e o convidado (jogador 2). */
export type NetMsg =
  // ---- conexão ----
  | { t: "hello"; v: number }
  | { t: "neg"; sdp: RTCSessionDescriptionInit }
  | { t: "ice"; c: RTCIceCandidateInit }
  | { t: "ping"; at: number }
  | { t: "pong"; at: number }
  // ---- antes da partida ----
  | { t: "lobby"; step: "pick" | "map" | "wait"; taken?: CharacterId }
  | { t: "picked"; c: CharacterId }
  | {
      t: "start";
      boardId: string;
      chars: [CharacterId, CharacterId];
      spaces: [number, number];
      match: MatchState;
    }
  // ---- espelho do tabuleiro ----
  | { t: "call"; o: "scene" | "hud"; m: string; a: unknown[] }
  | { t: "ask"; id: number; p: PlayerIndex; title: string; options: AskOption[] }
  | { t: "answer"; id: number; v: string }
  | { t: "askdone"; id: number }
  | { t: "sfx"; n: string }
  | { t: "screen"; s: "bonus"; m: MatchState; awards: BonusAward[] }
  | { t: "screen"; s: "results"; m: MatchState; winner: PlayerIndex | -1 }
  | { t: "home" }
  // ---- mini-game (vídeo do anfitrião + toques do convidado) ----
  | { t: "mg"; on: boolean; id?: string }
  | { t: "ptr"; k: "down" | "move" | "up"; u: number; v: number; i: number };

export const PROTOCOL_VERSION = 1;

/** O jogador de cada aparelho numa partida em rede. */
export const HOST_PLAYER: PlayerIndex = 0;
export const GUEST_PLAYER: PlayerIndex = 1;
