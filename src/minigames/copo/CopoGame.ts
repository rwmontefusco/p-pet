import type { PlayerIndex } from "../../core/types";
import { t } from "../../i18n/t";
import { INK, MiniGame, P_COLORS } from "../_base/MiniGame";
import type { PlayerPointer } from "../_base/TouchRouter";
import { clamp } from "../_base/util";

interface Cup {
  x: number;
  y: number;
  in: boolean;
}

interface Ball {
  sx: number;
  sy: number;
  tx: number;
  ty: number;
  t: number;
}

const FLIGHT = 0.55;

/**
 * Bolinha no Copo (mira, simultâneo): 6 copinhos em triângulo no fundo da sua metade. Deslize o dedo
 * para cima para jogar a bolinha: a direção e o tamanho do gesto dizem onde ela cai.
 * Quem acertar os 6 primeiro vence.
 */
export class CopoGame extends MiniGame {
  private cups: [Cup[], Cup[]] = [[], []];
  private ball: [Ball | null, Ball | null] = [null, null];
  private drag: [{ x: number; y: number } | null, { x: number; y: number } | null] = [null, null];
  private aim: [{ x: number; y: number } | null, { x: number; y: number } | null] = [null, null];
  private autoAt: [number, number] = [0.6, 0.9];

  private get cupR(): number {
    return Math.min(this.w * 0.075, this.h * 0.07);
  }

  protected onStart(): void {
    const r = this.cupR;
    for (const p of [0, 1] as PlayerIndex[]) {
      const cups: Cup[] = [];
      for (let row = 0; row < 3; row++)
        for (let i = 0; i <= row; i++)
          cups.push({
            x: this.w / 2 + (i - row / 2) * r * 2.2,
            y: this.h * 0.14 + row * r * 1.95,
            in: false,
          });
      this.cups[p] = cups;
    }
    this.autoAt = [0.6 + this.mg.rng.next() * 0.5, 0.6 + this.mg.rng.next() * 0.5];
  }

  private left(p: PlayerIndex): number {
    return this.cups[p].filter((c) => !c.in).length;
  }

  /** Onde a bolinha cai para um gesto (dx, dy) começado em (x, y). */
  private landing(x: number, y: number, dx: number, dy: number): { x: number; y: number } {
    const k = 1.9;
    return { x: clamp(x + dx * k, 0, this.w), y: clamp(y + dy * k, -this.h * 0.1, this.h) };
  }

  private throw(p: PlayerIndex, tx: number, ty: number): void {
    if (this.ball[p]) return;
    const spread = this.w * 0.025;
    this.ball[p] = {
      sx: this.w / 2,
      sy: this.h * 0.88,
      tx: tx + (this.mg.rng.next() - 0.5) * spread,
      ty: ty + (this.mg.rng.next() - 0.5) * spread,
      t: 0,
    };
  }

  protected onPointer(e: PlayerPointer): void {
    const p = e.player;
    if (e.key && e.kind === "down") {
      const cup = this.cups[p].find((c) => !c.in);
      if (cup) this.throw(p, cup.x, cup.y);
      return;
    }
    if (e.kind === "down") {
      this.drag[p] = { x: e.x, y: e.y };
      return;
    }
    const d = this.drag[p];
    if (!d) return;
    const dx = e.x - d.x;
    const dy = e.y - d.y;
    if (e.kind === "move") {
      this.aim[p] = dy < -10 ? this.landing(this.w / 2, this.h * 0.88, dx, dy) : null;
      return;
    }
    this.drag[p] = null;
    this.aim[p] = null;
    if (dy > -25) return;
    const l = this.landing(this.w / 2, this.h * 0.88, dx, dy);
    this.throw(p, l.x, l.y);
  }

  protected override onAuto(): void {
    for (const p of [0, 1] as PlayerIndex[]) {
      if (this.ball[p] || this.elapsed < this.autoAt[p]) continue;
      const cups = this.cups[p].filter((c) => !c.in);
      const cup = this.mg.rng.pick(cups);
      const miss = this.cupR * 2.2;
      this.throw(p, cup.x + (this.mg.rng.next() - 0.5) * miss, cup.y + (this.mg.rng.next() - 0.5) * miss);
      this.autoAt[p] = this.elapsed + FLIGHT + 0.4 + this.mg.rng.next() * 0.6;
    }
  }

  protected onUpdate(dt: number): void {
    for (const p of [0, 1] as PlayerIndex[]) {
      const b = this.ball[p];
      if (!b) continue;
      b.t += dt / FLIGHT;
      if (b.t < 1) continue;
      this.ball[p] = null;
      const cup = this.cups[p].find((c) => !c.in && Math.hypot(c.x - b.tx, c.y - b.ty) < this.cupR * 0.95);
      if (cup) {
        cup.in = true;
        this.feedback(p, "good", t("minigame.copo.in"), { x: cup.x, y: cup.y + this.cupR * 2 });
        if (this.left(p) === 0) {
          this.finish(p);
          return;
        }
      } else this.feedback(p, "bad", t("minigame.copo.miss"), { x: b.tx, y: Math.max(40, b.ty) });
    }
  }

  protected leader(): PlayerIndex | -1 {
    const a = this.left(0);
    const b = this.left(1);
    return a === b ? -1 : a < b ? 0 : 1;
  }

  protected drawHalf(p: PlayerIndex): void {
    const g = this.ctx2d;
    // Mesa.
    g.fillStyle = "#c98b4f";
    g.beginPath();
    g.roundRect(this.w * 0.12, this.h * 0.04, this.w * 0.76, this.h * 0.92, 24);
    g.fill();
    g.fillStyle = "rgba(255,255,255,.35)";
    g.fillRect(this.w / 2 - 2, this.h * 0.06, 4, this.h * 0.88);
    const r = this.cupR;
    for (const c of this.cups[p]) {
      this.shadowed(
        () => {
          g.fillStyle = c.in ? "rgba(255,255,255,.35)" : "#ff6b5a";
          g.beginPath();
          g.arc(c.x, c.y, r, 0, Math.PI * 2);
          g.fill();
        },
        c.in ? 0 : 8,
        3,
      );
      if (!c.in) {
        g.fillStyle = "#ffe0d6";
        g.beginPath();
        g.arc(c.x, c.y, r * 0.68, 0, Math.PI * 2);
        g.fill();
      }
    }
    const a = this.aim[p];
    if (a) {
      g.strokeStyle = P_COLORS[p];
      g.setLineDash([6, 8]);
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(this.w / 2, this.h * 0.88);
      g.lineTo(a.x, a.y);
      g.stroke();
      g.setLineDash([]);
      g.beginPath();
      g.arc(a.x, a.y, r * 0.5, 0, Math.PI * 2);
      g.stroke();
    }
    const b = this.ball[p];
    const bx = b ? b.sx + (b.tx - b.sx) * b.t : this.w / 2;
    const by = b ? b.sy + (b.ty - b.sy) * b.t : this.h * 0.88;
    const lift = b ? Math.sin(Math.PI * b.t) : 0;
    g.fillStyle = "rgba(0,0,0,.18)";
    g.beginPath();
    g.ellipse(bx, by, r * 0.45, r * 0.25, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = "#ffffff";
    g.strokeStyle = INK;
    g.lineWidth = 2;
    g.beginPath();
    g.arc(bx, by - lift * this.h * 0.18, r * (0.45 + lift * 0.35), 0, Math.PI * 2);
    g.fill();
    g.stroke();
    this.text(t("minigame.copo.left", { n: this.left(p) }), this.w / 2, this.h * 0.97, 16, INK, 500);
  }
}
