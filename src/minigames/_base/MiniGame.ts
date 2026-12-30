import { sfx } from "../../app/audio";
import { BALANCE } from "../../content/balance";
import type { MiniGameDef } from "../../content/minigames";
import type { Rng } from "../../core/rng";
import type { CharacterId, MiniGameResult, PlayerIndex } from "../../core/types";
import { t } from "../../i18n/t";
import { animalSvg } from "../../ui/icons";
import { type PlayerPointer, TouchRouter } from "./TouchRouter";

export const P_COLORS = ["#2f7cf6", "#f04848"] as const;
export const P_SOFT = ["#d9e8ff", "#ffdede"] as const;
export const INK = "#0d3446";

export interface MiniGameContext {
  canvas: HTMLCanvasElement;
  def: MiniGameDef;
  characters: [CharacterId, CharacterId];
  rng: Rng;
  /** Modo de teste: o próprio jogo simula os toques. */
  auto: boolean;
  /** >1 acelera timers (testes e2e). */
  speed: number;
  /**
   * Partida em dois aparelhos: este aparelho é o jogador 1 e `remote` entrega os toques do jogador 2,
   * com u, v de 0 a 1 sobre este canvas. Devolve a função que para de ouvir.
   */
  net?: { remote: (cb: (p: RemotePointer) => void) => () => void };
  /** Treino: a base preenche este objeto com pausar, continuar e sair, para os botões da tela. */
  controls?: MiniGameControls;
}

export interface MiniGameControls {
  pause?: () => void;
  resume?: () => void;
  quit?: () => void;
  isPaused?: () => boolean;
}

export interface RemotePointer {
  k: "down" | "move" | "up";
  u: number;
  v: number;
  i: number;
}

/**
 * split: cada jogador na sua metade (o jogador 2 girado 180°).
 * shared: um campo só na tela inteira (jogador 1 embaixo) + placar por metade.
 * turns: a tela inteira gira para o jogador da vez.
 */
export type Layout = "split" | "shared" | "turns";
type Phase = "intro" | "play" | "outro";

interface Floater {
  text: string;
  color: string;
  x: number;
  y: number;
  age: number;
}

export function svgImage(svg: string): HTMLImageElement | null {
  if (typeof Image === "undefined") return null;
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" '))}`;
  return img;
}

/**
 * Base de todo mini-game. Cuida de canvas, DPR, layout, instrução de 3 s, teto de 90 s, tela de
 * resultado e do feedback (acerto, erro, tremida, vibração). O mini-game só implementa os ganchos
 * e chama `finish(vencedor)`. O único contrato com o resto do jogo é `play()` → Promise<MiniGameResult>.
 */
export abstract class MiniGame {
  protected ctx2d: CanvasRenderingContext2D;
  protected layout: Layout = "split";
  /** Largura da tela. */
  protected w = 0;
  /** Altura de cada metade. */
  protected h = 0;
  /** Altura da tela inteira. */
  protected H = 0;
  protected elapsed = 0;
  protected phase: Phase = "intro";
  private phaseTime = 0;
  private router: TouchRouter | null = null;
  private offNet: (() => void) | null = null;
  private paused = false;
  private resolve: ((r: MiniGameResult) => void) | null = null;
  private result: MiniGameResult | null = null;
  private raf = 0;
  private lastTs = 0;
  private onResize = () => this.resize();
  private flash: [{ c: string; a: number }, { c: string; a: number }] = [
    { c: "#fff", a: 0 },
    { c: "#fff", a: 0 },
  ];
  private shake: [number, number] = [0, 0];
  private floaters: [Floater[], Floater[]] = [[], []];
  protected faces: (HTMLImageElement | null)[];

  constructor(protected mg: MiniGameContext) {
    this.ctx2d = mg.canvas.getContext("2d")!;
    this.faces = mg.characters.map((c) => svgImage(animalSvg(c)));
  }

  // ---- ganchos do mini-game ----
  protected abstract onStart(): void;
  protected abstract onUpdate(dt: number): void;
  /** split: a metade inteira. shared: só o placar/mensagens da metade. Coordenadas 0..w, 0..h. */
  protected abstract drawHalf(p: PlayerIndex): void;
  protected abstract onPointer(e: PlayerPointer): void;
  /** Quem está na frente, para o teto de 90 s. -1 = empate. */
  protected abstract leader(): PlayerIndex | -1;
  /** shared: o campo, em coordenadas de tela (0..w, 0..H), jogador 1 embaixo. */
  protected drawWorld(): void {}
  /** turns: a tela de quem joga, já girada para ele (0..w, 0..H). */
  protected drawTurn(_p: PlayerIndex): void {}
  /** turns: de quem é a vez. */
  protected currentTurn(): PlayerIndex {
    return 0;
  }
  /** Simula toques no modo auto. */
  protected onAuto(_dt: number): void {}

