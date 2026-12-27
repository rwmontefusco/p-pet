/** Os 5 mini-games do GDD e o Cabo de Guerra. Só dados: o código de cada um fica em src/minigames/<id>/. */
export type MiniGameMode = "simultaneous" | "turns";

export interface MiniGameDef {
  id: string;
  nameKey: string;
  instructionKey: string;
  mode: MiniGameMode;
  targetSeconds: number;
  /** Só entra no sorteio quando a pasta do mini-game existir e estiver registrada. */
  enabled: boolean;
}

export const MINIGAMES: readonly MiniGameDef[] = [
  {
    id: "petisco",
    nameKey: "minigame.petisco.name",
    instructionKey: "minigame.petisco.instruction",
    mode: "simultaneous",
    targetSeconds: 30,
    enabled: true,
  },
  {
    id: "hockey",
    nameKey: "minigame.hockey.name",
    instructionKey: "minigame.hockey.instruction",
    mode: "simultaneous",
    targetSeconds: 45,
    enabled: true,
  },
  {
    id: "penalti",
    nameKey: "minigame.penalti.name",
    instructionKey: "minigame.penalti.instruction",
    mode: "simultaneous",
    targetSeconds: 50,
    enabled: true,
  },
  {
    id: "memoria",
    nameKey: "minigame.memoria.name",
    instructionKey: "minigame.memoria.instruction",
    mode: "turns",
    targetSeconds: 60,
    enabled: true,
  },
  {
    id: "quatro_na_linha",
    nameKey: "minigame.quatro_na_linha.name",
    instructionKey: "minigame.quatro_na_linha.instruction",
    mode: "turns",
    targetSeconds: 60,
    enabled: true,
  },
  {
    id: "cabo",
    nameKey: "minigame.cabo.name",
    instructionKey: "minigame.cabo.instruction",
    mode: "simultaneous",
    targetSeconds: 30,
    enabled: true,
  },
];

export const ENABLED_MINIGAMES: readonly string[] = MINIGAMES.filter((m) => m.enabled).map((m) => m.id);

export function minigameById(id: string): MiniGameDef {
  const m = MINIGAMES.find((x) => x.id === id);
  if (!m) throw new Error(`Mini-game desconhecido: ${id}`);
  return m;
}
