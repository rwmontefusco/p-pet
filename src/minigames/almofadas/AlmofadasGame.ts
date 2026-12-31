import { CHARACTERS } from "../../content/characters";
import { other } from "../../core/match";
import type { PlayerIndex } from "../../core/types";
import { t } from "../../i18n/t";
import { INK, MiniGame, P_COLORS } from "../_base/MiniGame";
import type { PlayerPointer } from "../_base/TouchRouter";
import { clamp } from "../_base/util";

const COLS = 96;
const HP = 100;
const TURN_SECONDS = 10;

interface Shot {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

/**
 * Guerra de Almofadas (artilharia, por turnos): um canhão de almofadas de cada lado de um morro.
 * Na sua vez, arraste para trás (como estilingue) e solte. O vento muda a cada vez.
 * A almofada amassa o chão onde cai. Quem zerar a vida do rival primeiro vence.
 */
export class AlmofadasGame extends MiniGame {
  protected override layout = "turns" as const;
  private ground: number[] = [];
  private hp: [number, number] = [HP, HP];
  private turn: PlayerIndex = 0;
  private wind = 0;
  private clock = 0;
  private shot: Shot | null = null;
  private trail: { x: number; y: number }[] = [];
  private pull: { sx: number; sy: number; x: number; y: number } | null = null;
  private boom: { x: number; y: number; t: number } | null = null;
  private nextAt = -1;
  private endAt = -1;
  private winner: PlayerIndex | -1 = -1;
  private autoAt = 0;

  private get R(): number {
    return this.w * 0.1;
  }
  private cannonX(p: PlayerIndex): number {
    return p === 0 ? this.w * 0.12 : this.w * 0.88;
  }
  private groundAt(x: number): number {
    const i = clamp(Math.round((x / this.w) * (COLS - 1)), 0, COLS - 1);
    return this.ground[i]!;
  }
  private cannon(p: PlayerIndex): { x: number; y: number } {
    const x = this.cannonX(p);
    return { x, y: this.groundAt(x) - 12 };
  }

  protected onStart(): void {
    const a = this.mg.rng.next() * Math.PI * 2;
    const hill = 0.18 + this.mg.rng.next() * 0.12;
    this.ground = Array.from({ length: COLS }, (_, i) => {
      const u = i / (COLS - 1);
      const bump = Math.exp(-((u - 0.5) ** 2) / 0.03) * hill;
      return this.H * (0.8 - bump + Math.sin(u * 9 + a) * 0.025);
    });
    this.turn = this.mg.rng.int(0, 1) as PlayerIndex;
    this.newWind();
    this.autoAt = 1;
  }

  private newWind(): void {
    this.wind = (this.mg.rng.next() - 0.5) * this.w * 0.5;
  }

  protected override currentTurn(): PlayerIndex {
    return this.turn;
  }

  private velocity(dx: number, dy: number): { vx: number; vy: number } {
    const k = 3.2;
    const max = this.H * 1.25;
    let vx = dx * k;
    let vy = dy * k;
    const sp = Math.hypot(vx, vy);
    if (sp > max) {
      vx *= max / sp;
      vy *= max / sp;
    }
    return { vx, vy };
  }

  private fire(vx: number, vy: number): void {
    if (this.shot || this.nextAt >= 0 || this.endAt >= 0) return;
    const c = this.cannon(this.turn);
    this.shot = { x: c.x, y: c.y - 10, vx, vy };
    this.trail = [];
  }

  protected onPointer(e: PlayerPointer): void {
    if (e.player !== this.turn || this.shot || this.nextAt >= 0) return;
    if (e.key) {
      if (e.kind === "down") this.autoShot(0.5);
      return;
    }
    if (e.kind === "down") this.pull = { sx: e.x, sy: e.y, x: e.x, y: e.y };
    else if (this.pull && e.kind === "move") {
      this.pull.x = e.x;
      this.pull.y = e.y;
    } else if (this.pull && e.kind === "up") {
      const dx = this.pull.sx - e.x;
      const dy = this.pull.sy - e.y;
      this.pull = null;
      if (Math.hypot(dx, dy) < 15) return;
      const v = this.velocity(dx, dy);
      this.fire(v.vx, v.vy);
    }
  }

  /** Onde cai um tiro com essa velocidade (simulação sem amassar o chão). */
  private landing(vx: number, vy: number): { x: number; y: number } {
    const c = this.cannon(this.turn);
    let x = c.x;
    let y = c.y - 10;
    const dt = 1 / 60;
    for (let i = 0; i < 600; i++) {
      vx += this.wind * dt;
      vy += this.H * 0.9 * dt;
      x += vx * dt;
      y += vy * dt;
      if (x < 0 || x > this.w || y >= this.groundAt(x)) break;
    }
    return { x, y };
  }

