import type { NetMsg } from "./protocol";

/**
 * Uma conexão WebRTC direta entre dois aparelhos. Sem servidor STUN ou TURN: só funciona quando
 * os dois enxergam o endereço local um do outro, ou seja, na mesma rede Wi-Fi. É isso que trava
 * o modo em rede para "só no mesmo Wi-Fi".
 *
 * Dois canais de dados negociados (não dependem de evento do outro lado):
 * - "game" (id 0): ordenado e confiável, para tudo que muda o jogo.
 * - "fast" (id 1): sem reenvio, para os toques em movimento nos mini-games.
 * O vídeo do mini-game entra depois, renegociado pelo próprio canal "game".
 */
export const LAN_ONLY: RTCConfiguration = { iceServers: [], bundlePolicy: "max-bundle" };

export class Link {
  readonly pc: RTCPeerConnection;
  private game: RTCDataChannel;
  private fast: RTCDataChannel;
  private handlers: ((m: NetMsg) => void)[] = [];
  /** Mensagens que chegaram antes de alguém ouvir. Entregues ao primeiro ouvinte. */
  private backlog: NetMsg[] = [];
  private closeHandlers: (() => void)[] = [];
  private videoHandlers: ((s: MediaStream) => void)[] = [];
  private live = false;
  private closed = false;
  /** Resolve quando o canal "game" abre. */
  readonly ready: Promise<void>;

  private constructor(readonly role: "host" | "guest") {
    this.pc = new RTCPeerConnection(LAN_ONLY);
    this.game = this.pc.createDataChannel("game", { negotiated: true, id: 0, ordered: true });
    this.fast = this.pc.createDataChannel("fast", {
      negotiated: true,
      id: 1,
      ordered: false,
      maxRetransmits: 0,
    });
    for (const ch of [this.game, this.fast]) {
      ch.onmessage = (e) => {
        let msg: NetMsg;
        try {
          msg = JSON.parse(String(e.data)) as NetMsg;
        } catch {
          return;
        }
        void this.dispatch(msg);
      };
      ch.onclose = () => this.shutdown();
    }
    this.ready = new Promise((resolve) => {
      if (this.game.readyState === "open") resolve();
      else
        this.game.addEventListener("open", () => {
          this.live = true;
          resolve();
        });
    });
    this.pc.onconnectionstatechange = () => {
      const s = this.pc.connectionState;
      console.debug(`[rede] conexão ${s}`);
      if (s === "failed" || s === "closed") this.shutdown();
    };
    this.pc.onicecandidate = (e) => {
      if (this.live && e.candidate) this.send({ t: "ice", c: e.candidate.toJSON() });
    };
    this.pc.ontrack = (e) => {
      const stream = e.streams[0] ?? new MediaStream([e.track]);
      for (const h of this.videoHandlers) h(stream);
    };
    this.pc.onnegotiationneeded = async () => {
      if (!this.live) return;
      await this.pc.setLocalDescription(await this.pc.createOffer());
      this.send({ t: "neg", sdp: this.pc.localDescription!.toJSON() });
    };
  }

  /** Anfitrião: cria a oferta completa (com os endereços locais já dentro). */
  static async host(): Promise<{ link: Link; offer: string }> {
    const link = new Link("host");
    await link.pc.setLocalDescription(await link.pc.createOffer());
    await link.gathered();
    return { link, offer: link.pc.localDescription!.sdp };
  }

  /** Convidado: responde a uma oferta. */
  static async guest(offer: string): Promise<{ link: Link; answer: string }> {
    const link = new Link("guest");
    await link.pc.setRemoteDescription({ type: "offer", sdp: offer });
    await link.pc.setLocalDescription(await link.pc.createAnswer());
    await link.gathered();
    return { link, answer: link.pc.localDescription!.sdp };
  }

  /** Anfitrião: recebe a resposta do convidado. */
  async accept(answer: string): Promise<void> {
    await this.pc.setRemoteDescription({ type: "answer", sdp: answer });
  }

  /** Espera os endereços locais (rápido: sem STUN não há o que esperar da internet). */
  private gathered(): Promise<void> {
    if (this.pc.iceGatheringState === "complete") return Promise.resolve();
    return new Promise((resolve) => {
      const done = () => {
        this.pc.removeEventListener("icegatheringstatechange", check);
        resolve();
      };
      const check = () => {
        if (this.pc.iceGatheringState === "complete") done();
      };
      this.pc.addEventListener("icegatheringstatechange", check);
      setTimeout(done, 2500);
    });
  }

  private async dispatch(msg: NetMsg): Promise<void> {
    if (msg.t === "neg") {
      await this.pc.setRemoteDescription(msg.sdp);
      if (msg.sdp.type === "offer") {
        await this.pc.setLocalDescription(await this.pc.createAnswer());
        this.send({ t: "neg", sdp: this.pc.localDescription!.toJSON() });
      }
      return;
    }
    if (msg.t === "ice") {
      try {
        await this.pc.addIceCandidate(msg.c);
      } catch {
        /* candidato velho */
      }
      return;
    }
    if (msg.t === "ping") return this.send({ t: "pong", at: msg.at });
    if (this.handlers.length === 0) {
      this.backlog.push(msg);
      return;
    }
    for (const h of [...this.handlers]) h(msg);
  }

  send(msg: NetMsg): void {
    const ch = msg.t === "ptr" && msg.k === "move" ? this.fast : this.game;
    if (ch.readyState === "open") ch.send(JSON.stringify(msg));
  }

  onMessage(h: (m: NetMsg) => void): () => void {
    this.handlers.push(h);
    if (this.backlog.length) {
      const pending = this.backlog;
      this.backlog = [];
      queueMicrotask(() => {
        for (const m of pending) for (const x of [...this.handlers]) x(m);
      });
    }
    return () => {
      this.handlers = this.handlers.filter((x) => x !== h);
    };
  }

  /** Espera a próxima mensagem que passa no filtro. */
  next<T extends NetMsg>(pred: (m: NetMsg) => m is T): Promise<T> {
    return new Promise((resolve, reject) => {
      const off = this.onMessage((m) => {
        if (pred(m)) {
          off();
          offClose();
          resolve(m);
        }
      });
      const offClose = this.onClose(() => {
        off();
        reject(new Error("closed"));
      });
    });
  }

  onClose(h: () => void): () => void {
    if (this.closed) {
      h();
      return () => {};
    }
    this.closeHandlers.push(h);
    return () => {
      this.closeHandlers = this.closeHandlers.filter((x) => x !== h);
    };
  }

  onVideo(h: (s: MediaStream) => void): void {
    this.videoHandlers.push(h);
  }

  /** Anfitrião: começa a mandar o vídeo de um canvas (os mini-games). */
  sendCanvas(canvas: HTMLCanvasElement, fps = 30): void {
    const stream = canvas.captureStream(fps);
    for (const track of stream.getVideoTracks()) {
      track.contentHint = "motion";
      this.pc.addTrack(track, stream);
    }
  }

  get isOpen(): boolean {
    return !this.closed && this.game.readyState === "open";
  }

  private shutdown(): void {
    if (this.closed) return;
    this.closed = true;
    for (const h of this.closeHandlers) h();
    this.closeHandlers = [];
  }

  close(): void {
    try {
      this.game.close();
      this.fast.close();
      this.pc.close();
    } catch {
      /* já fechada */
    }
    this.shutdown();
  }
}
