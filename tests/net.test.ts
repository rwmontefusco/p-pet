// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import type { BoardScene } from "../src/board/BoardScene";
import type { Link } from "../src/net/link";
import type { NetMsg } from "../src/net/protocol";
import { type NetEnv, runGuest, runHost } from "../src/net/session";
import { Hud } from "../src/ui/hud";

/** Par de conexões em memória, com a mesma entrega assíncrona de um canal de dados. */
function linkPair(): [Link, Link] {
  const make = () => {
    let handlers: ((m: NetMsg) => void)[] = [];
    let backlog: NetMsg[] = [];
    const closers: (() => void)[] = [];
    let open = true;
    const api = {
      deliver(m: NetMsg) {
        if (!handlers.length) backlog.push(m);
        else for (const h of [...handlers]) h(m);
      },
      closed() {
        if (!open) return;
        open = false;
        for (const c of closers) c();
      },
      link: {
        get isOpen() {
          return open;
        },
        /** Trocado em linkPair() para entregar ao outro lado. */
        send(_m: NetMsg) {},
        onMessage(h: (m: NetMsg) => void) {
          handlers.push(h);
          if (backlog.length) {
            const b = backlog;
            backlog = [];
            queueMicrotask(() => {
              for (const m of b) for (const x of [...handlers]) x(m);
            });
          }
          return () => {
            handlers = handlers.filter((x) => x !== h);
          };
        },
        next<T extends NetMsg>(pred: (m: NetMsg) => m is T): Promise<T> {
          return new Promise((resolve) => {
            const off = api.link.onMessage((m) => {
              if (pred(m)) {
                off();
                resolve(m);
              }
            });
          });
        },
        onClose(h: () => void) {
          closers.push(h);
          return () => {};
        },
        onVideo() {},
        sendCanvas() {},
        close() {
          api.closed();
        },
      },
    };
    return api;
  };
  const a = make();
  const b = make();
  (a as unknown as { link: { send: unknown } }).link.send = (m: NetMsg) => {
    const copy = JSON.parse(JSON.stringify(m)) as NetMsg;
    setTimeout(() => b.deliver(copy), 0);
  };
  (b as unknown as { link: { send: unknown } }).link.send = (m: NetMsg) => {
    const copy = JSON.parse(JSON.stringify(m)) as NetMsg;
    setTimeout(() => a.deliver(copy), 0);
  };
  const ac = a.link.close;
  a.link.close = () => {
    ac();
    setTimeout(() => b.closed(), 0);
  };
  return [a.link as unknown as Link, b.link as unknown as Link];
}

function fakeBoard(log: string[]): BoardScene {
  return {
    viewer: null,
    setBoard: () => log.push("setBoard"),
    setPlayers: async () => {
      log.push("setPlayers");
    },
    setStar() {},
    focus() {},
    overview() {},
    place() {},
    hop: async () => {
      log.push("hop");
    },
    celebrate: async () => {},
    lament: async () => {},
    itemFx: async () => {
      log.push("itemFx");
    },
    setShields() {},
    shieldPop: async () => {},
    mapView() {},
    setBuildings: () => log.push("setBuildings"),
    claim: async () => {},
    clearLabels() {},
    start() {},
    stop() {},
  } as unknown as BoardScene;
}

describe("partida em dois aparelhos (conexão em memória)", () => {
  it("o anfitrião roda a partida e o convidado repete tudo e responde as próprias perguntas", async () => {
    document.body.innerHTML = `<div id="h"></div><div id="g"></div><canvas id="c"></canvas>`;
    const hostUi = document.getElementById("h")!;
    const guestUi = document.getElementById("g")!;
    const [hostLink, guestLink] = linkPair();
    const hostLog: string[] = [];
    const guestLog: string[] = [];
    const sentToGuest: string[] = [];
    const answers: number[] = [];
    guestLink.onMessage((m) => {
      sentToGuest.push(m.t === "call" ? `${m.o}.${m.m}` : m.t);
    });
    hostLink.onMessage((m) => {
      if (m.t === "answer") answers.push(m.id);
    });
    const env = (ui: HTMLElement, log: string[], minigame: boolean): NetEnv => {
      const hud = new Hud(ui);
      hud.auto = true;
      hud.speed = 400;
      return {
        ui,
        scene: fakeBoard(log),
        hud,
        mgCanvas: document.getElementById("c") as HTMLCanvasElement,
        auto: true,
        speed: 400,
        runMinigame: async () => {
          if (!minigame) throw new Error("o convidado não roda mini-game");
          return { winner: 1, seconds: 10, hitCap: false };
        },
      };
    };
    // Resultado na tela do anfitrião: volta ao início, como se alguém tocasse.
    // Só depois que o convidado também mostra o resultado.
    const homeClicker = setInterval(() => {
      if (guestUi.querySelector('[data-testid="winner"]'))
        hostUi.querySelector<HTMLButtonElement>('[data-go="home"]')?.click();
    }, 50);
    const hostEnv = env(hostUi, hostLog, true);
    const guestEnv = env(guestUi, guestLog, false);
    let guestSawWinner = false;
    // Observa o DOM em vez de consultar de tempos em tempos: a tela de vencedor pode
    // durar menos que o intervalo antes de o clique em "início" tirá-la.
    const winnerWatch = new MutationObserver(() => {
      if (guestUi.querySelector('[data-testid="winner"]')) guestSawWinner = true;
    });
    winnerWatch.observe(guestUi, { childList: true, subtree: true });
    await Promise.all([runHost(hostLink, hostEnv), runGuest(guestLink, guestEnv)]);
    clearInterval(homeClicker);
    winnerWatch.disconnect();

    expect(sentToGuest).toContain("start");
    expect(sentToGuest).toContain("scene.hop");
    expect(sentToGuest).toContain("hud.roll");
    expect(sentToGuest).toContain("mg");
    expect(guestLog).toContain("setPlayers");
    expect(guestLog.filter((x) => x === "hop").length).toBe(hostLog.filter((x) => x === "hop").length);
    // As animações dos itens também se repetem no convidado.
    expect(guestLog.filter((x) => x === "itemFx").length).toBe(hostLog.filter((x) => x === "itemFx").length);
    // Cada pergunta do jogador 2 foi respondida no aparelho dele.
    expect(answers.length).toBeGreaterThan(5);
    expect(guestSawWinner).toBe(true);
    // Saiu do modo rede.
    expect(hostUi.classList.contains("net")).toBe(false);
  }, 30000);
});
