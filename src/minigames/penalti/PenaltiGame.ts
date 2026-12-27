import { other } from "../../core/match";
import type { PlayerIndex } from "../../core/types";
import { t } from "../../i18n/t";
import { INK, MiniGame, P_COLORS } from "../_base/MiniGame";
import type { PlayerPointer } from "../_base/TouchRouter";

const KICKS_EACH = 3;
const AIM_SECONDS = 2.6;
const SHOT_SECONDS = 0.75;

type State = "aim" | "shot" | "after";

/**
 * Pênalti de Coco (habilidade, campo compartilhado): quem chuta arrasta para um canto, quem defende
 * toca no canto em que vai pular, ao mesmo tempo. Três cobranças para cada um, alternando.
 * Os cantos são terços da tela (esquerda, meio, direita), iguais para os dois.
 */
export class PenaltiGame extends MiniGame {
  protected override layout = "shared" as const;
  private kick = 0;
  private state: State = "aim";
  private timer = 0;
  private goals: [number, number] = [0, 0];
  private kicks: [number, number] = [0, 0];
  private aim: number | null = null;
  private dive: number | null = null;
  private dragStart = new Map<number, { x: number; y: number }>();
  private autoAt: [number, number] = [0, 0];
  private lastGoal = false;

  private get kicker(): PlayerIndex {
    return (this.kick % 2) as PlayerIndex;
  }
  private get keeper(): PlayerIndex {
    return other(this.kicker);
  }

  protected onStart(): void {
    this.newKick();
  }

  private newKick(): void {
    this.state = "aim";
    this.timer = 0;
    this.aim = null;
    this.dive = null;
    this.autoAt = [0.5 + this.mg.rng.next() * 1.5, 0.4 + this.mg.rng.next() * 1.8];
  }

  private lane(sx: number): number {
    return Math.max(0, Math.min(2, Math.floor((sx / this.w) * 3)));
  }

  protected onPointer(e: PlayerPointer): void {
    if (this.state !== "aim") return;
    if (e.player === this.keeper && e.kind === "down") this.dive = this.lane(e.sx);
    if (e.player === this.kicker) {
      if (e.kind === "down") this.dragStart.set(e.id, { x: e.sx, y: e.sy });
      if (e.kind === "up") {
        const st = this.dragStart.get(e.id);
        this.dragStart.delete(e.id);
        const moved = st ? Math.hypot(e.sx - st.x, e.sy - st.y) : 0;
        // Teclado chuta num canto sorteado; toque curto chuta no meio.
        this.aim = e.key ? this.mg.rng.int(0, 2) : moved > 30 ? this.lane(e.sx) : 1;
      }
    }
  }

  protected override onAuto(): void {
    if (this.state !== "aim") return;
    if (this.aim === null && this.timer >= this.autoAt[0]) this.aim = this.mg.rng.int(0, 2);
    if (this.dive === null && this.timer >= this.autoAt[1]) this.dive = this.mg.rng.int(0, 2);
  }

  protected onUpdate(dt: number): void {
    this.timer += dt;
    if (this.state === "aim" && (this.timer >= AIM_SECONDS || (this.aim !== null && this.dive !== null))) {
      this.state = "shot";
      this.timer = 0;
    }
    if (this.state === "shot" && this.timer >= SHOT_SECONDS) this.resolveKick();
    if (this.state === "after" && this.timer >= 0.9) {
      this.kick += 1;
      if (this.kick >= KICKS_EACH * 2) {
        const [a, b] = this.goals;
        this.finish(a === b ? -1 : a > b ? 0 : 1);
      } else this.newKick();
    }
  }

  private resolveKick(): void {
    const k = this.kicker;
    const keeper = this.keeper;
    this.kicks[k] += 1;
    this.state = "after";
    this.timer = 0;
    if (this.aim === null) {
      this.lastGoal = false;
      this.feedback(k, "bad", t("minigame.penalti.no_kick"));
      this.feedback(keeper, "good", t("minigame.penalti.save"));
      return;
    }
    const dive = this.dive ?? 1;
    this.lastGoal = dive !== this.aim;
    if (this.lastGoal) {
      this.goals[k] += 1;
      this.feedback(k, "good", t("minigame.penalti.goal"));
      this.feedback(keeper, "bad", t("minigame.penalti.conceded"));
    } else {
      this.feedback(k, "bad", t("minigame.penalti.saved"));
      this.feedback(keeper, "good", t("minigame.penalti.save"));
    }
  }

