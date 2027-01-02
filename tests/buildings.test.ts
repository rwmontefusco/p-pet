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

  it("Vila: a Tigela Dourada só é alcançada pela Escadaria, no platô do meio", () => {
    const tigela = VILA.buildings.find((b) => b.kind === "tigela")!;
    const fork = VILA.spaces.find((s) => s.next.length > 1)!;
    const escadaria = fork.next[1]!;
    const loop = new Set<number>();
    for (let id = VILA.startId; !loop.has(id); id = VILA.spaces[id]!.next[0]!) loop.add(id);
    expect(loop.has(tigela.lotSpaceId)).toBe(false);
    expect(nextBuildingOnPath(VILA, escadaria)!.building.id).toBe("tigela");
    expect(VILA.spaces[tigela.lotSpaceId]!.h).toBeGreaterThan(0);
  });

  it("Vila: toda casa tem saída, toda saída existe e o atalho volta para a volta principal", () => {
    const ids = new Set(VILA.spaces.map((s) => s.id));
    VILA.spaces.forEach((s, i) => {
      expect(s.id).toBe(i);
      expect(s.next.length).toBeGreaterThan(0);
      for (const n of s.next) expect(ids.has(n)).toBe(true);
    });
    // De qualquer casa, andando sempre pelo primeiro caminho, volta-se à largada.
    for (const s of VILA.spaces) {
      let id = s.id;
      let steps = 0;
      while (id !== VILA.startId && steps < 100) {
        id = VILA.spaces[id]!.next[0]!;
        steps++;
      }
      expect(id).toBe(VILA.startId);
    }
    expect(VILA.spaces.filter((s) => s.next.length > 1)).toHaveLength(1);
  });

  it("Vila: casas vizinhas não se encostam e os platôs têm as alturas dos níveis", () => {
    for (const a of VILA.spaces)
      for (const b of VILA.spaces)
        if (a.id < b.id) expect(Math.hypot(a.pos[0] - b.pos[0], a.pos[1] - b.pos[1])).toBeGreaterThan(1.25);
    expect(new Set(VILA.spaces.map((s) => s.h ?? 0))).toEqual(new Set([0, 0.9, 1.8]));
    expect(new Set(VILA.scenery!.plateaus.map((p) => p.h))).toEqual(new Set([0.9, 1.8]));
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
    const offer = bidOffer(c, 0, "torre_oeste");
    expect(offer).toEqual({ kind: "buy", minimum: 12, amounts: [12, 17] });
    expect(deposit(c, 0, "torre_oeste", 12)).toMatchObject({ kind: "buy", previousOwner: null, stars: 2 });
    expect(p.coins).toBe(8);
    expect(ownedStars(c.match, 0)).toBe(2);
    expect(totalStars(c.match, 0)).toBe(2);
  });

  it("rival toma depositando mais que o dono; o dono perde as estrelas e não recebe as moedas", () => {
    const c = ctx();
    const [a, b] = c.match.players;
    a.coins = 30;
    b.coins = 30;
    deposit(c, 0, "tigela", 18);
    expect(() => deposit(c, 1, "tigela", 18)).toThrow();
    expect(bidOffer(c, 1, "tigela").minimum).toBe(19);
    expect(deposit(c, 1, "tigela", 19)).toMatchObject({ kind: "take", previousOwner: 0, stars: 3 });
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
    expect(bidOffer(c, 0, "casinha_1").amounts).toEqual([]);
  });

  it("estrelas das construções decidem o vencedor", () => {
    const c = ctx();
    const [a, b] = c.match.players;
    a.coins = 40;
    a.stars = 1;
    b.coins = 40;
    deposit(c, 1, "torre_leste", 12);
    expect(finalWinner(c)).toBe(1);
  });

  it("na bifurcação, cada caminho mostra a próxima construção", () => {
    const fork = VILA.spaces.find((s) => s.next.length > 1)!;
    const [alto, escadaria] = fork.next.map((n) => nextBuildingOnPath(VILA, n));
    expect(alto!.building.id).toBe("casinha_2");
    expect(escadaria!.building.kind).toBe("tigela");
    expect(buildingAtLot(VILA, escadaria!.building.lotSpaceId)!.id).toBe("tigela");
  });
});