  play(): Promise<MiniGameResult> {
    this.resize();
    window.addEventListener("resize", this.onResize);
    const mode =
      this.layout === "turns"
        ? ({ kind: "turns", current: () => this.currentTurn() } as const)
        : ({ kind: "split" } as const);
    this.router = new TouchRouter(
      this.mg.canvas,
      mode,
      (e) => {
        if (this.phase === "play" && !this.paused) this.onPointer(e);
      },
      !!this.mg.net,
    );
    this.offNet =
      this.mg.net?.remote((p) => {
        const r = this.mg.canvas.getBoundingClientRect();
        this.router?.inject(p.k, p.u * r.width, p.v * r.height, p.i);
      }) ?? null;
    const c = this.mg.controls;
    if (c) {
      c.pause = () => {
        this.paused = true;
      };
      c.resume = () => {
        this.paused = false;
      };
      c.isPaused = () => this.paused;
      c.quit = () => {
        if (!this.resolve) return;
        this.dispose();
        this.resolve({ winner: -1, seconds: Math.round(this.elapsed * 10) / 10, hitCap: false, quit: true });
        this.resolve = null;
      };
    }
    this.onStart();
    this.lastTs = performance.now();
    this.raf = requestAnimationFrame((ts) => this.frame(ts));
    return new Promise((r) => {
      this.resolve = r;
    });
  }

  protected finish(winner: PlayerIndex | -1, hitCap = false): void {
    if (this.phase !== "play") return;
    this.result = { winner, seconds: Math.round(this.elapsed * 10) / 10, hitCap };
    if (winner !== -1) {
      this.feedback(winner, "good");
      this.feedback(winner === 0 ? 1 : 0, "bad");
    }
    this.setPhase("outro");
  }

  /**
   * Feedback de acerto ou erro para um jogador: clarão na metade dele, texto que sobe,
   * tremida e vibração no erro. Use em todo ponto ganho, perdido, erro ou tempo esgotado.
   */
  protected feedback(p: PlayerIndex, kind: "good" | "bad", text = "", at?: { x: number; y: number }): void {
    const good = kind === "good";
    this.flash[p] = { c: good ? "#ffd23f" : "#ff3b3b", a: good ? 0.45 : 0.55 };
    if (!good) {
      this.shake[p] = 1;
      try {
        navigator.vibrate?.(90);
      } catch {
        /* sem vibração */
      }
    }
    sfx(good ? "coin" : "lose");
    if (text) {
      const h = this.layout === "turns" ? this.H : this.h;
      this.floaters[p].push({
        text: good ? `✓ ${text}` : `✕ ${text}`,
        color: good ? "#1f9d55" : "#d62828",
        x: at?.x ?? this.w / 2,
        y: at?.y ?? h * 0.5,
        age: 0,
      });
    }
  }

  private setPhase(p: Phase): void {
    this.phase = p;
    this.phaseTime = 0;
  }

  private frame(ts: number): void {
    if (this.paused) {
      this.lastTs = ts;
      this.draw();
      this.drawPaused();
      this.raf = requestAnimationFrame((t2) => this.frame(t2));
      return;
    }
    const real = Math.min(0.05, (ts - this.lastTs) / 1000);
    const dt = real * this.mg.speed;
    this.lastTs = ts;
    this.phaseTime += dt;
    for (const p of [0, 1] as PlayerIndex[]) {
      this.flash[p].a = Math.max(0, this.flash[p].a - real * 1.6);
      this.shake[p] = Math.max(0, this.shake[p] - real * 3);
      for (const f of this.floaters[p]) f.age += real;
      this.floaters[p] = this.floaters[p].filter((f) => f.age < 1.2);
    }
    if (this.phase === "intro" && this.phaseTime > 3) this.setPhase("play");
    else if (this.phase === "play") {
      this.elapsed += dt;
      if (this.mg.auto) this.onAuto(dt);
      this.onUpdate(dt);
      if (this.phase === "play" && this.elapsed >= BALANCE.minigame.capSeconds)
        this.finish(this.leader(), true);
    } else if (this.phase === "outro" && this.phaseTime > 2.2) {
      this.dispose();
      this.resolve?.(this.result!);
      return;
    }
    this.draw();
    this.raf = requestAnimationFrame((t2) => this.frame(t2));
  }

