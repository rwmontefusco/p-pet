import { other } from "../../core/match";
import type { PlayerIndex } from "../../core/types";
import { t } from "../../i18n/t";
import { INK, MiniGame, P_COLORS } from "../_base/MiniGame";
import type { PlayerPointer } from "../_base/TouchRouter";

const LIMIT = 12;

/**
 * Cabo de Guerra na Praia (reflexo, campo compartilhado): cada toque puxa a corda para o seu lado.
 * Vence quem trouxer a fita até a sua linha. Vale tocar com vários dedos.
 */
export class CaboGame extends MiniGame {
  protected override layout = "shared" as const;
  /** Posição da fita: +LIMIT = linha do jogador 1 (embaixo), -LIMIT = jogador 2. */
  private pos = 0;
  private shown = 0;
  private warned: [boolean, boolean] = [false, false];
  private autoRate: [number, number] = [6, 6];
  private autoAcc: [number, number] = [0, 0];
  private pulls: [number, number] = [0, 0];

  protected onStart(): void {
    this.autoRate = [5 + this.mg.rng.next() * 5, 5 + this.mg.rng.next() * 5];
  }

  protected onPointer(e: PlayerPointer): void {
    if (e.kind === "down") this.pull(e.player);
  }

  private pull(p: PlayerIndex): void {
    this.pos += p === 0 ? 1 : -1;
    this.pulls[p] += 1;
    const lead: PlayerIndex = this.pos > 0 ? 0 : 1;
    const danger = Math.abs(this.pos) >= this.limit() * 0.6;
    const loser = other(lead);
    if (danger && !this.warned[loser]) {
      this.warned[loser] = true;
      this.feedback(loser, "bad", t("minigame.cabo.pull"));
    }
    if (!danger) this.warned = [false, false];
    if (Math.abs(this.pos) >= this.limit()) this.finish(lead);
  }

  protected override onAuto(dt: number): void {
    for (const p of [0, 1] as PlayerIndex[]) {
      this.autoAcc[p] += dt * this.autoRate[p];
      while (this.autoAcc[p] >= 1) {
        this.autoAcc[p] -= 1;
        if (this.phase === "play") this.pull(p);
      }
    }
  }

  /** A linha de chegada se aproxima com o tempo, para a disputa não empacar. */
  private limit(): number {
    return LIMIT * Math.max(0.35, 1 - Math.max(0, this.elapsed - 15) / 45);
  }

  protected onUpdate(dt: number): void {
    if (this.phase === "play" && Math.abs(this.pos) >= this.limit() && this.pos !== 0)
      this.finish(this.pos > 0 ? 0 : 1);
    this.shown += (this.pos - this.shown) * Math.min(1, dt * 12);
  }

  protected leader(): PlayerIndex | -1 {
    return this.pos === 0 ? -1 : this.pos > 0 ? 0 : 1;
  }

  protected override drawWorld(): void {
    const g = this.ctx2d;
    const { w, H } = this;
    g.fillStyle = "#f6d58e";
    g.fillRect(0, 0, w, H);
    g.fillStyle = "#1fb5c9";
    g.fillRect(0, H / 2 - 18, w, 36);
    const unit = (H * 0.34) / LIMIT;
    for (const p of [0, 1] as PlayerIndex[]) {
      const y = H / 2 + (p === 0 ? 1 : -1) * this.limit() * unit;
      g.fillStyle = P_COLORS[p];
      g.fillRect(w * 0.15, y - 4, w * 0.7, 8);
    }
    const off = this.shown * unit;
    g.strokeStyle = "#a8743f";
    g.lineWidth = 12;
    g.beginPath();
    g.moveTo(w / 2, 40 + off);
    g.lineTo(w / 2, H - 40 + off);
    g.stroke();
    g.strokeStyle = "#7a4e2a";
    g.lineWidth = 2;
    for (let y = 50; y < H - 50; y += 22) {
      g.beginPath();
      g.moveTo(w / 2 - 6, y + off);
      g.lineTo(w / 2 + 6, y + 10 + off);
      g.stroke();
    }
    g.fillStyle = "#ff6b5a";
    g.beginPath();
    g.moveTo(w / 2 - 34, H / 2 + off - 12);
    g.lineTo(w / 2 + 34, H / 2 + off - 12);
    g.lineTo(w / 2 + 22, H / 2 + off + 12);
    g.lineTo(w / 2 - 22, H / 2 + off + 12);
    g.closePath();
    g.fill();
    g.save();
    g.translate(w / 2, H - 70 + off * 0.3);
    this.drawFace(0, 0, 0, 90);
    g.restore();
    g.save();
    g.translate(w / 2, 70 + off * 0.3);
    g.rotate(Math.PI);
    this.drawFace(1, 0, 0, 90);
    g.restore();
  }

  protected drawHalf(p: PlayerIndex): void {
    if (this.phase === "play") this.text(t("minigame.cabo.tap"), this.w * 0.18, this.h * 0.5, 22, INK);
    void p;
  }
}
