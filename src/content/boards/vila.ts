import type {
  BoardData,
  BoardScenery,
  BuildingDef,
  CasinhaStyle,
  PropDef,
  SpaceData,
  SpaceType,
} from "../../core/types";

/**
 * Vila dos Pets (id "vila"): uma vila em platôs, com casinhas de bicho, um riacho que sai de um
 * bebedouro gigante e a Tigela Dourada no platô do meio.
 * Regra "casinhas": quem passa pela casa da frente de uma construção pode depositar moedas e virar dono.
 * As estrelas da construção são do dono. O rival toma depositando mais do que o dono depositou.
 *
 * Níveis: prado (0), platôs do oeste, do leste e do meio (0,9) e o Alto (1,8). O caminho dá a volta
 * no sentido horário visto pelo jogador 1: prado, ponte do riacho, escada para o platô oeste,
 * escada para o Alto, escada para o platô leste e de volta ao prado.
 *
 *  - 4 Casinhas (1 estrela), uma de cada bicho: Cão, Coelho, Gato e Tartaruga
 *  - 2 Torres de Arranhar (2 estrelas), uma em cada platô do lado
 *  - 1 Tigela Dourada (3 estrelas) no platô do meio, só pela Escadaria
 *
 * Escadas e ponte não são dados: a cena desenha escada onde a altura muda e ponte onde o caminho
 * cruza o riacho.
 *
 * No Alto há uma bifurcação: seguir pelo Alto (Toca do Gato, Torre leste e Casa da Tartaruga)
 * ou descer a Escadaria até a Tigela e voltar ao prado pelo atalho.
 */

type Node = [type: SpaceType, x: number, z: number, h: number];

const LOW = 0;
const MID = 0.9;
const HIGH = 1.8;

/** A volta inteira, começando na largada. */
const LOOP: Node[] = [
  ["start", 1.2, 8.3, LOW],
  ["blue", -0.4, 8.6, LOW], // daqui a ponte cruza o riacho
  ["item", -3.0, 8.1, LOW],
  ["blue", -4.5, 7.3, LOW], // Casinha do Cão
  ["red", -5.8, 6.1, LOW],
  ["luck", -6.4, 4.7, LOW], // escada para o platô oeste
  ["blue", -6.2, 2.9, MID],
  ["shop", -5.3, 1.6, MID],
  ["blue", -6.1, 0.2, MID], // Torre de Arranhar oeste
  ["red", -5.4, -1.2, MID],
  ["blue", -6.2, -2.7, MID], // escada para o Alto
  ["item", -6.0, -5.6, HIGH],
  ["blue", -4.7, -6.8, HIGH], // Casinha do Coelho
  ["red", -3.2, -7.3, HIGH],
  ["blue", -1.7, -6.9, HIGH],
  ["luck", -0.3, -6.3, HIGH], // bifurcação: Alto ou Escadaria
  ["blue", 1.1, -6.8, HIGH],
  ["item", 2.6, -7.4, HIGH], // Toca do Gato
  ["blue", 4.1, -7.1, HIGH],
  ["red", 5.4, -6.1, HIGH], // escada para o platô leste
  ["blue", 6.0, -2.9, MID],
  ["shop", 5.3, -1.5, MID],
  ["luck", 6.1, -0.1, MID], // Torre de Arranhar leste
  ["blue", 5.4, 1.3, MID],
  ["item", 6.1, 2.8, MID], // escada para o prado
  ["blue", 5.6, 5.5, LOW],
  ["red", 4.3, 7.0, LOW], // Casa da Tartaruga
  ["blue", 2.8, 8.0, LOW],
];

/** Escadaria do Alto até a Tigela Dourada, e o atalho de volta ao prado. */
const SHORTCUT: Node[] = [
  ["blue", 0.1, -2.9, MID],
  ["red", -0.7, -1.2, MID], // Tigela Dourada
  ["item", 0.3, 0.6, MID],
  ["blue", 1.1, 3.6, LOW],
  ["luck", 1.8, 5.6, LOW],
];

const FORK_FROM = 15;
const REJOIN = 27;
const SHORT = LOOP.length;

