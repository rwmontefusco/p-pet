// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { ENABLED_MINIGAMES, MINIGAMES } from "../src/content/minigames";
import { createRng } from "../src/core/rng";
import { ptBR } from "../src/i18n/pt-BR";
import { isImplemented, runMinigame } from "../src/minigames/registry";

/** Contexto 2D falso: aceita qualquer chamada. Basta para rodar a lógica do mini-game sem navegador. */
function fakeCanvas(): HTMLCanvasElement {
  const c = document.createElement("canvas");
  const noop = new Proxy(
    {},
    {
      get: (_, k) => (k === "measureText" ? () => ({ width: 10 }) : () => undefined),
      set: () => true,
    },
  );
  c.getContext = (() => noop) as never;
  c.getBoundingClientRect = () => ({ width: 390, height: 844, left: 0, top: 0 }) as DOMRect;
  return c;
}

describe("todos os mini-games", () => {
  it("cada mini-game ligado tem implementação e textos", () => {
    expect(ENABLED_MINIGAMES).toHaveLength(17);
    for (const m of MINIGAMES) {
      expect(isImplemented(m.id)).toBe(true);
      expect(ptBR).toHaveProperty(m.nameKey);
      expect(ptBR).toHaveProperty(m.instructionKey);
    }
  });

  for (const id of ENABLED_MINIGAMES) {
    it(`${id} termina sozinho no modo auto, com vários seeds`, async () => {
      for (const seed of [1, 2, 3]) {
        const r = await runMinigame(id, {
          canvas: fakeCanvas(),
          characters: ["coelho", "gato"],
          rng: createRng(seed),
          auto: true,
          speed: 60,
        });
        expect([-1, 0, 1]).toContain(r.winner);
        expect(r.seconds).toBeLessThanOrEqual(91);
      }
    }, 60000);
  }
});
