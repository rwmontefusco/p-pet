// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** Conexão falsa: abre quando o anfitrião recebe a resposta. */
const opened: string[] = [];
vi.mock("../src/net/link", () => {
  class FakeLink {
    private open!: () => void;
    ready = new Promise<void>((r) => {
      this.open = r;
    });
    constructor(readonly role: string) {}
    static async host() {
      const link = new FakeLink("host");
      hostLinks.push(link);
      return { link, offer: "v=0\r\no=- 1 2 IN IP4 127.0.0.1\r\na=oferta\r\n" };
    }
    static async guest(offer: string) {
      const link = new FakeLink("guest");
      guestLinks.push(link);
      if (!offer.includes("a=oferta")) throw new Error("oferta errada");
      return { link, answer: "v=0\r\no=- 3 4 IN IP4 127.0.0.1\r\na=resposta\r\n" };
    }
    async accept(answer: string) {
      if (!answer.includes("a=resposta")) throw new Error("resposta errada");
      opened.push("ok");
      this.open();
      for (const g of guestLinks) g.open();
    }
    close() {}
  }
  const hostLinks: FakeLink[] = [];
  const guestLinks: FakeLink[] = [];
  return { Link: FakeLink };
});

/** ntfy em memória: WebSocket por tópico + POST que entrega a todos do tópico. */
const subs = new Map<string, Set<FakeWs>>();
class FakeWs {
  onmessage: ((e: { data: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  private topic: string;
  constructor(url: string) {
    this.topic = new URL(url).pathname.split("/")[1]!;
    const set = subs.get(this.topic) ?? new Set();
    set.add(this);
    subs.set(this.topic, set);
    setTimeout(() => this.onmessage?.({ data: JSON.stringify({ event: "open" }) }), 0);
  }
  close() {
    subs.get(this.topic)?.delete(this);
  }
}

beforeEach(() => {
  vi.stubGlobal("WebSocket", FakeWs);
  vi.stubGlobal("fetch", async (url: string, init: { body: string }) => {
    const topic = new URL(url).pathname.split("/")[1]!;
    for (const ws of subs.get(topic) ?? [])
      setTimeout(() => ws.onmessage?.({ data: JSON.stringify({ event: "message", message: init.body }) }), 0);
    return { ok: true, status: 200 } as Response;
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  subs.clear();
});

describe("código de sala (ntfy simulado)", () => {
  it("o convidado entra com o código e os dois lados recebem a conexão", async () => {
    const { RoomHost, joinRoom } = await import("../src/net/room");
    const room = new RoomHost();
    const code = await room.open();
    const hostSide = room.waitGuest();
    const guestSide = joinRoom(code.toLowerCase());
    const [h, g] = await Promise.all([hostSide, guestSide]);
    expect(h).toBeTruthy();
    expect(g).toBeTruthy();
    expect(opened).toEqual(["ok"]);
  });

  it("código sem anfitrião: avisa que ninguém respondeu", async () => {
    const { joinRoom } = await import("../src/net/room");
    await expect(joinRoom("ZZZZ", 200)).rejects.toThrow("no-room");
  });
});
