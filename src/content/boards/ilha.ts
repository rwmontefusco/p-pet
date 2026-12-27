import type { BoardData, SpaceData, SpaceType } from "../../core/types";

/**
 * Mapa Ilha: anel de 24 casas + atalho pela ponte (3 casas) que sai da casa 6 e volta na 12.
 * Um mapa novo é só outro arquivo como este: dados, sem código de jogo.
 */
const RING: SpaceType[] = [
  "start",
  "blue",
  "blue",
  "item",
  "red",
  "blue",
  "luck",
  "blue",
  "shop",
  "red",
  "blue",
  "luck",
  "blue",
  "item",
  "blue",
  "red",
  "blue",
  "luck",
  "blue",
  "item",
  "red",
  "blue",
  "luck",
  "blue",
];
const BRIDGE: SpaceType[] = ["red", "item", "blue"];
const FORK_FROM = 6;
const FORK_TO = 12;
const RX = 6.2;
const RZ = 9;

function ringPos(i: number): [number, number] {
  const a = Math.PI / 2 + (i / RING.length) * Math.PI * 2;
  return [round(Math.cos(a) * RX), round(Math.sin(a) * RZ)];
}

function round(n: number): number {
  return Math.round(n * 100) / 100;
}

function build(): BoardData {
  const spaces: SpaceData[] = RING.map((type, i) => ({
    id: i,
    type,
    next: [(i + 1) % RING.length],
    pos: ringPos(i),
  }));
  const bridgeStart = RING.length;
  const [ax, az] = ringPos(FORK_FROM);
  const [bx, bz] = ringPos(FORK_TO);
  BRIDGE.forEach((type, k) => {
    const t = (k + 1) / (BRIDGE.length + 1);
    // Curva para dentro da ilha, passando pelo meio do mar interno.
    const bend = Math.sin(t * Math.PI) * 2.4;
    spaces.push({
      id: bridgeStart + k,
      type,
      next: [k === BRIDGE.length - 1 ? FORK_TO : bridgeStart + k + 1],
      pos: [round(ax + (bx - ax) * t + bend), round(az + (bz - az) * t)],
      path: "bridge",
    });
  });
  const fork = spaces[FORK_FROM]!;
  fork.next = [FORK_FROM + 1, bridgeStart];
  spaces[FORK_FROM + 1]!.branchLabelKey = "board.ilha.branch.praia";
  spaces[bridgeStart]!.branchLabelKey = "board.ilha.branch.ponte";
  return {
    id: "ilha",
    nameKey: "board.ilha.name",
    descKey: "board.ilha.desc",
    rules: "classic",
    spaces,
    startId: 0,
    starCandidates: [5, 10, 14, 18, 21, 26],
    buildings: [],
  };
}

export const ILHA: BoardData = build();
