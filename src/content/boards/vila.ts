import type { BoardData, BuildingDef, SpaceData, SpaceType } from "../../core/types";

/**
 * Vila das Casinhas: o mesmo anel da ilha, mas com um atalho que corta o meio pela passarela do Farol.
 * Regra "casinhas": quem passa pela casa da frente de uma construção pode depositar moedas e virar dono.
 * As estrelas da construção são do dono. O rival toma depositando mais do que o dono depositou.
 *
 *  - 4 Casinhas de Bicho (1 estrela) no anel
 *  - 2 Casas na Árvore (2 estrelas), uma no começo e outra do lado de lá, no trecho que o atalho pula
 *  - 1 Farol (3 estrelas) no meio da lagoa, só pela passarela
 */
const RING: SpaceType[] = [
  "start",
  "blue",
  "blue",
  "red",
  "blue",
  "item",
  "luck",
  "blue",
  "red",
  "blue",
  "shop",
  "blue",
  "blue",
  "item",
  "red",
  "blue",
  "luck",
  "blue",
  "blue",
  "red",
  "blue",
  "item",
  "blue",
  "luck",
];
const WALK: SpaceType[] = ["blue", "red", "blue", "item"];
const FORK_FROM = 6;
const FORK_TO = 18;
const RX = 6.2;
const RZ = 9;

const round = (n: number) => Math.round(n * 100) / 100;

function ringPos(i: number): [number, number] {
  const a = Math.PI / 2 + (i / RING.length) * Math.PI * 2;
  return [round(Math.cos(a) * RX), round(Math.sin(a) * RZ)];
}

/** Ponto um pouco para fora do anel, onde a construção fica, ao lado da casa da frente. */
function beside([x, z]: [number, number], out: number): [number, number] {
  const len = Math.hypot(x, z) || 1;
  return [round(x + (x / len) * out), round(z + (z / len) * out)];
}

function build(): BoardData {
  const spaces: SpaceData[] = RING.map((type, i) => ({
    id: i,
    type,
    next: [(i + 1) % RING.length],
    pos: ringPos(i),
  }));
  const first = RING.length;
  const [ax, az] = ringPos(FORK_FROM);
  const [bx, bz] = ringPos(FORK_TO);
  WALK.forEach((type, k) => {
    const t = (k + 1) / (WALK.length + 1);
    // Passarela reta pelo meio, com uma curvinha para passar ao lado do Farol.
    const bend = Math.sin(t * Math.PI) * 1.3;
    spaces.push({
      id: first + k,
      type,
      next: [k === WALK.length - 1 ? FORK_TO : first + k + 1],
      pos: [round(ax + (bx - ax) * t), round(az + (bz - az) * t + bend)],
      path: "bridge",
    });
  });
  spaces[FORK_FROM]!.next = [FORK_FROM + 1, first];
  spaces[FORK_FROM + 1]!.branchLabelKey = "board.vila.branch.vila";
  spaces[first]!.branchLabelKey = "board.vila.branch.farol";

  const casinha = (id: string, lot: number): BuildingDef => ({
    id,
    kind: "casinha",
    nameKey: "building.casinha.name",
    stars: 1,
    minPrice: 6,
    lotSpaceId: lot,
    pos: beside(spaces[lot]!.pos, 1.5),
  });
  const buildings: BuildingDef[] = [
    casinha("casinha_1", 3),
    casinha("casinha_2", 9),
    casinha("casinha_3", 15),
    casinha("casinha_4", 21),
    {
      id: "arvore_sul",
      kind: "casa_arvore",
      nameKey: "building.casa_arvore.name",
      stars: 2,
      minPrice: 12,
      lotSpaceId: 1,
      pos: beside(spaces[1]!.pos, 1.8),
    },
    {
      id: "arvore_norte",
      kind: "casa_arvore",
      nameKey: "building.casa_arvore.name",
      stars: 2,
      minPrice: 12,
      lotSpaceId: 12,
      pos: beside(spaces[12]!.pos, 1.8),
    },
    {
      id: "farol",
      kind: "farol",
      nameKey: "building.farol.name",
      stars: 3,
      minPrice: 18,
      lotSpaceId: first + 1,
      pos: [0, -1.6],
    },
  ];
  return {
    id: "vila",
    nameKey: "board.vila.name",
    descKey: "board.vila.desc",
    rules: "casinhas",
    spaces,
    startId: 0,
    starCandidates: [],
    buildings,
  };
}

export const VILA: BoardData = build();
