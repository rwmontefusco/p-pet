/** Os 5 mini-games do GDD, o Cabo de Guerra e os 11 do pedido de dezembro. Só dados: o código de cada um fica em src/minigames/<id>/. */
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
  {
    id: "bicho_secreto",
    nameKey: "minigame.bicho_secreto.name",
    instructionKey: "minigame.bicho_secreto.instruction",
    mode: "turns",
    targetSeconds: 50,
    enabled: true,
  },
  {
    id: "velha_gigante",
    nameKey: "minigame.velha_gigante.name",
    instructionKey: "minigame.velha_gigante.instruction",
    mode: "turns",
    targetSeconds: 70,
    enabled: true,
  },
  {
    id: "copo",
    nameKey: "minigame.copo.name",
    instructionKey: "minigame.copo.instruction",
    mode: "simultaneous",
    targetSeconds: 40,
    enabled: true,
  },
  {
    id: "raquetada",
    nameKey: "minigame.raquetada.name",
    instructionKey: "minigame.raquetada.instruction",
    mode: "simultaneous",
    targetSeconds: 45,
    enabled: true,
  },
  {
    id: "par_relampago",
    nameKey: "minigame.par_relampago.name",
    instructionKey: "minigame.par_relampago.instruction",
    mode: "simultaneous",
    targetSeconds: 30,
    enabled: true,
  },
  {
    id: "fliperama",
    nameKey: "minigame.fliperama.name",
    instructionKey: "minigame.fliperama.instruction",
    mode: "simultaneous",
    targetSeconds: 40,
    enabled: true,
  },
  {
    id: "flecha",
    nameKey: "minigame.flecha.name",
    instructionKey: "minigame.flecha.instruction",
    mode: "simultaneous",
    targetSeconds: 30,
    enabled: true,
  },
  {
    id: "gravidade",
    nameKey: "minigame.gravidade.name",
    instructionKey: "minigame.gravidade.instruction",
    mode: "simultaneous",
    targetSeconds: 35,
    enabled: true,
  },
  {
    id: "muralha",
    nameKey: "minigame.muralha.name",
    instructionKey: "minigame.muralha.instruction",
    mode: "simultaneous",
    targetSeconds: 40,
    enabled: true,
  },
  {
    id: "almofadas",
    nameKey: "minigame.almofadas.name",
    instructionKey: "minigame.almofadas.instruction",
    mode: "turns",
    targetSeconds: 60,
    enabled: true,
  },
  {
    id: "barquinhos",
    nameKey: "minigame.barquinhos.name",
    instructionKey: "minigame.barquinhos.instruction",
    mode: "simultaneous",
    targetSeconds: 35,
    enabled: true,
  },
];

export const ENABLED_MINIGAMES: readonly string[] = MINIGAMES.filter((m) => m.enabled).map((m) => m.id);

export function minigameById(id: string): MiniGameDef {
  const m = MINIGAMES.find((x) => x.id === id);
  if (!m) throw new Error(`Mini-game desconhecido: ${id}`);
  return m;
}
