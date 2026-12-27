import { other } from "../../core/match";
import type { PlayerIndex } from "../../core/types";
import { t } from "../../i18n/t";
import { MiniGame, P_COLORS } from "../_base/MiniGame";
import type { PlayerPointer } from "../_base/TouchRouter";

type State = "wait" | "show" | "result";
const POINTS_TO_WIN = 3;

/**
 * Pega o Petisco (reflexo, simultâneo): o petisco aparece depois de um tempo aleatório e o ponto
 * é de quem tocar primeiro. Tocar antes da hora entrega o ponto ao rival. Melhor de 5.
 */
export class PetiscoGame extends MiniGame {
  private score: [number, number] = [0, 0];
  private state: State = "wait";
  private timer = 0;
  private appearAt = 0;
  private lastPoint: { to: PlayerIndex; early: boolean } | null = null;
  private auto: [number, number] = [0, 0];

  protected onStart(): void {
    this.nextRound();
  }

  private nextRound(): void {
    this.state = "wait";
    this.timer = 0;
    this.appearAt = 1.2 + this.mg.rng.next() * 2.3;
    this.auto = [-1, -1];
    if (this.mg.auto) {
      // No modo auto, às vezes alguém toca cedo, para o teste passar pelos dois caminhos.
      const early = this.mg.rng.next() < 0.15 ? this.mg.rng.int(0, 1) : -1;
      this.auto = [0, 1].map((p) =>
        p === early ? this.appearAt * 0.6 : this.appearAt + 0.18 + this.mg.rng.next() * 0.35,
      ) as [number, number];
    }
  }

  protected onUpdate(dt: number): void {
    this.timer += dt;
    if (this.state === "wait" && this.timer >= this.appearAt) this.state = "show";
    if (this.state === "result" && this.timer >= 1.1) {
      if (this.score[0] >= POINTS_TO_WIN) this.finish(0);
      else if (this.score[1] >= POINTS_TO_WIN) this.finish(1);
      else this.nextRound();
    }
  }

  protected override onAuto(): void {
    for (const p of [0, 1] as PlayerIndex[]) {
      const at = this.auto[p];
      if (at >= 0 && this.timer >= at && this.state !== "result") {
        this.auto[p] = -1;
        this.tap(p);
      }
    }
  }

  protected onPointer(e: PlayerPointer): void {
    if (e.kind === "down") this.tap(e.player);
  }

  private tap(p: PlayerIndex): void {
    if (this.state === "result") return;
    const early = this.state === "wait";
    const to = early ? other(p) : p;
    this.score[to] += 1;
    this.lastPoint = { to, early };
    const loser = other(to);
    this.feedback(to, "good", t("minigame.petisco.point"));
    this.feedback(loser, "bad", early ? t("minigame.petisco.early") : t("minigame.petisco.slow"));
    this.state = "result";
    this.timer = 0;
  }

  protected leader(): PlayerIndex | -1 {
    if (this.score[0] === this.score[1]) return -1;
    return this.score[0] > this.score[1] ? 0 : 1;
  }

  protected drawHalf(p: PlayerIndex): void {
    const g = this.ctx2d;
    const { w, h } = this;
    const cx = w / 2;
    const cy = h * 0.55;
    this.dots(p, this.score[p], POINTS_TO_WIN, h * 0.12);
    this.drawFace(p, w * 0.14, h * 0.12, 48);
    // prato
    g.fillStyle = "rgba(27,58,75,.12)";
    g.beginPath();
    g.ellipse(cx, cy + 14, w * 0.3, h * 0.11, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = "#ffffff";
    g.beginPath();
    g.ellipse(cx, cy, w * 0.3, h * 0.11, 0, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = P_COLORS[p];
    g.lineWidth = 4;
    g.stroke();

    if (this.state === "show" || (this.state === "result" && !this.lastPoint?.early))
      this.drawBone(cx, cy - 8, w * 0.2);

    let msg = t("minigame.petisco.wait");
    if (this.state === "show") msg = "";
    if (this.state === "result" && this.lastPoint) {
      const mine = this.lastPoint.to === p;
      msg =
        this.lastPoint.early && !mine ? t("minigame.petisco.early") : mine ? t("minigame.petisco.point") : "";
    }
    if (msg) this.text(msg, cx, h * 0.86, 26, "#1b3a4b");
  }

  private drawBone(x: number, y: number, len: number): void {
    const g = this.ctx2d;
    const r = len * 0.22;
    g.fillStyle = "#c9893f";
    g.strokeStyle = "#8a5520";
    g.lineWidth = 3;
    g.beginPath();
    g.roundRect(x - len / 2, y - r * 0.6, len, r * 1.2, r * 0.6);
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        g.moveTo(x + (sx * len) / 2 + r, y + sy * r * 0.7);
        g.arc(x + (sx * len) / 2, y + sy * r * 0.7, r, 0, Math.PI * 2);
      }
    }
    g.fill();
    g.stroke();
    g.fillStyle = "rgba(255,255,255,.35)";
    g.beginPath();
    g.roundRect(x - len / 2.6, y - r * 0.4, len / 1.3, r * 0.3, r * 0.15);
    g.fill();
  }
}
