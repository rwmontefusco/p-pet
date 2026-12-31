import { other } from "../../core/match";
import type { PlayerIndex } from "../../core/types";
import { t } from "../../i18n/t";
import { INK, MiniGame, P_COLORS } from "../_base/MiniGame";
import type { PlayerPointer } from "../_base/TouchRouter";

const GOALS_TO_WIN = 3;

interface Body {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

/**
 * Hóquei de Patinhas (física, campo compartilhado): cada jogador arrasta a patinha na própria metade.
 * O jogador 1 defende o gol de baixo e ataca o de cima. Vence quem fizer 3 gols.
 */
export class HockeyGame extends MiniGame {
  protected override layout = "shared" as const;
  private puck: Body = { x: 0, y: 0, vx: 0, vy: 0 };
  private mallets: [Body, Body] = [
    { x: 0, y: 0, vx: 0, vy: 0 },
    { x: 0, y: 0, vx: 0, vy: 0 },
  ];
  private targets: [{ x: number; y: number }, { x: number; y: number }] = [
    { x: 0, y: 0 },
    { x: 0, y: 0 },
  ];
  private score: [number, number] = [0, 0];
  private pause = 0;
  private still = 0;
  private autoLag: [number, number] = [0.25, 0.25];

  private get pr(): number {
    return this.w * 0.045;
  }
  private get mr(): number {
    return this.w * 0.08;
  }
  private get goalHalf(): number {
    return this.w * 0.22;
  }

  protected onStart(): void {
    for (const p of [0, 1] as PlayerIndex[]) {
      const y = p === 0 ? this.H * 0.82 : this.H * 0.18;
      this.mallets[p] = { x: this.w / 2, y, vx: 0, vy: 0 };
      this.targets[p] = { x: this.w / 2, y };
    }
    this.autoLag = [0.18 + this.mg.rng.next() * 0.2, 0.18 + this.mg.rng.next() * 0.2];
    this.serve(this.mg.rng.int(0, 1) as PlayerIndex);
  }

  /** Bola no meio indo devagar para o lado de `toward`. */
  private serve(toward: PlayerIndex): void {
    this.puck = {
      x: this.w / 2,
      y: this.H / 2,
      vx: (this.mg.rng.next() - 0.5) * 60,
      vy: toward === 0 ? 90 : -90,
    };
    this.pause = 0.6;
  }

  private clampMallet(p: PlayerIndex, x: number, y: number): { x: number; y: number } {
    const r = this.mr;
    const minY = p === 0 ? this.H / 2 + r : r;
    const maxY = p === 0 ? this.H - r : this.H / 2 - r;
    return { x: Math.min(this.w - r, Math.max(r, x)), y: Math.min(maxY, Math.max(minY, y)) };
  }

  protected onPointer(e: PlayerPointer): void {
    if (e.kind === "up") return;
    this.targets[e.player] = this.clampMallet(e.player, e.sx, e.sy);
  }

  protected override onAuto(): void {
    for (const p of [0, 1] as PlayerIndex[]) {
      const m = this.mallets[p];
      const b = this.puck;
      const inMyHalf = p === 0 ? b.y > this.H / 2 : b.y < this.H / 2;
      let tx = this.w / 2 + (b.x - this.w / 2) * 0.5;
      let ty = p === 0 ? this.H * 0.82 : this.H * 0.18;
      if (inMyHalf) {
        // Fica atrás do disco na linha do gol rival e então avança nele.
        const gx = this.w / 2;
        const gy = p === 0 ? 0 : this.H;
        const dx = b.x - gx;
        const dy = b.y - gy;
        const d = Math.hypot(dx, dy) || 1;
        const ax = b.x + (dx / d) * (this.mr + this.pr + 6);
        const ay = b.y + (dy / d) * (this.mr + this.pr + 6);
        const reach = this.clampMallet(p, ax, ay);
        const blocked = Math.hypot(reach.x - ax, reach.y - ay) > 4;
        const lined = Math.hypot(m.x - ax, m.y - ay) < this.mr * 0.8;
        // Sem espaço atrás do disco (canto ou parede): bate direto, de lado.
        tx = lined || blocked ? b.x + (b.x < this.w / 2 ? -1 : 1) * (blocked ? this.mr * 0.3 : 0) : ax;
        ty = lined || blocked ? b.y : ay;
      }
      const cur = this.targets[p];
      const k = this.autoLag[p];
      this.targets[p] = this.clampMallet(p, cur.x + (tx - cur.x) * k, cur.y + (ty - cur.y) * k);
    }
  }

  protected onUpdate(dt: number): void {
    // Passo fixo pequeno: no modo acelerado o dt fica grande e o disco atravessaria a patinha.
    const steps = Math.max(1, Math.ceil(dt / 0.004));
    const h = dt / steps;
    for (let s = 0; s < steps && this.phase === "play"; s++) this.step(h);
  }