function spaces(): SpaceData[] {
  const out: SpaceData[] = LOOP.map(([type, x, z, h], i) => ({
    id: i,
    type,
    next: [(i + 1) % LOOP.length],
    pos: [x, z],
    h,
  }));
  SHORTCUT.forEach(([type, x, z, h], k) => {
    out.push({
      id: SHORT + k,
      type,
      next: [k === SHORTCUT.length - 1 ? REJOIN : SHORT + k + 1],
      pos: [x, z],
      h,
    });
  });
  out[FORK_FROM]!.next = [FORK_FROM + 1, SHORT];
  out[FORK_FROM + 1]!.branchLabelKey = "board.vila.branch.alto";
  out[SHORT]!.branchLabelKey = "board.vila.branch.escadaria";
  return out;
}

const casinha = (
  id: string,
  style: CasinhaStyle,
  lot: number,
  pos: [number, number],
  rot: number,
): BuildingDef => ({
  id,
  kind: "casinha",
  nameKey: `building.casinha_${style}.name`,
  stars: 1,
  minPrice: 6,
  lotSpaceId: lot,
  pos,
  style,
  rot,
});

const BUILDINGS: BuildingDef[] = [
  casinha("casinha_1", "cao", 3, [-4.3, 5.6], Math.PI),
  casinha("casinha_2", "gato", 17, [2.5, -8.9], 0),
  casinha("casinha_3", "tartaruga", 26, [5.4, 8.5], -0.6),
  casinha("casinha_4", "coelho", 12, [-5.0, -8.4], 0.2),
  {
    id: "torre_oeste",
    kind: "torre_arranhar",
    nameKey: "building.torre_arranhar.name",
    stars: 2,
    minPrice: 12,
    lotSpaceId: 8,
    pos: [-7.2, 1.1],
    rot: Math.PI / 2,
  },
  {
    id: "torre_leste",
    kind: "torre_arranhar",
    nameKey: "building.torre_arranhar.name",
    stars: 2,
    minPrice: 12,
    lotSpaceId: 22,
    pos: [7.2, 0.8],
    rot: -Math.PI / 2,
  },
  {
    id: "tigela",
    kind: "tigela",
    nameKey: "building.tigela.name",
    stars: 3,
    minPrice: 18,
    lotSpaceId: SHORT + 1,
    pos: [1.6, -1.2],
  },
];

/** Contornos dos platôs, desenhados em volta dos caminhos de cada nível. */
const PLATEAUS: BoardScenery["plateaus"] = [
  {
    h: HIGH,
    outline: [
      [-7.8, -5.1],
      [-5.2, -4.8],
      [-2.4, -5.3],
      [0.4, -4.9],
      [3.2, -5.4],
      [5.6, -5.0],
      [7.4, -5.6],
      [7.9, -8.2],
      [6.2, -9.9],
      [2.4, -10.3],
      [-1.6, -9.9],
      [-5.6, -10.2],
      [-7.9, -8.8],
    ],
  },
  {
    h: MID,
    outline: [
      [-8.2, -4.0],
      [-4.5, -3.9],
      [-4.2, -1.2],
      [-4.5, 1.6],
      [-4.7, 3.7],
      [-6.9, 3.9],
      [-8.3, 2.0],
      [-8.4, -1.6],
    ],
  },
  {
    h: MID,
    outline: [
      [4.3, -3.6],
      [8.3, -3.8],
      [8.5, -0.6],
      [8.3, 2.6],
      [7.2, 4.4],
      [4.4, 4.2],
      [4.1, 1.4],
      [4.4, -1.4],
    ],
  },
  {
    h: MID,
    outline: [
      [-1.9, -3.4],
      [1.2, -3.8],
      [3.3, -2.6],
      [3.6, -0.2],
      [2.5, 1.5],
      [0.2, 1.9],
      [-1.9, 1.0],
      [-2.4, -1.2],
    ],
  },
];

/** Riacho que nasce no bebedouro gigante, passa entre os platôs e cruza o prado sob a ponte. */
const RIVER: BoardScenery["river"] = {
  width: 1.3,
  points: [
    [-3.3, -4.2],
    [-3.3, -2.0],
    [-3.2, 0.6],
    [-2.9, 3.0],
    [-2.3, 5.4],
    [-1.8, 7.6],
    [-1.5, 10.2],
    [-1.3, 12.5],
  ],
};

