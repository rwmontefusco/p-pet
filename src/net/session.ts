import { playRemote, setRemoteOnly, setSfxTap } from "../app/audio";
import { type FlowHud, type FlowScene, MatchFlow, type PlayMinigame } from "../app/MatchFlow";
import type { BoardScene } from "../board/BoardScene";
import { BOARDS, boardById } from "../content/boards";
import { CHARACTERS, characterById } from "../content/characters";
import { ENABLED_MINIGAMES } from "../content/minigames";
import { createMatch } from "../core/match";
import { randomSeed } from "../core/rng";
import type { BoardData, CharacterId, MatchState, PlayerIndex } from "../core/types";
import { t } from "../i18n/t";
import type { MiniGameContext } from "../minigames/_base/MiniGame";
import { el, esc } from "../ui/dom";
import { type AskOption, type Hud, validAnswer } from "../ui/hud";
import { bonusScreen, mapScreen, pickOneScreen, resultsScreen, waitScreen } from "../ui/screens";
import type { Link } from "./link";
import { GUEST_PLAYER, HOST_PLAYER, type NetMsg, PROTOCOL_VERSION } from "./protocol";

/** Métodos da cena e da HUD que o convidado aceita repetir. Qualquer outro nome é ignorado. */
const SCENE_CALLS = new Set([
  "setStar",
  "focus",
  "overview",
  "mapView",
  "clearLabels",
  "place",
  "setBuildings",
  "claim",
  "hop",
  "celebrate",
  "lament",
  "itemFx",
  "setShields",
  "shieldPop",
]);
const HUD_CALLS = new Set([
  "update",
  "toast",
  "good",
  "fail",
  "itemUsed",
  "starGained",
  "roll",
  "movesLeft",
  "hideDice",
  "banner",
  "clearSlots",
]);

export interface NetEnv {
  ui: HTMLElement;
  scene: BoardScene;
  hud: Hud;
  mgCanvas: HTMLCanvasElement;
  auto: boolean;
  speed: number;
  /** Roda um mini-game neste aparelho, com os toques do convidado chegando por `net`. */
  runMinigame: (
    id: string,
    opts: { characters: [CharacterId, CharacterId]; seed: number },
    net: MiniGameContext["net"],
  ) => ReturnType<PlayMinigame>;
}

const isCharacter = (c: unknown): c is CharacterId => CHARACTERS.some((x) => x.id === c);

function enterNet(env: NetEnv, local: PlayerIndex): void {
  env.ui.classList.add("net");
  env.hud.setLocal(local);
  env.scene.viewer = local;
}

function leaveNet(env: NetEnv): void {
  env.ui.classList.remove("net");
  env.hud.setLocal(null);
  env.scene.viewer = null;
  setSfxTap(null);
  setRemoteOnly(false);
  for (const s of env.ui.querySelectorAll(".screen, .netvideo")) s.remove();
}

/** Aviso de conexão perdida. O botão recarrega a página, que volta limpa ao início. */
export function showLost(ui: HTMLElement): void {
  if (ui.querySelector(".netlost")) return;
  const o = el("div", "netlost");
  o.innerHTML = `<div class="box"><b>${esc(t("net.lost"))}</b><button class="primary" data-testid="net-home">${esc(t("net.home"))}</button></div>`;
  o.querySelector("button")!.addEventListener("click", () => {
    location.href = `${location.origin}${location.pathname}${location.search}`;
  });
  ui.append(o);
}

async function handshake(link: Link): Promise<void> {
  const hello = link.next((m): m is Extract<NetMsg, { t: "hello" }> => m.t === "hello");
  link.send({ t: "hello", v: PROTOCOL_VERSION });
  const h = await hello;
  if (h.v !== PROTOCOL_VERSION) throw new Error("version");
}

/** Cena do anfitrião: faz no aparelho e repete no convidado. */
function mirrorScene(local: FlowScene, link: Link): FlowScene {
  return new Proxy(local, {
    get(target, prop, recv) {
      const v = Reflect.get(target, prop, recv);
      if (typeof v !== "function" || typeof prop !== "string" || !SCENE_CALLS.has(prop)) return v;
      return (...a: unknown[]) => {
        link.send({ t: "call", o: "scene", m: prop, a });
        return (v as (...x: unknown[]) => unknown).apply(target, a);
      };
    },
  });
}

