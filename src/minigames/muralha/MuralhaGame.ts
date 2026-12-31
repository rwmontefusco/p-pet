import { other } from "../../core/match";
import type { PlayerIndex } from "../../core/types";
import { t } from "../../i18n/t";
import { MiniGame, P_COLORS } from "../_base/MiniGame";
import type { PlayerPointer } from "../_base/TouchRouter";
import { clamp } from "../_base/util";

const HP = 3;
const COLS = 8;
const FIRE_EVERY = 0.5;

interface Shot {
  x: number;
  y: number;
  from: PlayerIndex;
}

interface Brick {
  x: number;
  y: number;
  alive: boolean;
}

/**
 * Muralha (tiro, campo compartilhado): cada um tem um canhãozinho atrás de uma muralha de tijolos.
 * Arraste para os lados; ele atira sozinho. Derrube a muralha do rival e acerte o canhão dele 3 vezes.
 * No meio passam nuvens que seguram os tiros.
 */
export class MuralhaGame extends MiniGame {
  protected override layout = "shared" as const;
  private x: [number, number] = [0, 0];
  private target: [number, number] = [0, 0];
  private hp: [number, number] = [HP, HP];
  private shots: Shot[] = [];
  private bricks: [Brick[], Brick[]] = [[], []];
  private clouds: { x: number; v: number }[] = [];
  private cool: [number, number] = [0, 0];
  private blink: [number, number] = [0, 0];
  private autoGoal: [number, number] = [0, 0];

  private get cw(): number {
    return this.w * 0.16;
  }
  private cy(p: PlayerIndex): number {
    return p === 0 ? this.H * 0.92 : this.H * 0.08;
  }
  private get bw(): number {
    return this.w / COLS;
  }
  private get bh(): number {
    return this.H * 0.025;
  }

  protected onStart(): void {
    this.x = [this.w / 2, this.w / 2];
    this.target = [this.w / 2, this.w / 2];
    for (const p of [0, 1] as PlayerIndex[]) {
      const rows = p === 0 ? [this.H * 0.78, this.H * 0.81] : [this.H * 0.19, this.H * 0.22];
      this.bricks[p] = rows.flatMap((y) =>
        Array.from({ length: COLS }, (_, c) => ({ x: c * this.bw, y: y - this.bh / 2, alive: true })),
      );
    }
    this.clouds = [0, 1, 2].map((i) => ({
      x: this.w * (0.15 + i * 0.35),
      v: (i % 2 ? -1 : 1) * this.w * (0.18 + this.mg.rng.next() * 0.1),
    }));
    this.cool = [0.4, 0.65];
    this.autoGoal = [this.w * this.mg.rng.next(), this.w * this.mg.rng.next()];
  }

  protected onPointer(e: PlayerPointer): void {
    if (e.kind === "up" || e.key) return;
    this.target[e.player] = clamp(e.sx, this.cw / 2, this.w - this.cw / 2);
  }

  protected override onAuto(): void {
    for (const p of [0, 1] as PlayerIndex[]) {
      if (Math.abs(this.x[p] - this.autoGoal[p]) < 6 || this.mg.rng.next() < 0.01) {
        const rival = this.x[other(p)];
        this.autoGoal[p] = clamp(
          rival + (this.mg.rng.next() - 0.5) * this.w * 0.5,
          this.cw / 2,
          this.w - this.cw / 2,
        );
      }
      this.target[p] = this.autoGoal[p];
    }
  }