  private step(dt: number): void {
    if (dt <= 0) return;
    for (const p of [0, 1] as PlayerIndex[]) {
      const m = this.mallets[p];
      const tg = this.targets[p];
      const maxSpeed = this.w * 4;
      let dx = tg.x - m.x;
      let dy = tg.y - m.y;
      const d = Math.hypot(dx, dy);
      const lim = maxSpeed * dt;
      if (d > lim) {
        dx = (dx / d) * lim;
        dy = (dy / d) * lim;
      }
      m.vx = dx / dt;
      m.vy = dy / dt;
      m.x += dx;
      m.y += dy;
    }
    if (this.pause > 0) {
      this.pause -= dt;
      return;
    }
    const b = this.puck;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    const damp = Math.exp(-0.35 * dt);
    b.vx *= damp;
    b.vy *= damp;
    const r = this.pr;
    // Disco parado por 2,5 s (por exemplo, colado na linha do meio): volta ao centro.
    this.still = Math.hypot(b.vx, b.vy) < this.w * 0.05 ? this.still + dt : 0;
    if (this.still > 2.5) {
      this.still = 0;
      this.serve(b.y > this.H / 2 ? 0 : 1);
      return;
    }
    if (b.y < -r || b.y > this.H + r) {
      this.goal(b.y < 0 ? 0 : 1);
      return;
    }

    for (const p of [0, 1] as PlayerIndex[]) {
      const m = this.mallets[p];
      const dx = b.x - m.x;
      const dy = b.y - m.y;
      const dist = Math.hypot(dx, dy);
      const min = r + this.mr;
      if (dist < min && dist > 0) {
        const nx = dx / dist;
        const ny = dy / dist;
        b.x = m.x + nx * min;
        b.y = m.y + ny * min;
        const rvx = b.vx - m.vx;
        const rvy = b.vy - m.vy;
        const dot = rvx * nx + rvy * ny;
        if (dot < 0) {
          b.vx -= 1.9 * dot * nx;
          b.vy -= 1.9 * dot * ny;
        }
        const sp = Math.hypot(b.vx, b.vy);
        const max = this.w * 3.2;
        if (sp > max) {
          b.vx = (b.vx / sp) * max;
          b.vy = (b.vy / sp) * max;
        }
      }
    }
    if (b.x < r) {
      b.x = r;
      b.vx = Math.abs(b.vx);
    } else if (b.x > this.w - r) {
      b.x = this.w - r;
      b.vx = -Math.abs(b.vx);
    }
    const inMouth = Math.abs(b.x - this.w / 2) < this.goalHalf;
    if (b.y < r && !inMouth) {
      b.y = r;
      b.vy = Math.abs(b.vy);
    } else if (b.y > this.H - r && !inMouth) {
      b.y = this.H - r;
      b.vy = -Math.abs(b.vy);
    }
  }

  private goal(scorer: PlayerIndex): void {
    this.score[scorer] += 1;
    this.feedback(scorer, "good", t("minigame.hockey.goal"));
    this.feedback(other(scorer), "bad", t("minigame.hockey.conceded"));
    this.serve(other(scorer));
    if (this.score[scorer] >= GOALS_TO_WIN) this.finish(scorer);
  }

  protected leader(): PlayerIndex | -1 {
    if (this.score[0] === this.score[1]) return -1;
    return this.score[0] > this.score[1] ? 0 : 1;
  }

  protected override drawWorld(): void {
    const g = this.ctx2d;
    const { w, H } = this;
    this.fillGradient(0, 0, w, H / 2, "#f3d9dc", "#eef9fc");
    this.fillGradient(0, H / 2, w, H / 2, "#eef9fc", "#d9e8ff");
    g.strokeStyle = "#9fd8e6";
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(0, H / 2);
    g.lineTo(w, H / 2);
    g.stroke();
    g.beginPath();
    g.arc(w / 2, H / 2, w * 0.16, 0, Math.PI * 2);
    g.stroke();
    // gols: o de baixo é do jogador 1, o de cima do jogador 2
    for (const p of [0, 1] as PlayerIndex[]) {
      g.save();
      g.shadowColor = P_COLORS[p];
      g.shadowBlur = 16;
      g.fillStyle = P_COLORS[p];
      g.fillRect(w / 2 - this.goalHalf, p === 0 ? H - 10 : 0, this.goalHalf * 2, 10);
      g.restore();
    }
    g.strokeStyle = INK;
    g.lineWidth = 6;
    g.strokeRect(3, 3, w - 6, H - 6);
    // disco
    this.shadowed(() => {
      g.fillStyle = INK;
      g.beginPath();
      g.arc(this.puck.x, this.puck.y, this.pr, 0, Math.PI * 2);
      g.fill();
    });
    // patinhas
    for (const p of [0, 1] as PlayerIndex[]) {
      const m = this.mallets[p];
      this.shadowed(
        () => {
          g.fillStyle = P_COLORS[p];
          g.beginPath();
          g.arc(m.x, m.y, this.mr, 0, Math.PI * 2);
          g.fill();
        },
        12,
        5,
      );
      g.save();
      g.translate(m.x, m.y);
      if (p === 1) g.rotate(Math.PI);
      this.drawFace(p, 0, 0, this.mr * 1.6);
      g.restore();
    }
  }

  protected drawHalf(p: PlayerIndex): void {
    this.dots(p, this.score[p], GOALS_TO_WIN, 26);
  }
}