  private resize(): void {
    const c = this.mg.canvas;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const r = c.getBoundingClientRect();
    c.width = Math.round(r.width * dpr);
    c.height = Math.round(r.height * dpr);
    this.w = r.width;
    this.H = r.height;
    this.h = r.height / 2;
  }

  private dpr(): number {
    return Math.min(window.devicePixelRatio || 1, 2);
  }

  /** Transform de uma metade: jogador 1 embaixo, jogador 2 em cima girado 180°. */
  private halfTransform(p: PlayerIndex): void {
    const g = this.ctx2d;
    const d = this.dpr();
    g.setTransform(d, 0, 0, d, 0, 0);
    const s = this.shake[p] * 8;
    const jx = s ? (Math.random() - 0.5) * s : 0;
    const jy = s ? (Math.random() - 0.5) * s : 0;
    if (p === 0) g.translate(jx, this.h + jy);
    else {
      g.translate(this.w + jx, this.h + jy);
      g.rotate(Math.PI);
    }
  }

  private draw(): void {
    const g = this.ctx2d;
    const d = this.dpr();
    const turnsPlay = this.layout === "turns" && this.phase === "play";

    if (turnsPlay) {
      const p = this.currentTurn();
      g.save();
      g.setTransform(d, 0, 0, d, 0, 0);
      const s = this.shake[p] * 8;
      if (p === 1) {
        g.translate(this.w, this.H);
        g.rotate(Math.PI);
      }
      if (s) g.translate((Math.random() - 0.5) * s, (Math.random() - 0.5) * s);
      g.fillStyle = P_SOFT[p];
      g.fillRect(0, 0, this.w, this.H);
      this.drawTurn(p);
      this.drawFx(p, this.w, this.H);
      g.restore();
      return;
    }

    if (this.layout === "shared") {
      g.save();
      g.setTransform(d, 0, 0, d, 0, 0);
      this.drawWorld();
      g.restore();
    }

    for (const p of [0, 1] as PlayerIndex[]) {
      g.save();
      this.halfTransform(p);
      g.beginPath();
      g.rect(0, 0, this.w, this.h);
      g.clip();
      if (this.layout !== "shared") {
        g.fillStyle = P_SOFT[p];
        g.fillRect(0, 0, this.w, this.h);
      }
      if (this.layout === "turns") this.drawTurnWaiting(p);
      else this.drawHalf(p);
      this.drawFx(p, this.w, this.h);
      if (this.phase === "intro") this.drawIntro(p);
      if (this.phase === "outro") this.drawOutro(p);
      g.restore();
    }
    if (this.layout !== "shared") {
      g.setTransform(d, 0, 0, d, 0, 0);
      g.fillStyle = INK;
      g.fillRect(0, this.h - 3, this.w, 6);
    }
  }

  /** Tela de pausa: escurece tudo e escreve Pausado nas duas metades, cada uma virada para o seu jogador. */
  private drawPaused(): void {
    const g = this.ctx2d;
    const d = this.dpr();
    g.save();
    g.setTransform(d, 0, 0, d, 0, 0);
    g.fillStyle = "rgba(13,52,70,.6)";
    g.fillRect(0, 0, this.w, this.H);
    g.restore();
    for (const p of [0, 1] as PlayerIndex[]) {
      g.save();
      this.halfTransform(p);
      this.text(t("minigame.paused"), this.w / 2, this.h * 0.5, 34, "#ffffff");
      g.restore();
    }
  }

  private drawTurnWaiting(p: PlayerIndex): void {
    this.drawFace(p, this.w / 2, this.h * 0.35, 80, "happy");
  }

  private drawFx(p: PlayerIndex, w: number, h: number): void {
    const g = this.ctx2d;
    const f = this.flash[p];
    if (f.a > 0) {
      g.globalAlpha = f.a;
      g.fillStyle = f.c;
      g.fillRect(0, 0, w, h);
      g.globalAlpha = 1;
    }
    for (const fl of this.floaters[p]) {
      g.globalAlpha = Math.max(0, 1 - fl.age / 1.2);
      const size = 30 + Math.min(1, fl.age * 6) * 6;
      g.lineWidth = 6;
      g.strokeStyle = "#fff";
      g.font = `700 ${size}px Fredoka, system-ui, sans-serif`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      const y = fl.y - fl.age * 70;
      g.strokeText(fl.text, fl.x, y);
      g.fillStyle = fl.color;
      g.fillText(fl.text, fl.x, y);
      g.globalAlpha = 1;
    }
  }

