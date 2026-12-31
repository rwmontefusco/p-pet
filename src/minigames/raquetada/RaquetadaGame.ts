import { other } from "../../core/match";
import type { PlayerIndex } from "../../core/types";
import { t } from "../../i18n/t";
import { MiniGame, P_COLORS } from "../_base/MiniGame";
import type { PlayerPointer } from "../_base/TouchRouter";
import { clamp } from "../_base/util";

const POINTS = 5;

/**
 * Raquetada (reflexo, campo compartilhado): cada um tem uma raquete na própria borda e arrasta para os
 * lados. A bolinha fica mais rápida a cada rebatida, e a borda da raquete manda ela de lado.
 * Quem fizer 5 pontos vence.
 */
export class RaquetadaGame extends MiniGame {
  protected override layout = "shared" as const;
  private pad: [number, number] = [0, 0];
  private target: [number, number] = [0, 0];
  private ball = { x: 0, y: 0, vx: 0, vy: 0 };
  private score: [number, number] = [0, 0];
  private pause = 0;
  private hits = 0;
  private aiErr: [number, number] = [0, 0];

  private get padW(): number {
    return this.w * 0.26;
  }
  private get padY(): [number, number] {
    return [this.H * 0.93, this.H * 0.07];
  }
  private get br(): number {
    return this.w * 0.03;
  }

  protected onStart(): void {
    this.pad = [this.w / 2, this.w / 2];
    this.target = [this.w / 2, this.w / 2];
    this.serve(this.mg.rng.int(0, 1) as PlayerIndex);
  }

  private serve(toward: PlayerIndex): void {
    const speed = this.H * 0.6;
    const ang = (this.mg.rng.next() - 0.5) * 0.8;
    this.ball = {
      x: this.w / 2,
      y: this.H / 2,
      vx: Math.sin(ang) * speed,
      vy: (toward === 0 ? 1 : -1) * Math.cos(ang) * speed,
    };
    this.hits = 0;
    this.pause = 0.7;
    this.aiErr = [(this.mg.rng.next() - 0.5) * this.padW, (this.mg.rng.next() - 0.5) * this.padW];
  }

  protected onPointer(e: PlayerPointer): void {
    if (e.kind === "up") return;
    if (e.key) return;
    this.target[e.player] = clamp(e.sx, this.padW / 2, this.w - this.padW / 2);
  }

  protected override onAuto(): void {
    for (const p of [0, 1] as PlayerIndex[]) {
      const coming = p === 0 ? this.ball.vy > 0 : this.ball.vy < 0;
      const want = coming ? this.ball.x + this.aiErr[p] : this.w / 2;
      this.target[p] = clamp(want, this.padW / 2, this.w - this.padW / 2);
    }
  }

  protected onUpdate(dt: number): void {
    const steps = Math.max(1, Math.ceil(dt / 0.005));
    for (let s = 0; s < steps && this.phase === "play"; s++) this.step(dt / steps);
  }

  private step(dt: number): void {
    const maxV = this.w * 3.2;
    for (const p of [0, 1] as PlayerIndex[]) {
      const d = this.target[p] - this.pad[p];
      this.pad[p] += clamp(d, -maxV * dt, maxV * dt);
    }
    if (this.pause > 0) {
      this.pause -= dt;
      return;
    }
    const b = this.ball;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    const r = this.br;
    if (b.x < r) {
      b.x = r;
      b.vx = Math.abs(b.vx);
    } else if (b.x > this.w - r) {
      b.x = this.w - r;
      b.vx = -Math.abs(b.vx);
    }
    for (const p of [0, 1] as PlayerIndex[]) {
      const py = this.padY[p];
      const moving = p === 0 ? b.vy > 0 : b.vy < 0;
      const reached = p === 0 ? b.y + r >= py - 6 && b.y < py + 6 : b.y - r <= py + 6 && b.y > py - 6;
      if (moving && reached && Math.abs(b.x - this.pad[p]) <= this.padW / 2 + r) {
        const off = clamp((b.x - this.pad[p]) / (this.padW / 2), -1, 1);
        this.hits++;
        const speed = Math.min(this.H * 1.6, Math.hypot(b.vx, b.vy) * 1.09);
        const ang = off * 1.0;
        b.vx = Math.sin(ang) * speed;
        b.vy = (p === 0 ? -1 : 1) * Math.cos(ang) * speed;
        b.y = p === 0 ? py - 6 - r : py + 6 + r;
        this.aiErr[other(p)] = (this.mg.rng.next() - 0.5) * this.padW * (1.5 + this.hits * 0.3);
      }
    }
    const out: PlayerIndex | null = b.y > this.H + r ? 0 : b.y < -r ? 1 : null;
    if (out !== null) {
      const scorer = other(out);
      this.score[scorer]++;
      this.feedback(scorer, "good", t("minigame.raquetada.point"));
      this.feedback(out, "bad", t("minigame.raquetada.missed"));
      if (this.score[scorer] >= POINTS) {
        this.finish(scorer);
        return;
      }
      this.serve(out);
    }
  }

  protected leader(): PlayerIndex | -1 {
    const [a, b] = this.score;
    return a === b ? -1 : a > b ? 0 : 1;
  }

  protected override drawWorld(): void {
    const g = this.ctx2d;
    this.fillGradient(0, 0, this.w, this.H, "#0b4553", "#16798c");
    g.fillStyle = "rgba(255,255,255,.25)";
    for (let x = 8; x < this.w; x += 26) g.fillRect(x, this.H / 2 - 2, 14, 4);
    g.strokeStyle = "rgba(255,255,255,.18)";
    g.lineWidth = 3;
    g.strokeRect(6, 6, this.w - 12, this.H - 12);
    for (const p of [0, 1] as PlayerIndex[]) {
      this.shadowed(() => {
        g.fillStyle = P_COLORS[p];
        g.beginPath();
        g.roundRect(this.pad[p] - this.padW / 2, this.padY[p] - 9, this.padW, 18, 9);
        g.fill();
      });
    }
    // Rastro da bolinha: mostra a direção e a velocidade.
    const b = this.ball;
    for (let i = 4; i >= 1; i--) {
      g.fillStyle = `rgba(255,210,63,${0.12 * (5 - i)})`;
      g.beginPath();
      g.arc(b.x - b.vx * 0.012 * i, b.y - b.vy * 0.012 * i, this.br * (1 - i * 0.12), 0, Math.PI * 2);
      g.fill();
    }
    this.shadowed(
      () => {
        g.fillStyle = "#ffd23f";
        g.beginPath();
        g.arc(b.x, b.y, this.br, 0, Math.PI * 2);
        g.fill();
      },
      14,
      0,
    );
  }

  protected drawHalf(p: PlayerIndex): void {
    this.text(`${this.score[p]} × ${this.score[other(p)]}`, this.w / 2, this.h * 0.55, 34, "#ffffff");
    this.text(
      t("minigame.raquetada.to", { n: POINTS }),
      this.w / 2,
      this.h * 0.68,
      14,
      "rgba(255,255,255,.7)",
      500,
    );
  }
}
