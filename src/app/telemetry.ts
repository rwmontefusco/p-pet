import { type EventBus, events, type GameEvents } from "./events";

/**
 * Log de playtest. Cada evento vira uma linha JSON guardada no aparelho (localStorage, até 2.000 linhas).
 * Se VITE_PLAYTEST_API estiver definido no build (ex.: http://192.168.0.10:5080 no dev server da rede local),
 * os lotes vão por POST /events para o backend .NET. O formato é o mesmo do documento técnico.
 */
const KEY = "projeto-pet.telemetry";
const MAX = 2000;
const sessionId = crypto.randomUUID?.() ?? String(Date.now());
let context: { matchId?: string; seed?: number } = {};

function load(): string[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "[]") as string[];
  } catch {
    return [];
  }
}

function save(lines: string[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(lines.slice(-MAX)));
  } catch {
    /* sem storage: segue só em memória */
  }
}

const memory: string[] = load();

export function record<K extends keyof GameEvents>(name: K, payload: GameEvents[K]): void {
  const line = JSON.stringify({
    event_id: crypto.randomUUID?.() ?? `${Date.now()}-${Math.random()}`,
    session_id: sessionId,
    match_id: context.matchId,
    seed: context.seed,
    name,
    ts: new Date().toISOString(),
    app_version: __APP_VERSION__,
    payload,
  });
  memory.push(line);
  save(memory);
}

export function exportLog(): string {
  return memory.join("\n");
}

export async function flush(): Promise<void> {
  const api = import.meta.env.VITE_PLAYTEST_API as string | undefined;
  if (!api || memory.length === 0) return;
  const batch = memory.slice(0, 200);
  try {
    const r = await fetch(`${api}/events`, {
      method: "POST",
      headers: { "content-type": "application/x-ndjson" },
      body: batch.join("\n"),
    });
    if (r.ok) {
      memory.splice(0, batch.length);
      save(memory);
    }
  } catch {
    /* backend fora do ar: tenta na próxima partida */
  }
}

export function attachTelemetry(bus: EventBus = events): void {
  const names: (keyof GameEvents)[] = [
    "match_start",
    "dice_rolled",
    "item_used",
    "item_bought",
    "star_bought",
    "space_landed",
    "minigame_end",
    "round_end",
    "bonus",
    "match_end",
    "error",
  ];
  for (const n of names) bus.on(n, (p) => record(n, p as never));
  bus.on("match_start", (p) => {
    context = { matchId: p.matchId, seed: p.seed };
  });
  bus.on("match_end", () => void flush());
  window.addEventListener("error", (e) => record("error", { message: String(e.message) }));
}
