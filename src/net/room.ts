import { Link } from "./link";
import { packSdp, unpackSdp } from "./sdpcode";

/**
 * Código de sala. A apresentação (troca das duas descrições WebRTC) passa pelo ntfy.sh, um serviço
 * público e gratuito de mensagens por tópico, sem cadastro: o código de 4 letras vira o nome do tópico.
 * Depois que a conexão abre, o serviço sai da história e o jogo vai direto pelo Wi-Fi.
 * O que passa por lá são só os endereços locais (nomes .local) e chaves da conexão, que mudam a cada partida.
 *
 * Primeira versão usava o servidor público do PeerJS, mas no CI a mensagem do convidado nunca chegava
 * ao anfitrião (servidor com várias instâncias sem estado compartilhado, ao que parece).
 */
const BROKER = "https://ntfy.sh";
const TOPIC = "projetopet-sala-v1-";
/** Sem vogais, para nenhum código formar palavra. Sem letras que confundem (I, O). */
const LETTERS = "BCDFGHJKLMNPQRSTVWXZ";

type RoomMsg =
  | { k: "hello"; g: string }
  | { k: "offer"; g: string; sdp: string }
  | { k: "answer"; g: string; sdp: string };

export function randomCode(): string {
  let s = "";
  for (let i = 0; i < 4; i++) s += LETTERS[Math.floor(Math.random() * LETTERS.length)];
  return s;
}

export function normalizeCode(raw: string): string {
  return raw
    .toUpperCase()
    .replace(/[^A-Z]/g, "")
    .slice(0, 4);
}

/** Um tópico do ntfy: ouve por WebSocket desde agora e publica por POST. */
export class Topic {
  private ws: WebSocket | null = null;
  onMsg: (m: RoomMsg) => void = () => {};

  constructor(private name: string) {}

  open(): Promise<void> {
    return new Promise((resolve, reject) => {
      const since = Math.floor(Date.now() / 1000);
      const ws = new WebSocket(`${BROKER.replace("https", "wss")}/${this.name}/ws?since=${since}`);
      this.ws = ws;
      const timer = setTimeout(() => reject(new Error("broker-timeout")), 9000);
      ws.onmessage = (e) => {
        let ev: { event?: string; message?: string };
        try {
          ev = JSON.parse(String(e.data));
        } catch {
          return;
        }
        if (ev.event === "open") {
          clearTimeout(timer);
          resolve();
          return;
        }
        if (ev.event !== "message" || !ev.message) return;
        try {
          const m = JSON.parse(ev.message) as RoomMsg;
          console.debug(`[sala] recebi ${m.k}`);
          this.onMsg(m);
        } catch {
          /* mensagem de outra coisa no mesmo tópico */
        }
      };
      ws.onerror = () => {
        clearTimeout(timer);
        reject(new Error("broker-offline"));
      };
    });
  }

  async send(m: RoomMsg): Promise<void> {
    console.debug(`[sala] mando ${m.k}`);
    let res: Response;
    try {
      res = await fetch(`${BROKER}/${this.name}`, { method: "POST", body: JSON.stringify(m) });
    } catch {
      throw new Error("broker-offline");
    }
    if (!res.ok) throw new Error(`broker-${res.status}`);
  }

  close(): void {
    try {
      this.ws?.close();
    } catch {
      /* já fechado */
    }
    this.ws = null;
  }
}

/** Anfitrião: escolhe um código e espera o primeiro convidado. */
export class RoomHost {
  private topic: Topic | null = null;
  private link: Link | null = null;
  private guest = "";
  code = "";

  async open(): Promise<string> {
    this.code = randomCode();
    this.topic = new Topic(TOPIC + this.code);
    await this.topic.open();
    return this.code;
  }

  /** Resolve com a conexão já aberta quando alguém entra com o código. */
  waitGuest(): Promise<Link> {
    return new Promise((resolve) => {
      const topic = this.topic!;
      topic.onMsg = async (m) => {
        if (m.k === "hello" && !this.link) {
          this.guest = m.g;
          const { link, offer } = await Link.host();
          this.link = link;
          try {
            await topic.send({ k: "offer", g: m.g, sdp: await packSdp("offer", offer) });
          } catch {
            this.link = null;
            link.close();
            return;
          }
          link.ready.then(() => {
            topic.close();
            resolve(link);
          });
        } else if (m.k === "answer" && this.link && m.g === this.guest) {
          const { kind, sdp } = await unpackSdp(m.sdp);
          if (kind === "answer") await this.link.accept(sdp);
        }
      };
    });
  }

  close(): void {
    this.topic?.close();
  }
}

/** Convidado: entra com o código. Rejeita se ninguém responder ou se a conexão não abrir. */
export async function joinRoom(code: string, timeoutMs = 15000): Promise<Link> {
  const topic = new Topic(TOPIC + normalizeCode(code));
  await topic.open();
  const me = Math.random().toString(36).slice(2, 10);
  try {
    return await new Promise<Link>((resolve, reject) => {
      let answered = false;
      const timer = setTimeout(() => reject(new Error(answered ? "no-lan" : "no-room")), timeoutMs);
      topic.onMsg = async (m) => {
        if (m.k !== "offer" || m.g !== me || answered) return;
        answered = true;
        const { kind, sdp } = await unpackSdp(m.sdp);
        if (kind !== "offer") return;
        const { link, answer } = await Link.guest(sdp);
        try {
          await topic.send({ k: "answer", g: me, sdp: await packSdp("answer", answer) });
        } catch (e) {
          clearTimeout(timer);
          link.close();
          reject(e);
          return;
        }
        link.ready.then(() => {
          clearTimeout(timer);
          resolve(link);
        });
      };
      topic.send({ k: "hello", g: me }).catch((e) => {
        clearTimeout(timer);
        reject(e);
      });
    });
  } finally {
    topic.close();
  }
}
