/**
 * Opções de debug lidas da URL. No dev server use query (?seed=42&auto&fast&mg=petisco).
 * Na página publicada só um #nome passa, então: #auto (partida sozinha, acelerada) e #petisco
 * (abre o mini-game sozinho, o equivalente às cenas debug_*.tscn do Godot).
 */
export interface DebugOptions {
  seed: number | null;
  auto: boolean;
  speed: number;
  minigame: string | null;
  /** Testes da partida em rede: "host" cria a sala sozinho, "join" abre a tela de entrar. */
  net: "host" | "join" | null;
}

export function readDebug(loc: Location = window.location): DebugOptions {
  const q = new URLSearchParams(loc.search);
  const hash = loc.hash.replace(/^#/, "");
  const auto = q.has("auto") || hash === "auto";
  const fast = q.has("fast") || auto;
  const seedRaw = q.get("seed");
  const minigame = q.get("mg") ?? (hash && hash !== "auto" && !hash.startsWith("join=") ? hash : null);
  const net = q.get("net");
  return {
    seed: seedRaw !== null && /^\d+$/.test(seedRaw) ? Number(seedRaw) : null,
    auto,
    speed: fast ? Number(q.get("speed") ?? 6) : 1,
    minigame,
    net: net === "host" || net === "join" ? net : null,
  };
}