  /** Modo auto: testa vários tiros e fica com o que cai mais perto do rival, com um erro. */
  private autoShot(skill: number): void {
    const goal = this.cannon(other(this.turn));
    let best = { vx: 0, vy: 0, d: Infinity };
    const dir = this.turn === 0 ? 1 : -1;
    for (let i = 0; i < 40; i++) {
      const ang = 0.35 + this.mg.rng.next() * 0.9;
      const sp = this.H * (0.5 + this.mg.rng.next() * 0.75);
      const vx = Math.cos(ang) * sp * dir;
      const vy = -Math.sin(ang) * sp;
      const l = this.landing(vx, vy);
      const d = Math.hypot(l.x - goal.x, l.y - goal.y);
      if (d < best.d) best = { vx, vy, d };
    }
    const err = (1 - skill) * 0.25;
    this.fire(
      best.vx * (1 + (this.mg.rng.next() - 0.5) * err),
      best.vy * (1 + (this.mg.rng.next() - 0.5) * err),
    );
  }

  protected override onAuto(): void {
    if (this.elapsed >= this.autoAt && !this.shot && this.nextAt < 0 && this.endAt < 0) {
      this.autoShot(0.6 + this.mg.rng.next() * 0.3);
      this.autoAt = Infinity;
    }
  }

  private explode(x: number, y: number): void {
    const R = this.R;
    this.boom = { x, y, t: 0 };
    for (let i = 0; i < COLS; i++) {
      const cx = (i / (COLS - 1)) * this.w;
      const dx = cx - x;
      if (Math.abs(dx) < R) {
        const bottom = y + Math.sqrt(R * R - dx * dx) * 0.6;
        this.ground[i] = Math.min(this.H * 0.97, Math.max(this.ground[i]!, bottom));
      }
    }
    const shooter = this.turn;
    for (const p of [0, 1] as PlayerIndex[]) {
      const c = this.cannon(p);
      const d = Math.hypot(c.x - x, c.y - y);
      if (d >= R * 1.3) continue;
      const dmg = Math.round(15 + 35 * (1 - d / (R * 1.3)));
      this.hp[p] = Math.max(0, this.hp[p] - dmg);
      this.feedback(p, "bad", `−${dmg}`);
      if (p !== shooter) this.feedback(shooter, "good", t("minigame.almofadas.hit"));
    }
    if (this.hp[0] <= 0 || this.hp[1] <= 0) {
      this.winner = this.hp[0] === this.hp[1] ? -1 : this.hp[0] > this.hp[1] ? 0 : 1;
      this.endAt = this.elapsed + 1.2;
    } else this.nextAt = this.elapsed + 0.8;
  }

  protected onUpdate(dt: number): void {
    if (this.boom) {
      this.boom.t += dt;
      if (this.boom.t > 0.6) this.boom = null;
    }
    if (this.endAt >= 0) {
      if (this.elapsed >= this.endAt) this.finish(this.winner);
      return;
    }
    const s = this.shot;
    if (s) {
      const steps = Math.max(1, Math.ceil(dt / 0.004));
      const h = dt / steps;
      for (let i = 0; i < steps && this.shot; i++) {
        s.vx += this.wind * h;
        s.vy += this.H * 0.9 * h;
        s.x += s.vx * h;
        s.y += s.vy * h;
        const foe = this.cannon(other(this.turn));
        if (s.x < -20 || s.x > this.w + 20 || s.y > this.H) {
          this.shot = null;
          this.feedback(this.turn, "bad", t("minigame.almofadas.out"));
          this.nextAt = this.elapsed + 0.6;
        } else if (s.y >= this.groundAt(s.x) || Math.hypot(s.x - foe.x, s.y - foe.y) < 20) {
          this.shot = null;
          this.explode(s.x, s.y);
        }
      }
      if (this.trail.length < 200) this.trail.push({ x: s.x, y: s.y });
      return;
    }
    if (this.nextAt >= 0) {
      if (this.elapsed >= this.nextAt) {
        this.nextAt = -1;
        this.turn = other(this.turn);
        this.clock = 0;
        this.newWind();
        this.autoAt = this.elapsed + 0.8 + this.mg.rng.next() * 0.6;
      }
      return;
    }
    this.clock += dt;
    if (this.clock >= TURN_SECONDS) {
      this.feedback(this.turn, "bad", t("minigame.timeout_move"));
      this.pull = null;
      this.autoShot(0.1);
    }
  }

  protected leader(): PlayerIndex | -1 {
    const [a, b] = this.hp;
    return a === b ? -1 : a > b ? 0 : 1;
  }

