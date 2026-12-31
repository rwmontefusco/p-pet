import { sfx } from "../../app/audio";
import type { PlayerIndex } from "../../core/types";
import { t } from "../../i18n/t";
import { MiniGame, P_COLORS } from "../_base/MiniGame";
import type { PlayerPointer } from "../_base/TouchRouter";
import { segPoint } from "../_base/util";

const SECONDS = 40;
const REST = 0.5;
const UP = -0.45;

interface Flipper {
  a: number;
  w: number;
  held: boolean;
}

interface Table {
  x: number;
  y: number;
  vx: number;
  vy: number;
  wait: number;
  flip: [Flipper, Flipper];
  score: number;
  glow: number[];
}

/**
 * Fliperama (reflexo, simultâneo): cada um tem a sua mesinha de fliperama na metade. Toque do lado
 * esquerdo ou direito para bater a palheta daquele lado. Cada batida num pino vale 10 pontos.
 * Em 40 s, vence quem fizer mais pontos.
 */
export class FliperamaGame extends MiniGame {
  private tables: [Table, Table] = [this.blank(), this.blank()];
  private holds: [Map<number, 0 | 1>, Map<number, 0 | 1>] = [new Map(), new Map()];
  private autoRelease: [number, number] = [0, 0];

  private blank(): Table {
    return {
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      wait: 0,
      flip: [
        { a: REST, w: 0, held: false },
        { a: REST, w: 0, held: false },
      ],
      score: 0,
      glow: [0, 0, 0],
    };
  }

  private get r(): number {
    return Math.min(this.w, this.h) * 0.035;
  }
  private get flipLen(): number {
    return this.w * 0.24;
  }
  private pivots(): [{ x: number; y: number }, { x: number; y: number }] {
    return [
      { x: this.w * 0.2, y: this.h * 0.82 },
      { x: this.w * 0.8, y: this.h * 0.82 },
    ];
  }
  private bumpers(): { x: number; y: number; r: number }[] {
    const s = Math.min(this.w, this.h) * 0.075;
    return [
      { x: this.w * 0.3, y: this.h * 0.32, r: s },
      { x: this.w * 0.7, y: this.h * 0.32, r: s },
      { x: this.w * 0.5, y: this.h * 0.52, r: s },
    ];
  }

  protected onStart(): void {
    for (const p of [0, 1] as PlayerIndex[]) {
      this.tables[p] = this.blank();
      this.spawn(this.tables[p]);
    }
  }

  private spawn(tb: Table): void {
    tb.x = this.w * (0.35 + this.mg.rng.next() * 0.3);
    tb.y = this.h * 0.1;
    tb.vx = (this.mg.rng.next() - 0.5) * this.w * 0.8;
    tb.vy = 0;
    tb.wait = 0.5;
  }

  private tip(side: 0 | 1, a: number): { x: number; y: number } {
    const pv = this.pivots()[side];
    const L = this.flipLen;
    return side === 0
      ? { x: pv.x + Math.cos(a) * L, y: pv.y + Math.sin(a) * L }
      : { x: pv.x - Math.cos(a) * L, y: pv.y + Math.sin(a) * L };
  }

  protected onPointer(e: PlayerPointer): void {
    const tb = this.tables[e.player];
    if (e.key) {
      if (e.kind === "down") tb.flip[0].held = tb.flip[1].held = true;
      else if (e.kind === "up") tb.flip[0].held = tb.flip[1].held = false;
      return;
    }
    const holds = this.holds[e.player];
    if (e.kind === "down") holds.set(e.id, e.x < this.w / 2 ? 0 : 1);
    else if (e.kind === "up") holds.delete(e.id);
    else return;
    const sides = new Set(holds.values());
    tb.flip[0].held = sides.has(0);
    tb.flip[1].held = sides.has(1);
  }

  protected override onAuto(): void {
    for (const p of [0, 1] as PlayerIndex[]) {
      const tb = this.tables[p];
      if (this.elapsed > this.autoRelease[p]) tb.flip[0].held = tb.flip[1].held = false;
      if (tb.vy > 0 && tb.y > this.h * 0.68 && this.mg.rng.next() < 0.5) {
        const side = tb.x < this.w / 2 ? 0 : 1;
        tb.flip[side].held = true;
        this.autoRelease[p] = this.elapsed + 0.18;
      }
    }
  }

  protected onUpdate(dt: number): void {
    if (this.elapsed >= SECONDS) {
      this.finish(this.leader(), false);
      return;
    }
    const steps = Math.max(1, Math.ceil(dt / 0.002));
    for (const p of [0, 1] as PlayerIndex[]) for (let s = 0; s < steps; s++) this.step(p, dt / steps);
  }

