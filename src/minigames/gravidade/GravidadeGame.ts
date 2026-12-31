import type { PlayerIndex } from "../../core/types";
import { t } from "../../i18n/t";
import { INK, MiniGame, P_COLORS } from "../_base/MiniGame";
import type { PlayerPointer } from "../_base/TouchRouter";

interface Obstacle {
  d: number;
  top: boolean;
}

interface Runner {
  dist: number;
  y: number;
  vy: number;
  grav: 1 | -1;
  stun: number;
  hit: Set<number>;
}

const OBSTACLES = 26;

/**
 * Gira-Gravidade (reflexo, simultâneo): o seu bicho corre sozinho entre o chão e o teto. Toque para
 * inverter a gravidade e passar pelos blocos. Bateu, fica tonto por um instante.
 * Os dois correm a mesma pista; quem chegar primeiro na bandeira vence.
 */
export class GravidadeGame extends MiniGame {
  private course: Obstacle[] = [];
  private finishD = 0;
  private runners: [Runner, Runner] = [this.runner(), this.runner()];
  private autoAt: [number, number] = [0, 0];

  private runner(): Runner {
    return { dist: 0, y: 0, vy: 0, grav: 1, stun: 0, hit: new Set() };
  }

  private get floor(): number {
    return this.h * 0.84;
  }
  private get ceil(): number {
    return this.h * 0.2;
  }
  private get rr(): number {
    return this.h * 0.06;
  }
  private get runnerX(): number {
    return this.w * 0.22;
  }
  private get ow(): number {
    return this.w * 0.08;
  }
  private get oh(): number {
    return (this.floor - this.ceil) * 0.46;
  }

  protected onStart(): void {
    let d = this.w * 0.9;
    this.course = [];
    for (let i = 0; i < OBSTACLES; i++) {
      this.course.push({ d, top: this.mg.rng.next() < 0.5 });
      d += this.w * (0.42 + this.mg.rng.next() * 0.38);
    }
    this.finishD = d + this.w * 0.3;
    for (const p of [0, 1] as PlayerIndex[]) {
      this.runners[p] = this.runner();
      this.runners[p].y = this.floor - this.rr;
    }
  }

  private flip(p: PlayerIndex): void {
    const r = this.runners[p];
    if (r.stun > 0) return;
    r.grav = r.grav === 1 ? -1 : 1;
  }

  protected onPointer(e: PlayerPointer): void {
    if (e.kind === "down") this.flip(e.player);
  }

  protected override onAuto(): void {
    for (const p of [0, 1] as PlayerIndex[]) {
      if (this.elapsed < this.autoAt[p]) continue;
      const r = this.runners[p];
      const next = this.course.find((o, i) => !r.hit.has(i) && o.d + this.ow > r.dist - this.rr);
      if (!next) continue;
      const ahead = next.d - r.dist;
      const onTop = r.grav === -1;
      if (ahead < this.w * (0.32 + this.mg.rng.next() * 0.12) && next.top === onTop) {
        if (this.mg.rng.next() < 0.88) this.flip(p);
        this.autoAt[p] = this.elapsed + 0.25;
      }
    }
  }

  private speed(r: Runner): number {
    return this.w * 0.6 * (1 + (r.dist / this.finishD) * 0.7);
  }

  protected onUpdate(dt: number): void {
    for (const p of [0, 1] as PlayerIndex[]) {
      const r = this.runners[p];
      r.vy += r.grav * this.h * 7 * dt;
      r.y += r.vy * dt;
      if (r.y > this.floor - this.rr) {
        r.y = this.floor - this.rr;
        r.vy = 0;
      } else if (r.y < this.ceil + this.rr) {
        r.y = this.ceil + this.rr;
        r.vy = 0;
      }
      if (r.stun > 0) {
        r.stun -= dt;
        continue;
      }
      r.dist += this.speed(r) * dt;
      this.course.forEach((o, i) => {
        if (r.hit.has(i)) return;
        const x = this.runnerX + (o.d - r.dist);
        if (x + this.ow < this.runnerX - this.rr || x > this.runnerX + this.rr) return;
        const y0 = o.top ? this.ceil : this.floor - this.oh;
        const y1 = y0 + this.oh;
        if (r.y + this.rr * 0.8 > y0 && r.y - this.rr * 0.8 < y1) {
          r.hit.add(i);
          r.stun = 0.8;
          r.dist -= this.w * 0.08;
          this.feedback(p, "bad", t("minigame.gravidade.bump"));
        }
      });
      if (r.dist >= this.finishD) {
        this.finish(p);
        return;
      }
    }
  }