  protected override drawTurn(p: PlayerIndex): void {
    const g = this.ctx2d;
    this.fillGradient(0, 0, this.w, this.H, "#a9def7", "#eaf8ff");
    g.fillStyle = "rgba(255,255,255,.85)";
    for (const [cx, cy, r] of [
      [0.2, 0.28, 0.07],
      [0.7, 0.22, 0.09],
    ] as const) {
      const x = ((cx * this.w + this.elapsed * 8) % (this.w * 1.2)) - this.w * 0.1;
      g.beginPath();
      g.arc(x, cy * this.H, r * this.w, 0, Math.PI * 2);
      g.arc(x + r * this.w, cy * this.H + 6, r * this.w * 0.8, 0, Math.PI * 2);
      g.arc(x - r * this.w, cy * this.H + 6, r * this.w * 0.7, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = "#7bc96f";
    g.beginPath();
    g.moveTo(0, this.H);
    for (let i = 0; i < COLS; i++) g.lineTo((i / (COLS - 1)) * this.w, this.ground[i]!);
    g.lineTo(this.w, this.H);
    g.closePath();
    g.fill();
    for (const q of [0, 1] as PlayerIndex[]) {
      const c = this.cannon(q);
      this.shadowed(() => {
        g.fillStyle = P_COLORS[q];
        g.beginPath();
        g.roundRect(c.x - 18, c.y - 12, 36, 24, 8);
        g.fill();
      });
      this.drawFace(q, c.x, c.y - 34, 40);
      // Vida.
      g.fillStyle = "rgba(13,52,70,.2)";
      g.fillRect(c.x - 30, c.y - 66, 60, 8);
      g.fillStyle = this.hp[q] < 35 ? "#ff3b3b" : "#1f9d55";
      g.fillRect(c.x - 30, c.y - 66, (60 * this.hp[q]) / HP, 8);
    }
    if (this.trail.length) {
      g.fillStyle = "rgba(13,52,70,.35)";
      for (let i = 0; i < this.trail.length; i += 4)
        g.fillRect(this.trail[i]!.x - 2, this.trail[i]!.y - 2, 4, 4);
    }
    if (this.shot) {
      g.fillStyle = "#ffffff";
      g.strokeStyle = INK;
      g.lineWidth = 2;
      g.beginPath();
      g.roundRect(this.shot.x - 9, this.shot.y - 6, 18, 12, 5);
      g.fill();
      g.stroke();
    }
    if (this.boom) {
      g.fillStyle = `rgba(255,255,255,${1 - this.boom.t / 0.6})`;
      g.beginPath();
      g.arc(this.boom.x, this.boom.y, this.R * (0.6 + this.boom.t), 0, Math.PI * 2);
      g.fill();
    }
    // Mira: a linha de onde a almofada vai sair, pontinhos do começo do arco.
    if (this.pull && p === this.turn) {
      const v = this.velocity(this.pull.sx - this.pull.x, this.pull.sy - this.pull.y);
      const c = this.cannon(p);
      g.fillStyle = P_COLORS[p];
      let x = c.x;
      let y = c.y - 10;
      let vx = v.vx;
      let vy = v.vy;
      for (let i = 0; i < 14; i++) {
        for (let k = 0; k < 3; k++) {
          vx += (this.wind * 1) / 60;
          vy += (this.H * 0.9) / 60;
          x += vx / 60;
          y += vy / 60;
        }
        g.beginPath();
        g.arc(x, y, 4, 0, Math.PI * 2);
        g.fill();
      }
    }
    const name = t(CHARACTERS.find((c) => c.id === this.mg.characters[p])!.nameKey);
    this.text(t("minigame.turn_of", { name }), this.w / 2, this.H * 0.06, 22, INK);
    const left = Math.max(0, 1 - this.clock / TURN_SECONDS);
    g.fillStyle = "rgba(13,52,70,.15)";
    g.fillRect(this.w * 0.2, this.H * 0.095, this.w * 0.6, 8);
    g.fillStyle = left < 0.35 ? "#ff3b3b" : P_COLORS[p];
    g.fillRect(this.w * 0.2, this.H * 0.095, this.w * 0.6 * left, 8);
    // Vento.
    const wv = this.wind / (this.w * 0.25);
    this.text(t("minigame.almofadas.wind"), this.w / 2, this.H * 0.14, 15, INK, 500);
    g.strokeStyle = INK;
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(this.w / 2, this.H * 0.17);
    g.lineTo(this.w / 2 + wv * this.w * 0.2, this.H * 0.17);
    g.stroke();
    g.beginPath();
    g.arc(this.w / 2 + wv * this.w * 0.2, this.H * 0.17, 5, 0, Math.PI * 2);
    g.fill();
  }

  protected drawHalf(_p: PlayerIndex): void {}
}
