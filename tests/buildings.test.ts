import { describe, expect, it } from "vitest";
import { BOARDS } from "../src/content/boards";
import { VILA } from "../src/content/boards/vila";
import { ENABLED_MINIGAMES } from "../src/content/minigames";
import { createMatch } from "../src/core/match";
import { space } from "../src/core/rules/board";
import {
  bidOffer,
  buildingAtLot,
  deposit,
  nextBuildingOnPath,
  ownedStars,
  totalStars,
} from "../src/core/rules/buildings";
import { finalWinner } from "../src/core/rules/round";
import type { RuleCtx } from "../src/core/types";

function ctx(): RuleCtx {
  const { match, rng } = createMatch({
    seed: 5,
    characters: ["coelho", "gato"],
    board: VILA,
    minigames: ENABLED_MINIGAMES,
  });
  return { match, rng, board: VILA };
}

describe("mapas", () => {
  for (const board of BOARDS) {
    it(`${board.id}: toda casa tem saída e todas são alcançáveis`, () => {
      const seen = new Set<number>();
      const stack = [board.startId];
      while (stack.length) {
        const id = stack.pop()!;
        if (seen.has(id)) continue;
        seen.add(id);
        for (const n of space(board, id).next) stack.push(n);
      }
      expect(seen.size).toBe(board.spaces.length);
    });
  }

  it("Vila: 7 construções (4×1, 2×2, 1×3 estrelas), cada uma numa casa diferente", () => {
    expect(VILA.buildings.map((b) => b.stars).sort()).toEqual([1, 1, 1, 1, 2, 2, 3]);
    expect(new Set(VILA.buildings.map((b) => b.lotSpaceId)).size).toBe(7);
    for (const b of VILA.buildings) expect(VILA.spaces[b.lotSpaceId]).toBeDefined();
  });

  it("Vila: o Farol só é alcançado pela passarela", () => {
    const farol = VILA.buildings.find((b) => b.kind === "farol")!;
    expect(VILA.spaces[farol.lotSpaceId]!.path).toBe("bridge");
  });

  it("Vila: nenhuma construção fica a menos de 5 casas do começo, nos dois sentidos", () => {
    const n = 28;
    for (const b of VILA.buildings) {
      if (b.lotSpaceId >= n) continue;
      expect(Math.min(b.lotSpaceId, n - b.lotSpaceId)).toBeGreaterThanOrEqual(5);
    }
  });

  it("Vila: as Casas na Árvore ficam nos dois cantos do lado oposto ao começo", () => {
    const start = VILA.spaces[VILA.startId]!.pos;
    for (const b of VILA.buildings.filter((x) => x.kind === "casa_arvore")) {
      expect(Math.sign(b.pos[1])).toBe(-Math.sign(start[1]));
      expect(Math.abs(b.pos[0])).toBeGreaterThan(5);
    }
  });

  it("Vila não usa a estrela que muda de lugar", () => {
    expect(ctx().match.starSpaceId).toBe(-1);
  });
});

describe("construções", () => {
  it("compra pelo preço mínimo e leva as estrelas", () => {
    const c = ctx();
    const p = c.match.players[0];
    p.coins = 20;
    const offer = bidOffer(c, 0, "arvore_dir");
    expect(offer).toEqual({ kind: "buy", minimum: 12, maximum: 20, affordable: true });
    expect(deposit(c, 0, "arvore_dir", 12)).toMatchObject({ kind: "buy", previousOwner: null, stars: 2 });
    expect(p.coins).toBe(8);
    expect(ownedStars(c.match, 0)).toBe(2);
    expect(totalStars(c.match, 0)).toBe(2);
  });

  it("rival toma depositando mais que o dono; o dono perde as estrelas e não recebe as moedas", () => {
    const c = ctx();
    const [a, b] = c.match.players;
    a.coins = 30;
    b.coins = 30;
    deposit(c, 0, "farol", 18);
    expect(() => deposit(c, 1, "farol", 18)).toThrow();
    expect(bidOffer(c, 1, "farol").minimum).toBe(19);
    expect(deposit(c, 1, "farol", 19)).toMatchObject({ kind: "take", previousOwner: 0, stars: 3 });
    expect(totalStars(c.match, 0)).toBe(0);
    expect(totalStars(c.match, 1)).toBe(3);
    expect(a.coins).toBe(12);
    expect(b.coins).toBe(11);
  });

  it("dono reforça o depósito e fica mais caro de tomar", () => {
    const c = ctx();
    const [a, b] = c.match.players;
    a.coins = 30;
    b.coins = 30;
    deposit(c, 0, "casinha_1", 6);
    expect(bidOffer(c, 0, "casinha_1").kind).toBe("reinforce");
    deposit(c, 0, "casinha_1", 5);
    expect(c.match.buildings.casinha_1!.value).toBe(11);
    expect(bidOffer(c, 1, "casinha_1").minimum).toBe(12);
  });

  it("sem moedas para o mínimo, não há opção", () => {
    const c = ctx();
    c.match.players[0].coins = 5;
    expect(bidOffer(c, 0, "casinha_1").affordable).toBe(false);
  });

  it("o depósito pode ser qualquer valor entre o mínimo e as moedas do jogador", () => {
    const c = ctx();
    c.match.players[0].coins = 15;
    expect(deposit(c, 0, "casinha_1", 9)).toMatchObject({ kind: "buy", value: 9 });
    expect(c.match.players[0].coins).toBe(6);
    expect(() => deposit(c, 1, "casinha_1", 9)).toThrow();
  });

  it("estrelas das construções decidem o vencedor", () => {
    const c = ctx();
    const [a, b] = c.match.players;
    a.coins = 40;
    a.stars = 1;
    b.coins = 40;
    deposit(c, 1, "arvore_esq", 12);
    expect(finalWinner(c)).toBe(1);
  });

  it("na bifurcação, cada caminho mostra a próxima construção", () => {
    const fork = VILA.spaces.find((s) => s.next.length > 1)!;
    const [vila, ponte] = fork.next.map((n) => nextBuildingOnPath(VILA, n));
    expect(vila!.building.id).toBe("casinha_2");
    expect(ponte!.building.kind).toBe("farol");
    expect(buildingAtLot(VILA, ponte!.building.lotSpaceId)!.id).toBe("farol");
  });
});
