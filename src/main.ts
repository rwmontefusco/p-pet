import "./ui/styles.css";
import { unlockAudio } from "./app/audio";
import { readDebug } from "./app/debug";
import { MatchFlow } from "./app/MatchFlow";
import { loadSavedMatch } from "./app/persist";
import { attachTelemetry, exportLog } from "./app/telemetry";
import { BoardScene } from "./board/BoardScene";
import { BOARDS, boardById } from "./content/boards";
import { ENABLED_MINIGAMES, MINIGAMES, minigameById } from "./content/minigames";
import { createMatch, resumeCtx } from "./core/match";
import { createRng, randomSeed } from "./core/rng";
import type { BoardData, CharacterId, RuleCtx } from "./core/types";
import { t } from "./i18n/t";
import type { MiniGameContext, MiniGameControls } from "./minigames/_base/MiniGame";
import { runMinigame } from "./minigames/registry";
import { joinFromHash, netLobby } from "./net/lobby";
import { type NetEnv, runGuest, runHost } from "./net/session";
import { el, esc } from "./ui/dom";
import { Hud } from "./ui/hud";
import { bonusScreen, mapScreen, pickScreen, practiceScreen, resultsScreen, titleScreen } from "./ui/screens";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

async function boot(): Promise<void> {
  const debug = readDebug();
  const ui = $<HTMLDivElement>("ui");
  const boardCanvas = $<HTMLCanvasElement>("board");
  const mgCanvas = $<HTMLCanvasElement>("mg");
  attachTelemetry();
  window.addEventListener("pointerdown", unlockAudio, { once: true });
  setupDebugPanel(ui);

  let scene: BoardScene;
  try {
    scene = new BoardScene(boardCanvas, BOARDS[0]!);
  } catch (err) {
    showError(`O 3D não abriu neste navegador (${String(err)}).`);
    return;
  }
  scene.speed = debug.speed;
  document.getElementById("loading")?.remove();
  scene.overview();
  scene.start();

  if (debug.minigame) return minigameSandbox(debug.minigame, mgCanvas, ui, debug.auto, debug.speed);

  const hud = new Hud(ui);
  hud.auto = debug.auto;
  hud.speed = debug.speed;

  const runMg = async (
    id: string,
    opts: { characters: [CharacterId, CharacterId]; seed: number },
    net?: MiniGameContext["net"],
    controls?: MiniGameContext["controls"],
  ) => {
    mgCanvas.classList.add("on");
    ui.classList.add("mg-on");
    try {
      return await runMinigame(id, {
        canvas: mgCanvas,
        rng: createRng(opts.seed),
        auto: debug.auto,
        speed: debug.speed,
        characters: opts.characters,
        net,
        controls,
      });
    } finally {
      mgCanvas.classList.remove("on");
      ui.classList.remove("mg-on");
    }
  };
  const netEnv: NetEnv = {
    ui,
    scene,
    hud,
    mgCanvas,
    auto: debug.auto,
    speed: debug.speed,
    runMinigame: runMg,
  };
  const playNet = async (presetOffer: string | null) => {
    const session = await netLobby(ui, { auto: debug.auto ? debug.net : null, presetOffer });
    if (!session) return;
    try {
      await (session.role === "host" ? runHost : runGuest)(session.link, netEnv);
    } catch {
      /* conexão caiu: o aviso já está na tela */
    }
  };
  /** Treino: abre um mini-game direto, mostra quem venceu e volta para a lista. */
  const practice = async () => {
    for (;;) {
      const id = await practiceScreen(
        ui,
        MINIGAMES.filter((m) => m.enabled),
      );
      if (!id) return;
      const controls: MiniGameControls = {};
      const bar = practiceControls(ui, controls);
      const r = await runMg(id, { characters: ["coelho", "gato"], seed: randomSeed() }, undefined, controls);
      bar.remove();
      if (r.quit) continue;
      const box = el("div", "banner");
      box.innerHTML = `<div>${esc(t(minigameById(id).nameKey))}<small>${esc(r.winner === -1 ? t("minigame.tie") : t(r.winner === 0 ? "player.1" : "player.2"))} · ${r.seconds}s</small></div>`;
      ui.append(box);
      await new Promise((res) => setTimeout(res, 1400 / debug.speed));
      box.remove();
    }
  };
  const offer = joinFromHash(location.hash);
  if (offer) {
    history.replaceState(null, "", `${location.pathname}${location.search}`);
    await playNet(offer);
  }
  let saved = await loadSavedMatch();
  let rematch: [CharacterId, CharacterId] | null = null;

  let board: BoardData = BOARDS[0]!;
  for (;;) {
    let ctx: RuleCtx;
    if (rematch) {
      const { match, rng } = createMatch({
        seed: randomSeed(),
        characters: rematch,
        board,
        minigames: ENABLED_MINIGAMES,
      });
      ctx = { match, rng, board };
    } else {
      const go = await titleScreen(ui, !!saved, debug.auto, !!debug.net);
      if (go === "net") {
        await playNet(null);
        continue;
      }
      if (go === "practice") {
        await practice();
        continue;
      }
      if (go === "resume" && saved) {
        board = boardById(saved.boardId);
        ctx = resumeCtx(saved, board);
      } else {
        const characters = await pickScreen(ui, debug.auto);
        board = await mapScreen(ui, BOARDS, debug.auto);
        const { match, rng } = createMatch({
          seed: debug.seed ?? randomSeed(),
          characters,
          board,
          minigames: ENABLED_MINIGAMES,
        });
        ctx = { match, rng, board };
      }
    }
    scene.setBoard(board);
    saved = null;
    const chars: [CharacterId, CharacterId] = [
      ctx.match.players[0].character,
      ctx.match.players[1].character,
    ];
    await scene.setPlayers(chars, [ctx.match.players[0].spaceId, ctx.match.players[1].spaceId]);
    hud.mount();
    document.documentElement.dataset.seed = String(ctx.match.seed);
    const end = await new MatchFlow({
      ctx,
      scene,
      hud,
      speed: debug.speed,
      screens: {
        bonus: (m, awards) => bonusScreen(ui, m, awards, debug.speed),
        results: (m, winner) => resultsScreen(ui, m, winner, debug.auto),
      },
      playMinigame: (id, opts) => runMg(id, opts),
    }).run();
    hud.unmount();
    document.documentElement.dataset.done = String(Number(document.documentElement.dataset.done ?? 0) + 1);
    rematch = end === "rematch" ? chars : null;
    scene.overview();
  }
}