const PROPS: PropDef[] = [
  // Riacho e praça do meio
  { kind: "bebedouro", pos: [-3.3, -4.5], rot: 0.15 },
  { kind: "osso_gigante", pos: [-1.4, 0.2], h: MID, rot: 0.6 },
  { kind: "placa", pos: [-0.9, -3.6], h: MID, rot: 0.3 },
  // Prado da frente
  { kind: "parquinho", pos: [-0.2, 5.0] },
  { kind: "cenoura", pos: [-4.6, 9.4], len: 3.2, rot: 0.15 },
  { kind: "alface", pos: [-6.8, 8.2], len: 1.8, rot: 0.75 },
  { kind: "cenoura", pos: [3.6, 9.6], len: 2.6, rot: -0.15 },
  { kind: "alface", pos: [6.7, 7.7], len: 1.8, rot: -0.8 },
  { kind: "hidrante", pos: [0.3, 7.0] },
  { kind: "racao", pos: [-3.3, 5.6] },
  { kind: "agua", pos: [-5.3, 4.7] },
  { kind: "bolinha", pos: [3.2, 5.2], color: "#ff6b6b" },
  { kind: "bolinha", pos: [2.6, 4.2], color: "#ffd23f", scale: 0.8 },
  { kind: "pegadas", pos: [-1.0, 6.9], rot: 1.2 },
  { kind: "pegadas", pos: [3.3, 3.0], rot: -0.4 },
  { kind: "caminha", pos: [6.4, 6.3], color: "#7aa7ff", rot: 0.6 },
  { kind: "peixe", pos: [5.7, 9.2], rot: 0.4 },
  { kind: "osso", pos: [-2.9, 9.6], rot: 0.9 },
  { kind: "arvore", pos: [-7.6, 6.2], scale: 1.1 },
  { kind: "arvore", pos: [7.8, 5.6] },
  { kind: "arvore", pos: [-0.2, 10.6], scale: 0.9 },
  { kind: "arbusto", pos: [1.9, 10.2] },
  { kind: "arbusto", pos: [-4.0, 4.0] },
  { kind: "arbusto", pos: [3.9, 2.6] },
  { kind: "arvore", pos: [-3.8, 1.6], scale: 0.8 },
  { kind: "arvore", pos: [4.0, -3.8], scale: 0.85 },
  // Platô oeste (Torre oeste)
  { kind: "novelo", pos: [-7.5, -2.4], h: MID, color: "#ff7eb6" },
  { kind: "arranhador", pos: [-4.9, -3.2], h: MID, scale: 0.8 },
  { kind: "racao", pos: [-5.0, 3.0], h: MID },
  { kind: "arbusto", pos: [-7.6, 3.0], h: MID },
  { kind: "cerca", pos: [-4.8, 0.2], h: MID, len: 2.2, rot: Math.PI / 2 },
  // Platô leste (Torre leste)
  { kind: "novelo", pos: [7.5, -2.7], h: MID, color: "#8fd3ff" },
  { kind: "peixe", pos: [4.8, 3.4], h: MID, rot: -0.5 },
  { kind: "caminha", pos: [7.4, 3.2], h: MID, color: "#ff9f5a" },
  { kind: "cerca", pos: [4.7, -0.2], h: MID, len: 2.2, rot: Math.PI / 2 },
  // O Alto
  { kind: "osso", pos: [-1.0, -8.6], h: HIGH, rot: 0.3, scale: 1.4 },
  { kind: "racao", pos: [0.4, -8.2], h: HIGH },
  { kind: "agua", pos: [1.1, -9.1], h: HIGH },
  { kind: "cenoura", pos: [-6.6, -9.3], h: HIGH, len: 1.6, rot: 0.3 },
  { kind: "alface", pos: [-3.3, -9.3], h: HIGH, len: 1.4 },
  { kind: "arvore", pos: [-7.2, -7.1], h: HIGH, scale: 0.9 },
  { kind: "arvore", pos: [6.6, -8.5], h: HIGH },
  { kind: "arbusto", pos: [4.4, -9.2], h: HIGH },
  { kind: "bolinha", pos: [6.1, -7.6], h: HIGH, color: "#7be07b" },
  { kind: "cerca", pos: [-1.2, -5.5], h: HIGH, len: 2.0 },
  { kind: "pegadas", pos: [-2.4, -6.0], h: HIGH, rot: 0.2 },
];

export const VILA: BoardData = {
  id: "vila",
  nameKey: "board.vila.name",
  descKey: "board.vila.desc",
  rules: "casinhas",
  spaces: spaces(),
  startId: 0,
  starCandidates: [],
  buildings: BUILDINGS,
  scenery: { theme: "vila", plateaus: PLATEAUS, river: RIVER, props: PROPS },
};