  protected leader(): PlayerIndex | -1 {
    const a = this.runners[0].dist;
    const b = this.runners[1].dist;
    return Math.abs(a - b) < 1 ? -1 : a > b ? 0 : 1;
  }

  protected drawHalf(p: PlayerIndex): void {
    const g = this.ctx2d;
    const r = this.runners[p];
    this.fillGradient(0, 0, this.w, this.h, "#1f2147", "#3b3f86");
    // Estrelinhas que passam devagar ao fundo.
    g.fillStyle = "rgba(255,255,255,.35)";
    for (let i = 0; i < 14; i++) {
      const x = (((i * 97) % 400) / 400) * this.w * 1.3 - ((r.dist * 0.15) % (this.w * 1.3));
      const xx = x < -10 ? x + this.w * 1.3 : x;
      g.fillRect(xx, this.ceil + (((i * 53) % 100) / 100) * (this.floor - this.ceil), 2, 2);
    }
    g.fillStyle = "#8b7cf6";
    g.fillRect(0, this.floor, this.w, this.h - this.floor);
    g.fillRect(0, 0, this.w, this.ceil);
    // Faixas que passam, para dar sensação de velocidade.
    g.fillStyle = "rgba(255,255,255,.12)";
    const off = -(r.dist % (this.w * 0.25));
    for (let x = off; x < this.w; x += this.w * 0.25) {
      g.fillRect(x, this.floor + 6, this.w * 0.1, 4);
      g.fillRect(x, this.ceil - 10, this.w * 0.1, 4);
    }
    g.fillStyle = "#ff6b5a";
    this.course.forEach((o, i) => {
      const x = this.runnerX + (o.d - r.dist);
      if (x < -this.ow || x > this.w) return;
      g.globalAlpha = r.hit.has(i) ? 0.4 : 1;
      g.beginPath();
      g.roundRect(x, o.top ? this.ceil : this.floor - this.oh, this.ow, this.oh, 6);
      g.fill();
    });
    g.globalAlpha = 1;
    const fx = this.runnerX + (this.finishD - r.dist);
    if (fx < this.w) {
      for (let y = this.ceil; y < this.floor; y += 16) {
        g.fillStyle = Math.floor((y - this.ceil) / 16) % 2 ? "#ffffff" : INK;
        g.fillRect(fx, y, 12, 16);
      }
    }
    const flipY = r.grav === -1;
    const wob = r.stun > 0 ? Math.sin(this.elapsed * 40) * 5 : 0;
    g.save();
    g.translate(this.runnerX + wob, r.y);
    if (flipY) g.scale(1, -1);
    this.drawFace(p, 0, 0, this.rr * 2.4, r.stun > 0 ? "sad" : "happy");
    g.restore();
    // Barra de progresso dos dois, no topo.
    const other = this.runners[p === 0 ? 1 : 0];
    for (const [who, run] of [
      [p, r],
      [p === 0 ? 1 : 0, other],
    ] as [PlayerIndex, Runner][]) {
      const k = Math.min(1, run.dist / this.finishD);
      g.fillStyle = P_COLORS[who];
      g.beginPath();
      g.arc(
        this.w * 0.1 + k * this.w * 0.8,
        this.ceil * (who === p ? 0.62 : 0.32),
        who === p ? 8 : 6,
        0,
        Math.PI * 2,
      );
      g.fill();
    }
  }
}
