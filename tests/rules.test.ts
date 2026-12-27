import { describe, expect, it } from "vitest";
import { BALANCE } from "../src/content/balance";
import { ILHA } from "../src/content/boards/ilha";
import { ENABLED_MINIGAMES, MINIGAMES } from "../src/content/minigames";
import { createMatch, resumeCtx, syncRng } from "../src/core/match";
import {
  buyStar,
  canBuyStar,
  forkOptions,
  landOn,
  rollDice,
  shopOffer,
  space,
  step,
  stepsBetween,
  useItem,
} from "../src/core/rules/board";
import { addCoins, grantItem } from "../src/core/rules/economy";
import {
  applyMinigameResult,
  awardBonusStars,
  drawMinigame,
  endRound,
  endTurn,
  finalWinner,
} from "../src/core/rules/round";
import type { RuleCtx } from "../src/core/types";
import { ptBR } from "../src/i18n/pt-BR";

function ctx(seed = 42): RuleCtx {
  const { match, rng } = createMatch({
    seed,
    characters: ["coelho", "gato"],
    board: ILHA,
    minigames: ENABLED_MINIGAMES,
  });
  return { match, rng, board: ILHA };
}

describe("tabuleiro Ilha", () => {
  it("toda casa tem saída válida e todas são alcançáveis a partir do início", () => {
    const seen = new Set<number>();
    const stack = [ILHA.startId];
    while (stack.length) {
      const id = stack.pop()!;
      if (seen.has(id)) continue;
      seen.add(id);
      const s = space(ILHA, id);
      expect(s.next.length).toBeGreaterThan(0);
      for (const n of s.next) {
        expect(ILHA.spaces[n]).toBeDefined();
        stack.push(n);
      }
    }
    expect(seen.size).toBe(ILHA.spaces.length);
  });

  it("tem entre 24 e 30 casas e uma bifurcação, como no GDD", () => {
    expect(ILHA.spaces.length).toBeGreaterThanOrEqual(24);
    expect(ILHA.spaces.length).toBeLessThanOrEqual(30);
    expect(ILHA.spaces.filter((s) => s.next.length > 1)).toHaveLength(1);
  });
});

describe("movimento e estrela", () => {
  it("bifurcação exige escolha e respeita o caminho escolhido", () => {
    const c = ctx();
    c.match.players[0].spaceId = 6;
    expect(() => step(c, 0)).toThrow();
    expect(step(c, 0, 24)).toBe(24);
  });

  it("na bifurcação, cada caminho diz quantas casas faltam até a estrela", () => {
    const c = ctx();
    c.match.starSpaceId = 12;
    expect(forkOptions(c, 6)).toEqual([
      { spaceId: 7, toStar: 6 },
      { spaceId: 24, toStar: 4 },
    ]);
    c.match.starSpaceId = 8;
    expect(forkOptions(c, 6)).toEqual([
      { spaceId: 7, toStar: 2 },
      { spaceId: 24, toStar: 4 + 20 },
    ]);
    expect(stepsBetween(ILHA, 5, 5)).toBe(0);
  });

  it("compra a estrela por 20 e a muda de lugar", () => {
    const c = ctx();
    const p = c.match.players[0];
    p.spaceId = c.match.starSpaceId;
    p.coins = 25;
    expect(canBuyStar(c, 0)).toBe(true);
    const before = c.match.starSpaceId;
    buyStar(c, 0);
    expect(p.stars).toBe(1);
    expect(p.coins).toBe(5);
    expect(c.match.starSpaceId).not.toBe(before);
    expect(ILHA.starCandidates).toContain(c.match.starSpaceId);
  });

  it("não compra sem moedas", () => {
    const c = ctx();
    const p = c.match.players[0];
    p.spaceId = c.match.starSpaceId;
    p.coins = BALANCE.starPrice - 1;
    expect(canBuyStar(c, 0)).toBe(false);
  });

  it("dado é um d10: vai de 1 a 10 e sai de tudo", () => {
    const c = ctx();
    const seen = new Set<number>();
    for (let i = 0; i < 500; i++) {
      const [v] = rollDice(c, 1);
      expect(v).toBeGreaterThanOrEqual(1);
      expect(v).toBeLessThanOrEqual(10);
      seen.add(v!);
    }
    expect(seen.size).toBe(10);
  });
});

describe("casas", () => {
  it("azul +3, vermelha -3 sem ficar negativo", () => {
    const c = ctx();
    const p = c.match.players[0];
    p.spaceId = 1;
    expect(landOn(c, 0)).toMatchObject({ type: "blue", coins: 3 });
    p.coins = 1;
    p.spaceId = 4;
    expect(landOn(c, 0)).toMatchObject({ type: "red", coins: -1 });
    expect(p.coins).toBe(0);
  });

  it("item com inventário cheio vira moedas", () => {
    const c = ctx();
    const p = c.match.players[0];
    grantItem(p, "dado_duplo");
    grantItem(p, "dado_duplo");
    p.spaceId = 3;
    expect(landOn(c, 0)).toMatchObject({ type: "item", item: null, coins: 5 });
  });

  it("sorte conta para o bônus Sortudo", () => {
    const c = ctx();
    c.match.players[1].spaceId = 6;
    landOn(c, 1);
    expect(c.match.players[1].luckHits).toBe(1);
  });
});