/** HUD do anfitrião: repete tudo no convidado e manda as perguntas do jogador 2 para o aparelho dele. */
function mirrorHud(local: Hud, link: Link, names: [string, string]): FlowHud {
  let seq = 0;
  const base = new Proxy(local, {
    get(target, prop, recv) {
      const v = Reflect.get(target, prop, recv);
      if (typeof v !== "function" || typeof prop !== "string" || !HUD_CALLS.has(prop)) return v;
      return (...a: unknown[]) => {
        link.send({ t: "call", o: "hud", m: prop, a });
        return (v as (...x: unknown[]) => unknown).apply(target, a);
      };
    },
  }) as unknown as FlowHud;
  return new Proxy(base, {
    get(target, prop, recv) {
      if (prop !== "ask") return Reflect.get(target, prop, recv);
      return async (p: PlayerIndex, title: string, options: AskOption[]): Promise<string> => {
        const id = ++seq;
        link.send({ t: "ask", id, p, title, options });
        if (p === HOST_PLAYER) {
          const v = await local.ask(p, title, options);
          link.send({ t: "askdone", id });
          return v;
        }
        const release = local.hold(p, t("net.wait_turn", { name: names[p] }));
        try {
          const ans = await link.next(
            (m): m is Extract<NetMsg, { t: "answer" }> => m.t === "answer" && m.id === id,
          );
          if (validAnswer(options, ans.v)) return ans.v;
          const first = options[0]!;
          return first.range ? String(first.range.min) : first.id;
        } finally {
          release();
        }
      };
    },
  });
}

/**
 * Anfitrião: roda a partida inteira (regras, sorteios, mini-games) e espelha no convidado.
 * Termina quando alguém escolhe Voltar ao início ou a conexão cai.
 */
export async function runHost(link: Link, env: NetEnv): Promise<void> {
  const { ui, scene, hud } = env;
  enterNet(env, HOST_PLAYER);
  link.onClose(() => showLost(ui));
  try {
    await handshake(link);
    link.sendCanvas(env.mgCanvas);
    setSfxTap((n) => link.send({ t: "sfx", n }));

    const mine = await pickOneScreen(ui, HOST_PLAYER, null, env.auto);
    link.send({ t: "lobby", step: "pick", taken: mine });
    const closeWait = waitScreen(ui, t("net.wait_pick"));
    const got = await link.next((m): m is Extract<NetMsg, { t: "picked" }> => m.t === "picked");
    closeWait();
    const theirs = isCharacter(got.c) && got.c !== mine ? got.c : CHARACTERS.find((c) => c.id !== mine)!.id;
    link.send({ t: "lobby", step: "map" });
    const board: BoardData = await mapScreen(ui, BOARDS, env.auto);
    const chars: [CharacterId, CharacterId] = [mine, theirs];
    const names: [string, string] = [t(characterById(mine).nameKey), t(characterById(theirs).nameKey)];

    for (;;) {
      const { match, rng } = createMatch({
        seed: randomSeed(),
        characters: chars,
        board,
        minigames: ENABLED_MINIGAMES,
      });
      const spaces: [number, number] = [match.players[0].spaceId, match.players[1].spaceId];
      link.send({ t: "start", boardId: board.id, chars, spaces, match });
      scene.setBoard(board);
      await scene.setPlayers(chars, spaces);
      hud.mount();
      const end = await new MatchFlow({
        ctx: { match, rng, board },
        scene: mirrorScene(scene, link),
        hud: mirrorHud(hud, link, names),
        speed: env.speed,
        persist: false,
        screens: {
          bonus: (m, awards) => {
            link.send({ t: "screen", s: "bonus", m, awards });
            return bonusScreen(ui, m, awards, env.speed);
          },
          results: (m, winner) => {
            link.send({ t: "screen", s: "results", m, winner });
            return resultsScreen(ui, m, winner, env.auto);
          },
        },
        playMinigame: async (id, opts) => {
          link.send({ t: "mg", on: true, id });
          try {
            return await env.runMinigame(id, opts, {
              remote: (cb) =>
                link.onMessage((m) => {
                  if (m.t === "ptr") cb(m);
                }),
            });
          } finally {
            link.send({ t: "mg", on: false });
          }
        },
      }).run();
      hud.unmount();
      document.documentElement.dataset.done = String(Number(document.documentElement.dataset.done ?? 0) + 1);
      scene.overview();
      if (end === "home" || env.auto) break;
    }
    link.send({ t: "home" });
    link.close();
  } catch (e) {
    if (String(e).includes("version")) alert(t("net.err_version"));
    if (!link.isOpen) showLost(ui);
    throw e;
  } finally {
    leaveNet(env);
  }
}

/** Vídeo do mini-game do anfitrião, girado para o convidado, que manda os toques de volta. */
class RemoteMinigame {
  readonly root = el("div", "netvideo");
  readonly video = document.createElement("video");

  constructor(private link: Link) {
    this.video.playsInline = true;
    this.video.muted = true;
    this.video.autoplay = true;
    this.video.setAttribute("playsinline", "");
    this.root.append(this.video);
    this.root.hidden = true;
    link.onVideo((stream) => {
      this.video.srcObject = stream;
      void this.video.play().catch(() => {});
    });
    for (const [type, k] of [
      ["pointerdown", "down"],
      ["pointermove", "move"],
      ["pointerup", "up"],
      ["pointercancel", "up"],
    ] as const)
      this.root.addEventListener(type, (e) => this.pointer(e, k));
  }