/** Botões do treino sobre o mini-game: pausar ou continuar, e sair de volta para a lista. */
function practiceControls(ui: HTMLElement, controls: MiniGameControls): HTMLElement {
  const bar = el("div", "mgcontrols");
  bar.innerHTML = `<button data-c="pause" data-testid="mg-pause">${esc(t("practice.pause"))}</button>
    <button data-c="quit" data-testid="mg-quit">${esc(t("practice.quit"))}</button>`;
  const pause = bar.querySelector<HTMLButtonElement>('[data-c="pause"]')!;
  bar.addEventListener("click", (e) => {
    const c = (e.target as HTMLElement).closest<HTMLElement>("[data-c]")?.dataset.c;
    if (c === "quit") controls.quit?.();
    if (c === "pause") {
      if (controls.isPaused?.()) {
        controls.resume?.();
        pause.textContent = t("practice.pause");
      } else {
        controls.pause?.();
        pause.textContent = t("practice.resume");
      }
    }
  });
  ui.append(bar);
  return bar;
}

/** Abre um mini-game sozinho, em loop, para testar sem passar pelo tabuleiro. */
async function minigameSandbox(
  id: string,
  canvas: HTMLCanvasElement,
  ui: HTMLElement,
  auto: boolean,
  speed: number,
) {
  try {
    minigameById(id);
  } catch {
    ui.textContent = `Mini-game desconhecido: ${id}`;
    return;
  }
  const rng = createRng(randomSeed());
  for (;;) {
    canvas.classList.add("on");
    const r = await runMinigame(id, { canvas, characters: ["coelho", "gato"], rng, auto, speed });
    canvas.classList.remove("on");
    document.documentElement.dataset.mgResult = String(r.winner);
    const box = el("div", "banner");
    box.innerHTML = `<div>${esc(t(minigameById(id).nameKey))}<small>${esc(r.winner === -1 ? t("minigame.tie") : t(r.winner === 0 ? "player.1" : "player.2"))} · ${r.seconds}s</small></div>`;
    ui.append(box);
    await new Promise((res) => setTimeout(res, 1500 / speed));
    box.remove();
  }
}

/** Painel escondido: três toques na borda esquerda, no meio da tela. */
function setupDebugPanel(ui: HTMLElement): void {
  const corner = el("div", "corner");
  let taps = 0;
  let timer = 0;
  corner.addEventListener("pointerdown", () => {
    taps++;
    clearTimeout(timer);
    timer = window.setTimeout(() => (taps = 0), 600);
    if (taps < 3) return;
    taps = 0;
    const d = document.documentElement.dataset;
    const panel = el("div", "debug");
    panel.innerHTML = `<b>Debug</b><span>${esc(t("debug.seed", { seed: d.seed ?? "-" }))} · ${esc(d.phase ?? "-")}</span>
      <button data-a="copy">Copiar log de playtest</button><button data-a="close">Fechar</button>`;
    panel.addEventListener("click", async (e) => {
      const a = (e.target as HTMLElement).closest<HTMLElement>("[data-a]")?.dataset.a;
      if (a === "copy") {
        try {
          await navigator.clipboard.writeText(exportLog());
          (e.target as HTMLElement).textContent = "Copiado";
        } catch {
          (e.target as HTMLElement).textContent = "Não deu para copiar";
        }
      }
      if (a === "close") panel.remove();
    });
    ui.append(panel);
  });
  ui.append(corner);
}

/** Mostra erros na tela: no celular não há console para ver. */
function showError(msg: string): void {
  const box = document.getElementById("err") ?? el("div", "err");
  box.id = "err";
  box.textContent = msg;
  document.getElementById("ui")?.append(box);
}

window.addEventListener("error", (e) => showError(`Erro: ${e.message}`));
window.addEventListener("unhandledrejection", (e) => showError(`Erro: ${String(e.reason)}`));
void boot();