  private step(p: PlayerIndex, dt: number): void {
    const tb = this.tables[p];
    for (const f of tb.flip) {
      const target = f.held ? UP : REST;
      const speed = f.held ? 22 : 9;
      const old = f.a;
      f.a += Math.max(-speed * dt, Math.min(speed * dt, target - f.a));
      f.w = (f.a - old) / dt;
    }
    for (let i = 0; i < tb.glow.length; i++) tb.glow[i] = Math.max(0, tb.glow[i]! - dt * 3);
    if (tb.wait > 0) {
      tb.wait -= dt;
      return;
    }
    const r = this.r;
    tb.vy += this.h * 1.5 * dt;
    tb.x += tb.vx * dt;
    tb.y += tb.vy * dt;
    if (tb.x < r) {
      tb.x = r;
      tb.vx = Math.abs(tb.vx) * 0.8;
    } else if (tb.x > this.w - r) {
      tb.x = this.w - r;
      tb.vx = -Math.abs(tb.vx) * 0.8;
    }
    if (tb.y < r) {
      tb.y = r;
      tb.vy = Math.abs(tb.vy) * 0.8;
    }
    // Guias inclinadas que levam a bolinha até as palhetas.
    const [pl, pr] = this.pivots();
    this.collideSeg(tb, 0, this.h * 0.64, pl.x, pl.y, 5, 0, 0);
    this.collideSeg(tb, this.w, this.h * 0.64, pr.x, pr.y, 5, 0, 0);
    for (const side of [0, 1] as const) {
      const pv = this.pivots()[side];
      const tp = this.tip(side, tb.flip[side].a);
      this.collideSeg(tb, pv.x, pv.y, tp.x, tp.y, 7, tb.flip[side].w, side);
    }
    this.bumpers().forEach((b, i) => {
      const dx = tb.x - b.x;
      const dy = tb.y - b.y;
      const d = Math.hypot(dx, dy);
      if (d >= b.r + r || d === 0) return;
      const nx = dx / d;
      const ny = dy / d;
      tb.x = b.x + nx * (b.r + r);
      tb.y = b.y + ny * (b.r + r);
      const sp = Math.max(this.h * 1.2, Math.hypot(tb.vx, tb.vy));
      tb.vx = nx * sp;
      tb.vy = ny * sp;
      tb.score += 10;
      tb.glow[i] = 1;
      // Sem clarão: os pinos batem toda hora e o clarão cobriria a mesa. Só o pino acende e toca.
      sfx("hop");
    });
    if (tb.y > this.h + r * 2) {
      this.feedback(p, "bad", t("minigame.fliperama.drain"), { x: this.w / 2, y: this.h * 0.7 });
      this.spawn(tb);
    }
  }

  /** Bolinha contra um segmento grosso que pode estar girando em torno de (ax, ay) com velocidade w. */
  private collideSeg(
    tb: Table,
    ax: number,
    ay: number,
    bx: number,
    by: number,
    thick: number,
    w: number,
    side: 0 | 1,
  ): void {
    const r = this.r;
    const s = segPoint(tb.x, tb.y, ax, ay, bx, by);
    if (s.d >= r + thick || s.d === 0) return;
    const nx = (tb.x - s.x) / s.d;
    const ny = (tb.y - s.y) / s.d;
    tb.x = s.x + nx * (r + thick);
    tb.y = s.y + ny * (r + thick);
    const dx = s.x - ax;
    const dy = s.y - ay;
    const svx = side === 0 ? -dy * w : dy * w;
    const svy = side === 0 ? dx * w : -dx * w;
    const rvx = tb.vx - svx;
    const rvy = tb.vy - svy;
    const vn = rvx * nx + rvy * ny;
    if (vn >= 0) return;
    const e = 0.45;
    tb.vx = rvx - (1 + e) * vn * nx + svx;
    tb.vy = rvy - (1 + e) * vn * ny + svy;
  }

  protected leader(): PlayerIndex | -1 {
    const a = this.tables[0].score;
    const b = this.tables[1].score;
    return a === b ? -1 : a > b ? 0 : 1;
  }

  protected drawHalf(p: PlayerIndex): void {
    const g = this.ctx2d;
    const tb = this.tables[p];
    this.fillGradient(0, 0, this.w, this.h, "#141d3b", "#2c4180");
    const [pl, pr] = this.pivots();
    g.strokeStyle = "#7ee8fa";
    g.lineWidth = 8;
    g.lineCap = "round";
    g.beginPath();
    g.moveTo(0, this.h * 0.64);
    g.lineTo(pl.x, pl.y);
    g.moveTo(this.w, this.h * 0.64);
    g.lineTo(pr.x, pr.y);
    g.stroke();
    this.bumpers().forEach((b, i) => {
      g.save();
      g.shadowColor = tb.glow[i]! > 0 ? "#ffd23f" : "rgba(255,107,90,.6)";
      g.shadowBlur = 10 + tb.glow[i]! * 24;
      g.fillStyle = tb.glow[i]! > 0 ? "#ffd23f" : "#ff6b5a";
      g.beginPath();
      g.arc(b.x, b.y, b.r * (1 + tb.glow[i]! * 0.15), 0, Math.PI * 2);
      g.fill();
      g.restore();
      g.fillStyle = "#fff";
      g.beginPath();
      g.arc(b.x, b.y, b.r * 0.4, 0, Math.PI * 2);
      g.fill();
    });
    g.strokeStyle = P_COLORS[p];
    g.lineWidth = 14;
    for (const side of [0, 1] as const) {
      const pv = this.pivots()[side];
      const tp = this.tip(side, tb.flip[side].a);
      g.beginPath();
      g.moveTo(pv.x, pv.y);
      g.lineTo(tp.x, tp.y);
      g.stroke();
    }
    this.shadowed(
      () => {
        g.fillStyle = "#e8f7fb";
        g.beginPath();
        g.arc(tb.x, tb.y, this.r, 0, Math.PI * 2);
        g.fill();
      },
      12,
      0,
    );
    const left = Math.max(0, Math.ceil(SECONDS - this.elapsed));
    this.text(`${tb.score}`, this.w * 0.5, this.h * 0.1, 30, "#ffffff");
    this.text(
      t("minigame.seconds_left", { n: left }),
      this.w * 0.5,
      this.h * 0.17,
      14,
      "rgba(255,255,255,.7)",
      500,
    );
  }
}