  protected leader(): PlayerIndex | -1 {
    const [a, b] = this.goals;
    return a === b ? -1 : a > b ? 0 : 1;
  }

  private laneX(l: number): number {
    return (this.w * (l + 0.5)) / 3;
  }

  protected override drawWorld(): void {
    const g = this.ctx2d;
    const { w, H } = this;
    for (let i = 0; i < 8; i++) {
      g.fillStyle = i % 2 ? "#7cc96a" : "#8fd47c";
      g.fillRect(0, (i * H) / 8, w, H / 8 + 1);
    }
    const keeper = this.keeper;
    const goalY = keeper === 1 ? 0 : H;
    const dir = keeper === 1 ? 1 : -1;
    // gol
    g.fillStyle = "rgba(255,255,255,.55)";
    g.fillRect(w * 0.06, Math.min(goalY, goalY + dir * H * 0.12), w * 0.88, H * 0.12);
    g.strokeStyle = "#fff";
    g.lineWidth = 6;
    g.strokeRect(w * 0.06, Math.min(goalY, goalY + dir * H * 0.12), w * 0.88, H * 0.12);
    for (let l = 1; l < 3; l++) {
      g.setLineDash([8, 8]);
      g.beginPath();
      g.moveTo((w * l) / 3, 0);
      g.lineTo((w * l) / 3, H);
      g.strokeStyle = "rgba(255,255,255,.5)";
      g.lineWidth = 2;
      g.stroke();
      g.setLineDash([]);
    }
    // goleiro
    const prog =
      this.state === "aim" ? 0 : Math.min(1, this.timer / (this.state === "shot" ? SHOT_SECONDS : 0.01));
    const diveLane = this.state === "aim" ? 1 : (this.dive ?? 1);
    const kx = this.laneX(1) + (this.laneX(diveLane) - this.laneX(1)) * prog;
    const ky = goalY + dir * H * 0.1;
    g.save();
    g.translate(kx, ky);
    if (keeper === 1) g.rotate(Math.PI);
    this.drawFace(keeper, 0, 0, w * 0.2);
    g.restore();
    // coco
    const startY = goalY + dir * H * 0.72;
    const aimLane = this.aim ?? 1;
    let bx = this.laneX(1);
    let by = startY;
    if (this.state !== "aim") {
      const tProg = this.state === "shot" ? prog : 1;
      const endY = this.lastGoal || this.state === "shot" ? goalY + dir * H * 0.04 : ky;
      bx = this.laneX(1) + (this.laneX(aimLane) - this.laneX(1)) * tProg;
      by = startY + (endY - startY) * tProg;
    }
    g.fillStyle = "#7a4e2a";
    g.beginPath();
    g.arc(bx, by, w * 0.05, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = "#3d2614";
    for (const [dx, dy] of [
      [-0.3, -0.2],
      [0.25, -0.25],
      [0, 0.25],
    ] as const) {
      g.beginPath();
      g.arc(bx + dx * w * 0.05, by + dy * w * 0.05, w * 0.008, 0, Math.PI * 2);
      g.fill();
    }
  }

  protected drawHalf(p: PlayerIndex): void {
    const role = p === this.kicker ? t("minigame.penalti.role_kick") : t("minigame.penalti.role_keep");
    this.dots(p, this.goals[p], KICKS_EACH, 26);
    if (this.state === "aim" && this.phase === "play") {
      this.text(role, this.w / 2, this.h * 0.62, 26, INK);
      const left = Math.max(0, 1 - this.timer / AIM_SECONDS);
      const g = this.ctx2d;
      g.fillStyle = "rgba(13,52,70,.15)";
      g.fillRect(this.w * 0.2, this.h * 0.7, this.w * 0.6, 10);
      g.fillStyle = P_COLORS[p];
      g.fillRect(this.w * 0.2, this.h * 0.7, this.w * 0.6 * left, 10);
      const chosen = p === this.kicker ? this.aim !== null : this.dive !== null;
      if (chosen) this.text("✓", this.w / 2, this.h * 0.8, 30, P_COLORS[p]);
    }
  }
}
