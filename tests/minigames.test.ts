// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { ENABLED_MINIGAMES, MINIGAMES } from "../src/content/minigames";
import { createRng } from "../src/core/rng";
import { ptBR } from "../src/i18n/pt-BR";
import { isImplemented, runMinigame } from "../src/minigames/registry";

/** Contexto 2D falso: aceita qualquer chamada. Basta para rodar a lógica do mini-game sem navegador. */
function fakeCanvas(): HTMLCanvasElement {
  const c = document.createElement("canvas");
  // Qualquer método devolve o próprio contexto falso, assim gradientes (addColorStop) também passam.
  const noop: object = new Proxy(
    {},
    {
      get: (_, k) => (k === "measureText" ? () => ({ width: 10 }) : () => noop),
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

describe("treino: pausar e sair", () => {
  it("pausado o tempo não anda, e sair devolve quit sem vencedor", async () => {
    const controls: import("../src/minigames/_base/MiniGame").MiniGameControls = {};
    const run = runMinigame("raquetada", {
      canvas: fakeCanvas(),
      characters: ["coelho", "gato"],
      rng: createRng(5),
      auto: true,
      speed: 20,
      controls,
    });
    await new Promise((r) => setTimeout(r, 400));
    controls.pause!();
    expect(controls.isPaused!()).toBe(true);
    await new Promise((r) => setTimeout(r, 50));
    const r1 = await Promise.race([run, new Promise((r) => setTimeout(() => r("ainda pausado"), 600))]);
    expect(r1).toBe("ainda pausado");
    controls.resume!();
    expect(controls.isPaused!()).toBe(false);
    controls.quit!();
    const r = await run;
    expect(r.quit).toBe(true);
    expect(r.winner).toBe(-1);
  });
});