  /** Toque na tela girada → posição de 0 a 1 no canvas do anfitrião. */
  private pointer(e: PointerEvent, k: "down" | "move" | "up"): void {
    e.preventDefault();
    if (k === "down") {
      try {
        this.root.setPointerCapture(e.pointerId);
      } catch {
        /* sem captura */
      }
    }
    const r = this.root.getBoundingClientRect();
    const vw = this.video.videoWidth || r.width;
    const vh = this.video.videoHeight || r.height;
    const scale = Math.min(r.width / vw, r.height / vh);
    const cw = vw * scale;
    const ch = vh * scale;
    const rx = r.width - (e.clientX - r.left);
    const ry = r.height - (e.clientY - r.top);
    const u = Math.min(1, Math.max(0, (rx - (r.width - cw) / 2) / cw));
    const v = Math.min(1, Math.max(0, (ry - (r.height - ch) / 2) / ch));
    this.link.send({ t: "ptr", k, u, v, i: e.pointerId });
  }

  show(on: boolean): void {
    this.root.hidden = !on;
    if (on) void this.video.play().catch(() => {});
  }
}

/**
 * Convidado: não roda regra nenhuma. Repete o que o anfitrião manda, responde as perguntas do
 * jogador 2 e, nos mini-games, mostra o vídeo do anfitrião e manda os toques.
 */
export async function runGuest(link: Link, env: NetEnv): Promise<void> {
  const { ui, scene, hud } = env;
  enterNet(env, GUEST_PLAYER);
  setRemoteOnly(true);
  const mg = new RemoteMinigame(link);
  ui.append(mg.root);
  const holds = new Map<number, () => void>();
  let closeWait: (() => void) | null = waitScreen(ui, t("net.wait_host"));
  const clearWait = () => {
    closeWait?.();
    closeWait = null;
  };
  let names: [string, string] = ["", ""];
  let mounted = false;

  try {
    await handshake(link);
    await new Promise<void>((resolve) => {
      let queue = Promise.resolve();
      link.onClose(() => {
        showLost(ui);
        resolve();
      });
      const handle = async (m: NetMsg): Promise<void> => {
        switch (m.t) {
          case "lobby":
            clearWait();
            if (m.step === "pick")
              void pickOneScreen(ui, GUEST_PLAYER, m.taken ?? null, env.auto).then((c) => {
                link.send({ t: "picked", c });
                closeWait = waitScreen(ui, t("net.wait_map"));
              });
            else if (m.step === "map") {
              clearWait();
              closeWait = waitScreen(ui, t("net.wait_map"));
            }
            return;
          case "start": {
            clearWait();
            for (const s of ui.querySelectorAll(".screen")) s.remove();
            const board = boardById(m.boardId);
            names = [t(characterById(m.chars[0]).nameKey), t(characterById(m.chars[1]).nameKey)];
            scene.setBoard(board);
            await scene.setPlayers(m.chars, m.spaces);
            if (!mounted) hud.mount();
            mounted = true;
            hud.update(m.match as MatchState);
            return;
          }
          case "call": {
            const target = (m.o === "scene" ? scene : hud) as unknown as Record<string, unknown>;
            const allowed = m.o === "scene" ? SCENE_CALLS : HUD_CALLS;
            const fn = target[m.m];
            if (allowed.has(m.m) && typeof fn === "function") {
              try {
                void Promise.resolve((fn as (...a: unknown[]) => unknown).apply(target, m.a)).catch(() => {});
              } catch {
                /* chamada inválida, ignora */
              }
            }
            return;
          }
          case "ask":
            if (m.p === GUEST_PLAYER)
              void hud.ask(m.p, m.title, m.options).then((v) => link.send({ t: "answer", id: m.id, v }));
            else holds.set(m.id, hud.hold(m.p, t("net.wait_turn", { name: names[m.p] })));
            return;
          case "askdone":
            holds.get(m.id)?.();
            holds.delete(m.id);
            return;
          case "sfx":
            playRemote(m.n);
            return;
          case "screen":
            if (m.s === "bonus") void bonusScreen(ui, m.m, m.awards, env.speed);
            else void resultsScreen(ui, m.m, m.winner, env.auto, true);
            return;
          case "mg":
            mg.show(m.on);
            ui.classList.toggle("mg-on", m.on);
            return;
          case "home":
            resolve();
            return;
          default:
            return;
        }
      };
      link.onMessage((m) => {
        queue = queue.then(() => handle(m)).catch(() => {});
      });
    });
  } finally {
    if (mounted) hud.unmount();
    scene.overview();
    link.close();
    leaveNet(env);
  }
}