describe("itens", () => {
  it("Troca-Troca troca as casas, Ímã puxa até 5 moedas, Dado Duplo dá 2 dados", () => {
    const c = ctx();
    const [a, b] = c.match.players;
    a.items = ["troca_troca", "ima"];
    a.spaceId = 3;
    b.spaceId = 17;
    expect(useItem(c, 0, "troca_troca")).toMatchObject({ swapped: true, diceCount: 1 });
    expect([a.spaceId, b.spaceId]).toEqual([17, 3]);
    b.coins = 3;
    a.coins = 10;
    expect(useItem(c, 0, "ima").stolen).toBe(3);
    expect([a.coins, b.coins]).toEqual([13, 0]);
    a.items = ["dado_duplo"];
    expect(useItem(c, 0, "dado_duplo").diceCount).toBe(2);
    expect(a.items).toHaveLength(0);
  });

  it("Escudo anula a próxima casa vermelha e some", () => {
    const c = ctx();
    const p = c.match.players[0];
    p.items = ["escudo"];
    useItem(c, 0, "escudo");
    p.spaceId = 4;
    p.coins = 10;
    expect(landOn(c, 0)).toMatchObject({ type: "red", coins: 0, shielded: true });
    expect(p.shield).toBe(false);
    expect(landOn(c, 0)).toMatchObject({ type: "red", coins: -3, shielded: false });
  });

  it("Escudo anula a penalidade do mini-game", () => {
    const c = ctx();
    const loser = c.match.players[1];
    loser.shield = true;
    loser.coins = 10;
    expect(applyMinigameResult(c, { winner: 0, seconds: 5, hitCap: false })).toMatchObject({
      loserCoins: 0,
      shielded: true,
    });
    expect(loser.coins).toBe(10);
  });

  it("loja não oferece nada com inventário cheio", () => {
    const c = ctx();
    const p = c.match.players[0];
    p.coins = 50;
    expect(shopOffer(c, 0).length).toBe(4);
    p.items = ["escudo", "ima"];
    expect(shopOffer(c, 0)).toEqual([]);
  });
});

describe("mini-game e fim de partida", () => {
  it("saco não repete até esvaziar", () => {
    const c = ctx();
    const all = MINIGAMES.map((m) => m.id);
    c.match.minigameBag = [...all];
    const drawn = all.map(() => drawMinigame(c, all));
    expect(new Set(drawn).size).toBe(all.length);
  });

  it("vencedor +10 e item, perdedor -3, empate +3 cada", () => {
    const c = ctx();
    const r = applyMinigameResult(c, { winner: 1, seconds: 10, hitCap: false });
    expect(r).toMatchObject({ kind: "win", winner: 1, winnerCoins: 10, loserCoins: -3 });
    expect(c.match.players[1].items).toHaveLength(1);
    const tie = applyMinigameResult(c, { winner: -1, seconds: 90, hitCap: true });
    expect(tie).toEqual({ kind: "tie", coins: [3, 3] });
  });

  it("bônus empatado vai para os dois, e moedas desempatam no fim", () => {
    const c = ctx();
    const [a, b] = c.match.players;
    a.minigameWins = 2;
    b.minigameWins = 2;
    a.luckHits = 3;
    b.luckHits = 1;
    const awards = awardBonusStars(c);
    expect(awards[0]!.to).toEqual([0, 1]);
    expect(awards[1]!.to).toEqual([0]);
    b.stars = a.stars;
    addCoins(b, 100);
    expect(finalWinner(c)).toBe(1);
  });

  it("partida termina na rodada 5", () => {
    const c = ctx();
    let rounds = 0;
    for (;;) {
      if (endTurn(c).roundOver) {
        rounds++;
        if (endRound(c).matchOver) break;
      }
    }
    expect(rounds).toBe(5);
    expect(c.match.round).toBe(5);
  });

  it("snapshot + resume continua a mesma sequência do RNG", () => {
    const c = ctx(7);
    rollDice(c, 1);
    syncRng(c);
    const copy = resumeCtx(structuredClone(c.match), ILHA);
    expect(rollDice(copy, 2)).toEqual(rollDice(c, 2));
  });
});

describe("i18n", () => {
  it("toda chave de nome usada no conteúdo existe", () => {
    const keys = [ILHA.nameKey, ...MINIGAMES.flatMap((m) => [m.nameKey, m.instructionKey])];
    for (const k of keys) expect(ptBR).toHaveProperty(k);
  });
});