  /** Rosto do bicho do jogador. `mood` sad desenha uma lágrima. */
  protected drawFace(
    p: PlayerIndex,
    x: number,
    y: number,
    size: number,
    mood: "happy" | "sad" = "happy",
  ): void {
    const img = this.faces[p];
    const g = this.ctx2d;
    if (img?.complete && img.naturalWidth) g.drawImage(img, x - size / 2, y - size / 2, size, size);
    else {
      g.fillStyle = P_COLORS[p];
      g.beginPath();
      g.arc(x, y, size * 0.35, 0, Math.PI * 2);
      g.fill();
    }
    if (mood === "sad") {
      g.fillStyle = "#5bc0ff";
      g.beginPath();
      g.ellipse(x - size * 0.13, y + size * 0.12, size * 0.04, size * 0.07, 0, 0, Math.PI * 2);
      g.fill();
    }
  }

  private drawIntro(p: PlayerIndex): void {
    const g = this.ctx2d;
    g.fillStyle = "rgba(255,255,255,.94)";
    g.fillRect(0, 0, this.w, this.h);
    this.drawFace(p, this.w / 2, this.h * 0.17, 64);
    this.text(t(this.mg.def.nameKey), this.w / 2, this.h * 0.36, 30, P_COLORS[p]);
    this.wrap(t(this.mg.def.instructionKey), this.w / 2, this.h * 0.52, 18, INK);
    const left = Math.ceil(3 - this.phaseTime);
    this.text(
      left > 0 ? `${t("minigame.ready")} ${left}` : t("minigame.go"),
      this.w / 2,
      this.h * 0.82,
      34,
      INK,
    );
  }

  private drawOutro(p: PlayerIndex): void {
    const g = this.ctx2d;
    const r = this.result!;
    const won = r.winner === p;
    const tie = r.winner === -1;
    g.fillStyle = tie ? "rgba(255,255,255,.92)" : won ? "rgba(255,210,63,.94)" : "rgba(13,52,70,.86)";
    g.fillRect(0, 0, this.w, this.h);
    const bounce = won ? Math.abs(Math.sin(this.phaseTime * 6)) * 14 : 0;
    this.drawFace(p, this.w / 2, this.h * 0.36 - bounce, 96, won || tie ? "happy" : "sad");
    const msg = tie ? t("minigame.tie") : won ? t("minigame.win") : t("minigame.lose");
    this.text(msg, this.w / 2, this.h * 0.66, 34, won || tie ? INK : "#ffffff");
    if (r.hitCap)
      this.text(t("minigame.timeout"), this.w / 2, this.h * 0.8, 18, won || tie ? INK : "#ffffff", 500);
    if (won) {
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2 + this.phaseTime * 2;
        const rr = 70 + this.phaseTime * 120;
        g.fillStyle = i % 2 ? "#ff6b5a" : "#2f7cf6";
        g.fillRect(this.w / 2 + Math.cos(a) * rr, this.h * 0.36 + Math.sin(a) * rr * 0.6, 8, 8);
      }
    }
  }

  protected text(s: string, x: number, y: number, size: number, color: string, weight = 700): void {
    const g = this.ctx2d;
    g.fillStyle = color;
    g.font = `${weight} ${size}px Fredoka, system-ui, sans-serif`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(s, x, y);
  }

  protected wrap(s: string, x: number, y: number, size: number, color: string): void {
    const g = this.ctx2d;
    g.font = `500 ${size}px Fredoka, system-ui, sans-serif`;
    const max = this.w * 0.82;
    const lines: string[] = [];
    let line = "";
    for (const word of s.split(" ")) {
      const test = line ? `${line} ${word}` : word;
      if (g.measureText(test).width > max && line) {
        lines.push(line);
        line = word;
      } else line = test;
    }
    lines.push(line);
    lines.forEach((l, i) => {
      this.text(l, x, y + i * size * 1.3, size, color, 500);
    });
  }

  /** Placar em bolinhas, no topo da metade. */
  protected dots(p: PlayerIndex, score: number, total: number, y = this.h * 0.1): void {
    const g = this.ctx2d;
    for (let i = 0; i < total; i++) {
      g.beginPath();
      g.arc(this.w / 2 + (i - (total - 1) / 2) * 32, y, 11, 0, Math.PI * 2);
      g.fillStyle = i < score ? P_COLORS[p] : "rgba(13,52,70,.15)";
      g.fill();
    }
  }

  private dispose(): void {
    cancelAnimationFrame(this.raf);
    window.removeEventListener("resize", this.onResize);
    this.router?.dispose();
    this.router = null;
    this.offNet?.();
    this.offNet = null;
  }
}
