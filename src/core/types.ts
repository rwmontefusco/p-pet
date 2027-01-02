/**
 * Tipos do domínio. Nada aqui conhece DOM, Three.js ou canvas:
 * é o que deixa as regras testáveis no Node e fáceis de um agente mexer sem quebrar a tela.
 */
import type { Rng } from "./rng";

export type PlayerIndex = 0 | 1;
export const PLAYERS: readonly PlayerIndex[] = [0, 1];

export type SpaceType = "blue" | "red" | "item" | "luck" | "shop" | "start";

export interface SpaceData {
  id: number;
  type: SpaceType;
  /** Próximas casas. Mais de uma = bifurcação, o jogador escolhe. */
  next: number[];
  /** Posição no tabuleiro 3D (x, z). O y é calculado pelo terreno. */
  pos: [number, number];
  /** Rótulo da escolha quando esta casa é destino de uma bifurcação. */
  branchLabelKey?: string;
  /** Visual do caminho que sai desta casa (só cenário, não muda regra). */
  path?: "sand" | "bridge";
  /** Altura do chão desta casa, para mapas com platôs (só cenário). Sem valor = 0. */
  h?: number;
}

/** Regra da partida. classic: a estrela que muda de lugar. casinhas: construções que guardam estrelas. */
export type RuleSetId = "classic" | "casinhas";

export type BuildingKind = "casinha" | "torre_arranhar" | "tigela";

/** Bicho dono do estilo de uma casinha: muda só o desenho. */
export type CasinhaStyle = "cao" | "gato" | "coelho" | "tartaruga";

export interface BuildingDef {
  id: string;
  kind: BuildingKind;
  nameKey: string;
  /** Estrelas que o dono leva. */
  stars: number;
  /** Depósito mínimo para a primeira compra. */
  minPrice: number;
  /** Casa do caminho que dá a oferta ao passar ou parar nela. */
  lotSpaceId: number;
  /** Onde a construção fica no tabuleiro (x, z). A altura é a da casa da frente. */
  pos: [number, number];
  /** Desenho da casinha (só cenário). */
  style?: CasinhaStyle;
  /** Giro da construção em radianos, para a porta olhar para o caminho (só cenário). */
  rot?: number;
}

/** Enfeites do cenário da vila. Não mudam regra nenhuma. */
export type PropKind =
  | "arvore"
  | "arbusto"
  | "osso"
  | "osso_gigante"
  | "racao"
  | "agua"
  | "bebedouro"
  | "novelo"
  | "bolinha"
  | "arranhador"
  | "hidrante"
  | "caminha"
  | "peixe"
  | "cenoura"
  | "alface"
  | "pegadas"
  | "cerca"
  | "parquinho"
  | "placa";

export interface PropDef {
  kind: PropKind;
  pos: [number, number];
  /** Altura do chão onde o enfeite fica. Sem valor = 0. */
  h?: number;
  rot?: number;
  scale?: number;
  /** Cor, quando o enfeite aceita uma (novelo, bolinha, caminha). */
  color?: string;
  /** Comprimento, para cercas e fileiras de horta. */
  len?: number;
}

/** Cenário de um mapa: terreno, rio e enfeites. Só a cena 3D lê. */
export interface BoardScenery {
  theme: "ilha" | "vila";
  /** Platôs: contorno (x, z) em volta, fechado, e a altura do topo. */
  plateaus: { outline: [number, number][]; h: number }[];
  /** Rio: linha do meio (x, z) e largura. */
  river?: { points: [number, number][]; width: number };
  props: PropDef[];
}

export interface BoardData {
  id: string;
  nameKey: string;
  descKey: string;
  rules: RuleSetId;
  spaces: SpaceData[];
  startId: number;
  /** Só na regra classic. */
  starCandidates: number[];
  /** Só na regra casinhas. */
  buildings: BuildingDef[];
  /** Terreno e enfeites. Sem valor = a ilha de sempre, com mar e lagoa. */
  scenery?: BoardScenery;
}

export interface BuildingState {
  owner: PlayerIndex | null;
  /** Moedas depositadas pelo dono atual. Para tomar, o rival precisa depositar mais que isso. */
  value: number;
  stars: number;
}

export type CharacterId = "coelho" | "tartaruga" | "gato" | "cachorro";

export interface CharacterDef {
  id: CharacterId;
  nameKey: string;
  /** Cor principal do placeholder. */
  color: string;
  /** Caminho do .glb gerado pelo Meshy, relativo a public/. Vazio = placeholder de primitivas. */
  model?: string;
}

export type ItemId = "dado_duplo" | "troca_troca" | "ima" | "escudo";

export interface ItemDef {
  id: ItemId;
  nameKey: string;
  price: number;
  /** Item fora do sorteio e da loja enquanto estiver desligado. */
  enabled: boolean;
  /** Frase curta do efeito, mostrada quando o item é usado. */
  effectKey: string;
}

export interface PlayerState {
  index: PlayerIndex;
  character: CharacterId;
  coins: number;
  stars: number;
  items: ItemId[];
  spaceId: number;
  minigameWins: number;
  luckHits: number;
  /** Escudo de Pelúcia ativo: anula a próxima casa vermelha ou penalidade. */
  shield: boolean;
  /** Bônus calculados no fim da partida. */
  bonus: BonusId[];
}

export type BonusId = "rei_minigames" | "sortudo";

export interface MatchState {
  matchId: string;
  boardId: string;
  round: number;
  maxRounds: number;
  /** De quem é a vez dentro da rodada (P1 sempre começa). */
  turnPlayer: PlayerIndex;
  players: [PlayerState, PlayerState];
  /** -1 quando a regra não usa a estrela que muda de lugar. */
  starSpaceId: number;
  /** Donos e depósitos das construções (regra casinhas). */
  buildings: Record<string, BuildingState>;
  /** Mini-games ainda não sorteados neste ciclo (sem repetição até esvaziar). */
  minigameBag: string[];
  seed: number;
  rngState: number;
  finished: boolean;
}

/** Contexto que as regras recebem: estado + conteúdo + RNG. */
export interface RuleCtx {
  match: MatchState;
  board: BoardData;
  rng: Rng;
}

export interface MiniGameResult {
  /** -1 = empate. */
  winner: PlayerIndex | -1;
  seconds: number;
  hitCap: boolean;
  /** Saiu no meio (só no treino): não houve vencedor de verdade. */
  quit?: boolean;
}
