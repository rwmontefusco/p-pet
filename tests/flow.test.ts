// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { events } from "../src/app/events";
import { type FlowScene, MatchFlow } from "../src/app/MatchFlow";
import { ILHA } from "../src/content/boards/ilha";
import { VILA } from "../src/content/boards/vila";
import { ENABLED_MINIGAMES } from "../src/content/minigames";
import { createMatch } from "../src/core/match";
import { totalStars } from "../src/core/rules/buildings";
import type { PlayerIndex } from "../src/core/types";
import { Hud } from "../src/ui/hud";
import { bonusScreen, pickScreen, resultsScreen, titleScreen } from "../src/ui/screens";

const SPEED = 500;

const fakeScene: FlowScene = {
  setStar() {},
  focus() {},
  overview() {},
  place() {},
  hop: async () => {},
  celebrate: async () => {},
  lament: async () => {},
  itemFx: async () => {},
  setShields() {},
  shieldPop: async () => {},
  mapView() {},
  setBuildings() {},
  claim: async () => {},
  clearLabels() {},
  start() {},
  stop() {},
};

describe("partida inteira no modo auto (HUD e telas reais, tabuleiro falso)", () => {
  it("joga 5 rodadas, sorteia 5 mini-games e mostra o resultado", async () => {
    document.body.innerHTML = `<div id="ui"></div>`;
    const ui = document.getElementById("ui")!;
    const counts: Record<string, number> = {};
    for (const n of ["turn_start", "minigame_end", "round_end", "match_end", "dice_rolled"] as const) {
      events.on(n, () => {
        counts[n] = (counts[n] ?? 0) + 1;
      });
    }
    const { match, rng } = createMatch({
      seed: 123,
      characters: ["coelho", "gato"],
      board: ILHA,
      minigames: ENABLED_MINIGAMES,
    });
    const hud = new Hud(ui);
    hud.auto = true;
    hud.speed = SPEED;
    hud.mount();
    let winnerText = "";
    let mg = 0;
    const end = await new MatchFlow({
      ctx: { match, rng, board: ILHA },
      scene: fakeScene,
      hud,
      speed: SPEED,
      screens: {
        bonus: (m, a) => bonusScreen(ui, m, a, SPEED),
        results: (m, w) => {
          const p = resultsScreen(ui, m, w, true);
          winnerText = ui.querySelector('[data-testid="winner"]')?.textContent ?? "";
          ui.querySelector<HTMLButtonElement>('[data-go="home"]')!.click();
          return p;
        },
      },
      playMinigame: async () => ({ winner: (mg++ % 2) as PlayerIndex, seconds: 12, hitCap: false }),
    }).run();

    expect(end).toBe("home");
    expect(counts.turn_start).toBe(10);
    expect(counts.minigame_end).toBe(5);
    expect(counts.round_end).toBe(5);
    expect(counts.match_end).toBe(1);
    expect(match.finished).toBe(true);
    expect(match.players.every((p) => p.minigameWins >= 2)).toBe(true);
    expect(winnerText.length).toBeGreaterThan(0);
  }, 20000);
});

describe("Vila das Casinhas", () => {
  it("partida inteira no modo auto compra e toma construções e o placar soma as estrelas delas", async () => {
    document.body.innerHTML = `<div id="ui"></div>`;
    const ui = document.getElementById("ui")!;
    const deps: string[] = [];
    events.on("building_deposit", (e) => deps.push(e.kind));
    const { match, rng } = createMatch({
      seed: 21,
      characters: ["coelho", "tartaruga"],
      board: VILA,
      minigames: ENABLED_MINIGAMES,
    });
    const hud = new Hud(ui);
    hud.auto = true;
    hud.speed = SPEED;
    hud.mount();
    let mg = 0;
    let shownStars = "";
    await new MatchFlow({
      ctx: { match, rng, board: VILA },
      scene: fakeScene,
      hud,
      speed: SPEED,
      screens: {
        bonus: async () => {},
        results: async (m) => {
          shownStars = [...ui.querySelectorAll("[data-s]")].map((e) => e.textContent).join(",");
          void m;
          return "home";
        },
      },
      playMinigame: async () => ({ winner: (mg++ % 2) as PlayerIndex, seconds: 12, hitCap: false }),
    }).run();
    expect(match.finished).toBe(true);
    expect(match.starSpaceId).toBe(-1);
    expect(deps).toContain("buy");
    expect(shownStars).toBe(`${totalStars(match, 0)},${totalStars(match, 1)}`);
  }, 20000);
});

describe("itens na partida", () => {
  it("usa todos os itens que ganha sem travar e chega ao fim", async () => {
    document.body.innerHTML = `<div id="ui"></div>`;
    const ui = document.getElementById("ui")!;
    const used: string[] = [];
    events.on("item_used", (e) => used.push(e.item));
    class ItemHud extends Hud {
      override ask(
        p: PlayerIndex,
        title: string,
        options: { id: string; label: string; primary?: boolean }[],
      ) {
        const item = options.find((o) => o.id !== "roll" && o.id !== "none" && o.id !== "no");
        return item ? Promise.resolve(item.id) : super.ask(p, title, options);
      }
    }
    const { match, rng } = createMatch({
      seed: 9,
      characters: ["gato", "cachorro"],
      board: ILHA,
      minigames: ENABLED_MINIGAMES,
    });
    const hud = new ItemHud(ui);
    hud.auto = true;
    hud.speed = SPEED;
    hud.mount();
    let mg = 0;
    await new MatchFlow({
      ctx: { match, rng, board: ILHA },
      scene: fakeScene,
      hud,
      speed: SPEED,
      screens: {
        bonus: async () => {},
        results: async () => "home",
      },
      playMinigame: async () => ({ winner: (mg++ % 2) as PlayerIndex, seconds: 12, hitCap: false }),
    }).run();
    expect(match.finished).toBe(true);
    expect(used.length).toBeGreaterThan(2);
  }, 20000);
});

describe("telas", () => {
  it("título e escolha de bichos não deixam pegar o mesmo bicho", async () => {
    document.body.innerHTML = `<div id="ui"></div>`;
    const ui = document.getElementById("ui")!;
    const go = titleScreen(ui, false, false);
    ui.querySelector<HTMLButtonElement>('[data-go="play"]')!.click();
    expect(await go).toBe("play");
    const pick = pickScreen(ui, false);
    ui.querySelector<HTMLButtonElement>('[data-p="0"][data-c="gato"]')!.click();
    expect(ui.querySelector<HTMLButtonElement>('[data-p="1"][data-c="gato"]')!.disabled).toBe(true);
    ui.querySelector<HTMLButtonElement>('[data-p="1"][data-c="cachorro"]')!.click();
    expect(await pick).toEqual(["gato", "cachorro"]);
  });
});

describe("treino de mini-games", () => {
  it("lista todos os mini-games ligados e devolve o escolhido", async () => {
    const { MINIGAMES } = await import("../src/content/minigames");
    const { practiceScreen } = await import("../src/ui/screens");
    document.body.innerHTML = `<div id="ui"></div>`;
    const ui = document.getElementById("ui")!;
    const games = MINIGAMES.filter((m) => m.enabled);
    const pick = practiceScreen(ui, games);
    expect(ui.querySelectorAll(".mgcard").length).toBe(games.length);
    ui.querySelector<HTMLButtonElement>('[data-mg="muralha"]')!.click();
    expect(await pick).toBe("muralha");
    const back = practiceScreen(ui, games);
    ui.querySelector<HTMLButtonElement>('[data-mg=""]')!.click();
    expect(await back).toBeNull();
  });
});