  protected onUpdate(dt: number): void {
    const maxV = this.w * 1.6;
    for (const p of [0, 1] as PlayerIndex[]) {
      this.x[p] += clamp(this.target[p] - this.x[p], -maxV * dt, maxV * dt);
      this.blink[p] = Math.max(0, this.blink[p] - dt);
      this.cool[p] -= dt;
      if (this.cool[p] <= 0) {
        this.cool[p] = FIRE_EVERY;
        this.shots.push({ x: this.x[p], y: this.cy(p) + (p === 0 ? -20 : 20), from: p });
      }
    }
    for (const c of this.clouds) {
      c.x += c.v * dt;
      if (c.x < this.w * 0.08 || c.x > this.w * 0.92) c.v = -c.v;
    }
    const v = this.H * 0.75;
    const cloudR = this.w * 0.07;
    this.shots = this.shots.filter((s) => {
      s.y += (s.from === 0 ? -1 : 1) * v * dt;
      if (s.y < 0 || s.y > this.H) return false;
      if (Math.abs(s.y - this.H / 2) < cloudR * 0.6 && this.clouds.some((c) => Math.abs(c.x - s.x) < cloudR))
        return false;
      const rival = other(s.from);
      const hitBrick = this.bricks[rival].find(
        (b) => b.alive && s.x >= b.x && s.x <= b.x + this.bw && s.y >= b.y && s.y <= b.y + this.bh,
      );
      if (hitBrick) {
        hitBrick.alive = false;
        return false;
      }
      if (Math.abs(s.y - this.cy(rival)) < 18 && Math.abs(s.x - this.x[rival]) < this.cw / 2) {
        this.hp[rival]--;
        this.blink[rival] = 0.5;
        this.feedback(rival, "bad", t("minigame.muralha.hit"));
        this.feedback(s.from, "good", t("minigame.muralha.got"));
        if (this.hp[rival] <= 0) this.finish(s.from);
        return false;
      }
      return true;
    });
  }

  protected leader(): PlayerIndex | -1 {
    const [a, b] = this.hp;
    if (a !== b) return a > b ? 0 : 1;
    const ba = this.bricks[0].filter((x) => x.alive).length;
    const bb = this.bricks[1].filter((x) => x.alive).length;
    return ba === bb ? -1 : ba > bb ? 0 : 1;
  }

  protected override drawWorld(): void {
    const g = this.ctx2d;
    this.fillGradient(0, 0, this.w, this.H, "#bfe6f7", "#86cbe8");
    for (const p of [0, 1] as PlayerIndex[]) {
      g.fillStyle = p === 0 ? "#d9e8ff" : "#ffdede";
      g.fillRect(0, p === 0 ? this.H * 0.74 : 0, this.w, this.H * 0.26);
      for (const b of this.bricks[p]) {
        if (!b.alive) continue;
        g.fillStyle = "#c0603c";
        g.fillRect(b.x + 1, b.y + 1, this.bw - 2, this.bh - 2);
      }
      if (this.blink[p] > 0 && Math.floor(this.blink[p] * 12) % 2) continue;
      const y = this.cy(p);
      this.shadowed(() => {
        g.fillStyle = P_COLORS[p];
        g.beginPath();
        g.roundRect(this.x[p] - this.cw / 2, y - 14, this.cw, 28, 12);
        g.fill();
        g.fillRect(this.x[p] - 6, p === 0 ? y - 30 : y + 10, 12, 20);
      });
    }
    g.fillStyle = "#ffffff";
    const cr = this.w * 0.07;
    for (const c of this.clouds) {
      g.beginPath();
      g.arc(c.x - cr * 0.5, this.H / 2, cr * 0.6, 0, Math.PI * 2);
      g.arc(c.x + cr * 0.5, this.H / 2, cr * 0.6, 0, Math.PI * 2);
      g.arc(c.x, this.H / 2 - cr * 0.3, cr * 0.7, 0, Math.PI * 2);
      g.fill();
    }
    g.save();
    for (const s of this.shots) {
      g.shadowColor = P_COLORS[s.from];
      g.shadowBlur = 10;
      g.fillStyle = P_COLORS[s.from];
      g.beginPath();
      g.arc(s.x, s.y, 6, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
  }

  protected drawHalf(p: PlayerIndex): void {
    const hearts = "♥".repeat(this.hp[p]) + "♡".repeat(HP - this.hp[p]);
    this.text(hearts, this.w * 0.18, this.h * 0.975, 20, "#d62828");
    this.text(`${"♥".repeat(this.hp[other(p)])}`, this.w * 0.82, this.h * 0.975, 14, "rgba(214,40,40,.6)");
  }
}
