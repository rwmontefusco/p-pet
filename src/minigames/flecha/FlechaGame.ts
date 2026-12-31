import type { PlayerIndex } from "../../core/types";
import { t } from "../../i18n/t";
import { INK, MiniGame, P_COLORS } from "../_base/MiniGame";
import type { PlayerPointer } from "../_base/TouchRouter";
import { clamp } from "../_base/util";

const ARROWS = 5;

interface Lane {
  aim: number | null;
  arrow: { x: number; y: number } | null;
  shots: number;
  score: number;
  phase: number;
  speed: number;
  stuck: { dx: number; pts: number }[];
}

/**
 * Flecha Certa (mira e tempo, simultâneo): o alvo corre de um lado para o outro no fundo da sua metade.
 * Encoste o dedo para mirar e solte para atirar. Centro vale 10, o meio 6, a borda 3.
 * Cada um tem 5 flechas; vence quem somar mais.
 */
export class FlechaGame extends MiniGame {
  private lanes: [Lane, Lane] = [this.lane(), this.lane()];
  private autoAt: [number, number] = [0, 0];

  private lane(): Lane {
    return { aim: null, arrow: null, shots: 0, score: 0, phase: 0, speed: 1.6, stuck: [] };
  }

  private get R(): number {
    return this.w * 0.13;
  }
  private get targetY(): number {
    return this.h * 0.2;
  }
  private get bowY(): number {
    return this.h * 0.9;
  }

  protected onStart(): void {
    for (const p of [0, 1] as PlayerIndex[]) {
      this.lanes[p] = this.lane();
      this.lanes[p].phase = this.mg.rng.next() * Math.PI * 2;
      this.lanes[p].speed = 1.5 + this.mg.rng.next() * 0.5;
    }
    this.autoAt = [0.6 + this.mg.rng.next(), 0.6 + this.mg.rng.next()];
  }

  private targetX(l: Lane): number {
    return this.w / 2 + Math.sin(l.phase) * (this.w / 2 - this.R - 8);
  }

  private shoot(p: PlayerIndex, x: number): void {
    const l = this.lanes[p];
    if (l.arrow || l.shots >= ARROWS) return;
    l.shots++;
    l.arrow = { x: clamp(x, 0, this.w), y: this.bowY };
  }

  protected onPointer(e: PlayerPointer): void {
    const l = this.lanes[e.player];
    if (e.key) {
      if (e.kind === "down") this.shoot(e.player, this.w / 2);
      return;
    }
    if (e.kind === "up") {
      if (l.aim !== null) this.shoot(e.player, l.aim);
      l.aim = null;
    } else l.aim = e.x;
  }

  protected override onAuto(): void {
    for (const p of [0, 1] as PlayerIndex[]) {
      const l = this.lanes[p];
      if (this.elapsed < this.autoAt[p] || l.arrow || l.shots >= ARROWS) continue;
      // Mira onde o alvo vai estar quando a flecha chegar, com um erro.
      const travel = (this.bowY - this.targetY) / (this.h * 2.2);
      const future = this.w / 2 + Math.sin(l.phase + l.speed * travel) * (this.w / 2 - this.R - 8);
      this.shoot(p, future + (this.mg.rng.next() - 0.5) * this.R * 1.6);
      this.autoAt[p] = this.elapsed + 0.9 + this.mg.rng.next() * 0.9;
    }
  }

  protected onUpdate(dt: number): void {
    for (const p of [0, 1] as PlayerIndex[]) {
      const l = this.lanes[p];
      l.phase += l.speed * dt;
      const a = l.arrow;
      if (!a) continue;
      a.y -= this.h * 2.2 * dt;
      if (a.y > this.targetY) continue;
      l.arrow = null;
      const dx = a.x - this.targetX(l);
      const d = Math.abs(dx) / this.R;
      const pts = d < 0.25 ? 10 : d < 0.6 ? 6 : d < 1 ? 3 : 0;
      l.score += pts;
      if (pts > 0) {
        l.stuck.push({ dx, pts });
        this.feedback(p, "good", `+${pts}`, { x: a.x, y: this.targetY + this.R + 20 });
      } else this.feedback(p, "bad", t("minigame.flecha.miss"), { x: a.x, y: this.targetY + 30 });
      l.speed = Math.min(3, l.speed + 0.15);
    }
    const done = this.lanes.every((l) => l.shots >= ARROWS && !l.arrow);
    if (done) this.finish(this.leader());
  }

  protected leader(): PlayerIndex | -1 {
    const a = this.lanes[0].score;
    const b = this.lanes[1].score;
    return a === b ? -1 : a > b ? 0 : 1;
  }

  protected drawHalf(p: PlayerIndex): void {
    const g = this.ctx2d;
    const l = this.lanes[p];
    this.fillGradient(0, 0, this.w, this.h, "#9fd685", "#d9f3c4");
    const tx = this.targetX(l);
    const ty = this.targetY;
    const rings: [number, string][] = [
      [1, "#ffffff"],
      [0.6, "#ff6b5a"],
      [0.25, "#ffd23f"],
    ];
    g.fillStyle = "#7a5230";
    g.fillRect(tx - 4, ty, 8, this.R * 1.3);
    g.save();
    g.shadowColor = "rgba(13,52,70,.3)";
    g.shadowBlur = 12;
    g.shadowOffsetY = 5;
    g.fillStyle = "#ffffff";
    g.beginPath();
    g.arc(tx, ty, this.R, 0, Math.PI * 2);
    g.fill();
    g.restore();
    for (const [k, c] of rings) {
      g.fillStyle = c;
      g.beginPath();
      g.arc(tx, ty, this.R * k, 0, Math.PI * 2);
      g.fill();
    }
    g.strokeStyle = INK;
    g.lineWidth = 2;
    g.beginPath();
    g.arc(tx, ty, this.R, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = INK;
    for (const s of l.stuck) {
      g.beginPath();
      g.arc(tx + s.dx, ty, 4, 0, Math.PI * 2);
      g.fill();
    }
    if (l.aim !== null && !l.arrow) {
      g.strokeStyle = P_COLORS[p];
      g.setLineDash([5, 9]);
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(l.aim, this.bowY);
      g.lineTo(l.aim, ty);
      g.stroke();
      g.setLineDash([]);
    }
    const bx = l.arrow ? l.arrow.x : (l.aim ?? this.w / 2);
    g.strokeStyle = "#7a5230";
    g.lineWidth = 5;
    g.beginPath();
    g.arc(bx, this.bowY + 18, 34, Math.PI * 1.15, Math.PI * 1.85);
    g.stroke();
    if (l.arrow) {
      g.strokeStyle = INK;
      g.lineWidth = 4;
      g.beginPath();
      g.moveTo(l.arrow.x, l.arrow.y);
      g.lineTo(l.arrow.x, l.arrow.y + 40);
      g.stroke();
    }
    this.text(t("minigame.flecha.score", { n: l.score }), this.w * 0.25, this.h * 0.05 + 10, 18, INK);
    this.text(
      t("minigame.flecha.left", { n: ARROWS - l.shots }),
      this.w * 0.75,
      this.h * 0.05 + 10,
      18,
      INK,
      500,
    );
  }
}
