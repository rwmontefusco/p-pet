import { Link } from "./link";

/**
 * Código de sala. A apresentação (troca das duas descrições WebRTC) passa pelo servidor público
 * e gratuito do PeerJS, que só repassa mensagens. Depois que a conexão abre, o servidor sai da
 * história: o jogo vai direto de um aparelho para o outro pelo Wi-Fi.
 * Protocolo do servidor: https://github.com/peers/peerjs-server (OPEN, ID-TAKEN, OFFER, ANSWER...).
 */
const BROKER = "wss://0.peerjs.com/peerjs";
const PREFIX = "projetopet-sala-";
/** Sem vogais, para nenhum código formar palavra. Sem letras que confundem (I, O). */
const LETTERS = "BCDFGHJKLMNPQRSTVWXZ";

interface BrokerMsg {
  type: string;
  src?: string;
  dst?: string;
  payload?: { hello?: number; sdp?: string; msg?: string };
}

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

class Broker {
  private ws: WebSocket | null = null;
  private beat = 0;
  onMsg: (m: BrokerMsg) => void = () => {};

  /** Abre a conexão com o id pedido. Resolve false se o id já estiver em uso. */
  open(id: string): Promise<boolean> {
    return new Promise((resolve, reject) => {
      const token = Math.random().toString(36).slice(2);
      const ws = new WebSocket(
        `${BROKER}?key=peerjs&id=${encodeURIComponent(id)}&token=${token}&version=1.5.4`,
      );
      this.ws = ws;
      const timer = setTimeout(() => reject(new Error("broker-timeout")), 9000);
      ws.onmessage = (e) => {
        let m: BrokerMsg;
        try {
          m = JSON.parse(String(e.data)) as BrokerMsg;
        } catch {
          return;
        }
        if (m.type === "OPEN") {
          clearTimeout(timer);
          this.beat = window.setInterval(() => this.send({ type: "HEARTBEAT" }), 5000);
          resolve(true);
        } else if (m.type === "ID-TAKEN") {
          clearTimeout(timer);
          this.close();
          resolve(false);
        } else if (m.type === "ERROR") {
          clearTimeout(timer);
          reject(new Error(m.payload?.msg ?? "broker-error"));
        } else {
          console.debug(`[sala] recebi ${m.type}${m.src ? ` de ${m.src}` : ""}`);
          this.onMsg(m);
        }
      };
      ws.onerror = () => {
        clearTimeout(timer);
        reject(new Error("broker-offline"));
      };
    });
  }

  send(m: BrokerMsg): void {
    if (m.type !== "HEARTBEAT") console.debug(`[sala] mando ${m.type}${m.dst ? ` para ${m.dst}` : ""}`);
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m));
  }

  close(): void {
    clearInterval(this.beat);
    try {
      this.ws?.close();
    } catch {
      /* já fechado */
    }
    this.ws = null;
  }
}

/** Anfitrião: reserva um código e espera o primeiro convidado. */
export class RoomHost {
  private broker = new Broker();
  private link: Link | null = null;
  code = "";

  async open(): Promise<string> {
    for (let tries = 0; tries < 6; tries++) {
      const code = randomCode();
      if (await this.broker.open(PREFIX + code)) {
        this.code = code;
        return code;
      }
    }
    throw new Error("no-code");
  }

  /** Resolve com a conexão já aberta quando alguém entra com o código. */
  waitGuest(): Promise<Link> {
    return new Promise((resolve) => {
      this.broker.onMsg = async (m) => {
        if (!m.src) return;
        if (m.type === "OFFER" && m.payload?.hello && !this.link) {
          const { link, offer } = await Link.host();
          this.link = link;
          this.broker.send({ type: "OFFER", dst: m.src, payload: { sdp: offer } });
          link.ready.then(() => {
            this.broker.close();
            resolve(link);
          });
        } else if (m.type === "ANSWER" && m.payload?.sdp && this.link) {
          await this.link.accept(m.payload.sdp);
        }
      };
    });
  }

  close(): void {
    this.broker.close();
  }
}

/** Convidado: entra com o código. Rejeita se a sala não existir ou se a conexão não abrir. */
export async function joinRoom(code: string, timeoutMs = 15000): Promise<Link> {
  const broker = new Broker();
  const me = `${PREFIX}g-${Math.random().toString(36).slice(2, 10)}`;
  await broker.open(me);
  const host = PREFIX + normalizeCode(code);
  try {
    return await new Promise<Link>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("no-lan")), timeoutMs);
      broker.onMsg = async (m) => {
        if (m.type === "EXPIRE" || (m.type === "LEAVE" && m.src === host)) {
          clearTimeout(timer);
          reject(new Error("no-room"));
        } else if (m.type === "OFFER" && m.src === host && m.payload?.sdp) {
          const { link, answer } = await Link.guest(m.payload.sdp);
          broker.send({ type: "ANSWER", dst: host, payload: { sdp: answer } });
          link.ready.then(() => {
            clearTimeout(timer);
            resolve(link);
          });
        }
      };
      broker.send({ type: "OFFER", dst: host, payload: { hello: 1 } });
    });
  } finally {
    broker.close();
  }
}
