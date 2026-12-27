import type { MatchState } from "../core/types";

/**
 * Guarda a partida no começo de cada turno para retomar depois de recarregar.
 * Na página do Claude usa window.claude.hot (sobrevive a uma nova versão da página);
 * fora dela, localStorage. Os dois podem faltar, e o jogo funciona sem eles.
 */
const KEY = "projeto-pet.match";
let current: MatchState | null = null;

export function saveMatch(m: MatchState | null): void {
  current = m ? structuredClone(m) : null;
  try {
    if (current && !current.finished) localStorage.setItem(KEY, JSON.stringify(current));
    else localStorage.removeItem(KEY);
  } catch {
    /* sem storage */
  }
}

function valid(x: unknown): x is MatchState {
  const m = x as MatchState | null;
  return (
    !!m &&
    typeof m === "object" &&
    Array.isArray(m.players) &&
    m.players.length === 2 &&
    !m.finished &&
    typeof m.buildings === "object" &&
    m.buildings !== null &&
    (m.boardId === "ilha" || m.boardId === "vila")
  );
}

/** Resolve com a partida salva (se houver) assim que o host disser o que tem. */
export function loadSavedMatch(): Promise<MatchState | null> {
  window.claude?.hot?.snapshot(() => ({ match: current }));
  return new Promise((resolve) => {
    const fromStorage = (): MatchState | null => {
      try {
        const raw = localStorage.getItem(KEY);
        const m: unknown = raw ? JSON.parse(raw) : null;
        return valid(m) ? m : null;
      } catch {
        return null;
      }
    };
    const hot = window.claude?.hot;
    if (!hot) return resolve(fromStorage());
    let done = false;
    hot.ready((data) => {
      if (done) return;
      done = true;
      const m = (data as { match?: unknown } | undefined)?.match;
      resolve(valid(m) ? m : fromStorage());
    });
    setTimeout(() => {
      if (!done) {
        done = true;
        resolve(fromStorage());
      }
    }, 400);
  });
}
