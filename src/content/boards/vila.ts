import type { BoardData, BuildingDef, SpaceData, SpaceType } from "../../core/types";

/**
 * Vila das Casinhas: um quarteirão retangular com uma passarela que atravessa o meio, por cima do
 * laguinho do Farol. Regra "casinhas": quem para ou passa pela casa da frente de uma construção pode
 * depositar moedas e virar dono. As estrelas são do dono. O rival toma depositando mais do que o dono.
 *
 *  - Começo no meio da rua de baixo. Nenhuma construção fica a menos de 5 casas dele.
 *  - 4 Casinhas de Bicho (1 estrela) nas ruas dos lados
 *  - 2 Casas na Árvore (2 estrelas), uma em cada canto de cima, do lado oposto ao começo
 *  - 1 Farol (3 estrelas) no centro, só pela passarela. Quem pega a passarela pula os dois cantos.
 */
const RING: SpaceType[] = [
  "start", // 0  meio da rua de baixo
  "blue",
  "item",
  "blue", // 3  canto de baixo à direita
  "red",
  "blue", // 5  Casinha
  "luck",
  "blue", // 7  bifurcação: segue a rua ou pega a passarela
  "red",
  "blue", // 9  Casinha
  "item",
  "blue", // 11 canto de cima à direita: Casa na Árvore
  "blue",
  "shop",
  "luck", // 14 meio da rua de cima
  "red",
  "blue",
  "blue", // 17 canto de cima à esquerda: Casa na Árvore
  "item",
  "blue", // 19 Casinha
  "red",
  "blue", // 21 onde a passarela chega
  "luck",
  "blue", // 23 Casinha
  "red",
  "blue", // 25 canto de baixo à esquerda
  "item",
  "blue",
];
const WALK: SpaceType[] = ["blue", "red", "blue", "item", "blue"];
const FORK_FROM = 7;
const FORK_TO = 21;
/** Meia largura e meia altura do quarteirão, e o raio dos cantos arredondados. */
const HX = 6;
const HZ = 8.6;
const CORNER = 1.6;

const round = (n: number) => Math.round(n * 100) / 100;

/**
 * Ponto a uma distância `d` do começo, andando pelo contorno do retângulo de cantos arredondados no
 * sentido em que o jogo anda: do meio da rua de baixo para a direita, sobe, volta pela de cima e desce.
 */
function perimeterPoint(d: number): [number, number] {
  const sx = HX - CORNER;
  const sz = HZ - CORNER;
  const arc = (Math.PI / 2) * CORNER;
  // Trechos em ordem: meio de baixo → canto, lado direito, canto, cima, canto, lado esquerdo, canto, volta.
  const segs: { len: number; at: (u: number) => [number, number] }[] = [
    { len: sx, at: (u) => [u * sx, HZ] },
    { len: arc, at: (u) => cornerAt(sx, sz, Math.PI / 2 - u * (Math.PI / 2)) },
    { len: 2 * sz, at: (u) => [HX, sz - u * 2 * sz] },
    { len: arc, at: (u) => cornerAt(sx, -sz, -u * (Math.PI / 2)) },
    { len: 2 * sx, at: (u) => [sx - u * 2 * sx, -HZ] },
    { len: arc, at: (u) => cornerAt(-sx, -sz, -Math.PI / 2 - u * (Math.PI / 2)) },
    { len: 2 * sz, at: (u) => [-HX, -sz + u * 2 * sz] },
    { len: arc, at: (u) => cornerAt(-sx, sz, Math.PI - u * (Math.PI / 2)) },
    { len: sx, at: (u) => [-sx + u * sx, HZ] },
  ];
  let left = d;
  for (const s of segs) {
    if (left <= s.len) return s.at(left / s.len);
    left -= s.len;
  }
  return [0, HZ];
}

function cornerAt(cx: number, cz: number, a: number): [number, number] {
  return [cx + Math.cos(a) * CORNER, cz + Math.sin(a) * CORNER];
}

const PERIMETER = 4 * (HX - CORNER) + 4 * (HZ - CORNER) + 2 * Math.PI * CORNER;

function ringPos(i: number): [number, number] {
  const [x, z] = perimeterPoint((i / RING.length) * PERIMETER);
  return [round(x), round(z)];
}

/** Ponto um pouco para fora da rua, onde a construção fica, ao lado da casa da frente. */
function outside([x, z]: [number, number], out: number): [number, number] {
  // Nos lados empurra só para o lado; nos cantos, na diagonal.
  const ox = Math.abs(x) > HX - CORNER - 0.01 ? Math.sign(x) : 0;
  const oz = Math.abs(z) > HZ - CORNER - 0.01 ? Math.sign(z) : 0;
  const len = Math.hypot(ox, oz) || 1;
  return [round(x + (ox / len) * out), round(z + (oz / len) * out)];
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
    // Passarela pelo meio, com uma curvinha para baixo para passar ao lado do Farol.
    const bend = Math.sin(t * Math.PI) * 0.9;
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
    pos: outside(spaces[lot]!.pos, 1.5),
  });
  const arvore = (id: string, lot: number): BuildingDef => ({
    id,
    kind: "casa_arvore",
    nameKey: "building.casa_arvore.name",
    stars: 2,
    minPrice: 12,
    lotSpaceId: lot,
    pos: outside(spaces[lot]!.pos, 1.7),
  });
  const farolLot = first + Math.floor(WALK.length / 2);
  const buildings: BuildingDef[] = [
    casinha("casinha_1", 5),
    casinha("casinha_2", 9),
    casinha("casinha_3", 19),
    casinha("casinha_4", 23),
    arvore("arvore_dir", 11),
    arvore("arvore_esq", 17),
    {
      id: "farol",
      kind: "farol",
      nameKey: "building.farol.name",
      stars: 3,
      minPrice: 18,
      lotSpaceId: farolLot,
      pos: [0, round(spaces[farolLot]!.pos[1] - 1.9)],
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
