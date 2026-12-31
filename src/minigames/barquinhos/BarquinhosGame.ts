import { other } from "../../core/match";
import type { PlayerIndex } from "../../core/types";
import { t } from "../../i18n/t";
import { INK, MiniGame, P_COLORS } from "../_base/MiniGame";
import type { PlayerPointer } from "../_base/TouchRouter";

const N = 5;
const SHIPS = [3, 2, 2];
const MISS_COOLDOWN = 0.9;

type Shot = "hit" | "miss" | null;

/**
 * Barquinhos (dedução rápida, simultâneo): o mar do rival fica na sua metade, com 3 barquinhos
 * escondidos (de 3, 2 e 2 casas). Toque para jogar uma bolinha. Acertou, joga de novo na hora;
 * errou, espera um pouco. Quem afundar todos os barquinhos do rival primeiro vence.
 */
export class BarquinhosGame extends MiniGame {
  /** fleets[p] = barcos do jogador p, cada um como lista de casas (r*N+c). */
  private fleets: [number[][], number[][]] = [[], []];
  /** shots[p] = tiros que p deu no mar do rival. */
  private shots: [Shot[], Shot[]] = [[], []];
  private wait: [number, number] = [0, 0];
  private autoAt: [number, number] = [0, 0];

  protected onStart(): void {
    for (const p of [0, 1] as PlayerIndex[]) {
      this.fleets[p] = this.place();
      this.shots[p] = Array<Shot>(N * N).fill(null);
    }
    this.autoAt = [0.5 + this.mg.rng.next(), 0.5 + this.mg.rng.next()];
  }

  private place(): number[][] {
    const used = new Set<number>();
    const fleet: number[][] = [];
    for (const len of SHIPS) {
      for (let tries = 0; tries < 200; tries++) {
        const horiz = this.mg.rng.next() < 0.5;
        const r = this.mg.rng.int(0, horiz ? N - 1 : N - len);
        const c = this.mg.rng.int(0, horiz ? N - len : N - 1);
        const cells = Array.from({ length: len }, (_, i) => (horiz ? r * N + c + i : (r + i) * N + c));
        if (cells.some((x) => used.has(x))) continue;
        for (const x of cells) used.add(x);
        fleet.push(cells);
        break;
      }
    }
    return fleet;
  }

  /** Barcos do rival de p ainda não afundados. */
  private afloat(p: PlayerIndex): number {
    return this.fleets[other(p)].filter((ship) => ship.some((x) => this.shots[p][x] !== "hit")).length;
  }

  private grid(): { x0: number; y0: number; cell: number } {
    const cell = Math.min((this.w - 40) / N, (this.h * 0.7) / N);
    return { x0: (this.w - cell * N) / 2, y0: this.h * 0.2, cell };
  }

  private fire(p: PlayerIndex, i: number): void {
    if (i < 0 || i >= N * N || this.shots[p][i] !== null || this.wait[p] > 0) return;
    const ship = this.fleets[other(p)].find((s) => s.includes(i));
    if (!ship) {
      this.shots[p][i] = "miss";
      this.wait[p] = MISS_COOLDOWN;
      this.feedback(p, "bad", t("minigame.barquinhos.water"));
      return;
    }
    this.shots[p][i] = "hit";
    const sunk = ship.every((x) => this.shots[p][x] === "hit");
    this.feedback(p, "good", t(sunk ? "minigame.barquinhos.sunk" : "minigame.barquinhos.hit"));
    if (sunk)
      this.feedback(other(p), "bad", t("minigame.barquinhos.lost"), { x: this.w / 2, y: this.h * 0.94 });
    if (this.afloat(p) === 0) this.finish(p);
  }

  protected onPointer(e: PlayerPointer): void {
    if (e.kind !== "down") return;
    if (e.key) {
      this.fire(e.player, this.shots[e.player].indexOf(null));
      return;
    }
    const { x0, y0, cell } = this.grid();
    const c = Math.floor((e.x - x0) / cell);
    const r = Math.floor((e.y - y0) / cell);
    if (c >= 0 && c < N && r >= 0 && r < N) this.fire(e.player, r * N + c);
  }

  protected override onAuto(): void {
    for (const p of [0, 1] as PlayerIndex[]) {
      if (this.elapsed < this.autoAt[p] || this.wait[p] > 0) continue;
      const s = this.shots[p];
      // Caça e mira: perto de um acerto de barco ainda vivo, senão em qualquer casa livre.
      const near: number[] = [];
      s.forEach((v, i) => {
        if (v !== "hit") return;
        const ship = this.fleets[other(p)].find((sh) => sh.includes(i))!;
        if (ship.every((x) => s[x] === "hit")) return;
        const r = Math.floor(i / N);
        const c = i % N;
        for (const [dr, dc] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ] as const) {
          const rr = r + dr;
          const cc = c + dc;
          if (rr >= 0 && rr < N && cc >= 0 && cc < N && s[rr * N + cc] === null) near.push(rr * N + cc);
        }
      });
      const free = s.map((v, i) => (v === null ? i : -1)).filter((i) => i >= 0);
      this.fire(p, near.length ? this.mg.rng.pick(near) : this.mg.rng.pick(free));
      this.autoAt[p] = this.elapsed + 0.3 + this.mg.rng.next() * 0.4;
    }
  }

  protected onUpdate(dt: number): void {
    for (const p of [0, 1] as PlayerIndex[]) this.wait[p] = Math.max(0, this.wait[p] - dt);
  }

  protected leader(): PlayerIndex | -1 {
    const hits = (p: PlayerIndex) => this.shots[p].filter((v) => v === "hit").length;
    const a = hits(0);
    const b = hits(1);
    return a === b ? -1 : a > b ? 0 : 1;
  }

  protected drawHalf(p: PlayerIndex): void {
    const g = this.ctx2d;
    this.fillGradient(0, 0, this.w, this.h, "#1a8fb0", "#5fd3e6");
    // Ondinhas no mar.
    g.strokeStyle = "rgba(255,255,255,.16)";
    g.lineWidth = 3;
    for (let y = 18; y < this.h; y += 38) {
      g.beginPath();
      for (let x = -20; x < this.w + 20; x += 8) {
        const yy = y + Math.sin((x + this.elapsed * 40) / 22) * 4;
        if (x === -20) g.moveTo(x, yy);
        else g.lineTo(x, yy);
      }
      g.stroke();
    }
    const { x0, y0, cell } = this.grid();
    const sunkCells = new Set(
      this.fleets[other(p)].filter((ship) => ship.every((x) => this.shots[p][x] === "hit")).flat(),
    );
    for (let i = 0; i < N * N; i++) {
      const x = x0 + (i % N) * cell;
      const y = y0 + Math.floor(i / N) * cell;
      const v = this.shots[p][i];
      g.fillStyle = sunkCells.has(i) ? "#7a5230" : v === "hit" ? "#ff6b5a" : "rgba(255,255,255,.22)";
      g.beginPath();
      g.roundRect(x + 3, y + 3, cell - 6, cell - 6, 10);
      g.fill();
      if (v === "miss") {
        g.fillStyle = "rgba(255,255,255,.8)";
        g.beginPath();
        g.arc(x + cell / 2, y + cell / 2, cell * 0.12, 0, Math.PI * 2);
        g.fill();
      } else if (v === "hit") {
        g.strokeStyle = "#fff";
        g.lineWidth = 4;
        g.beginPath();
        g.moveTo(x + cell * 0.3, y + cell * 0.3);
        g.lineTo(x + cell * 0.7, y + cell * 0.7);
        g.moveTo(x + cell * 0.7, y + cell * 0.3);
        g.lineTo(x + cell * 0.3, y + cell * 0.7);
        g.stroke();
      }
    }
    if (this.wait[p] > 0) {
      g.fillStyle = "rgba(13,52,70,.25)";
      g.fillRect(x0, y0, cell * N, cell * N);
      g.fillStyle = P_COLORS[p];
      g.fillRect(x0, y0 + cell * N + 6, cell * N * (this.wait[p] / MISS_COOLDOWN), 6);
    }
    this.text(t("minigame.barquinhos.left", { n: this.afloat(p) }), this.w / 2, this.h * 0.09, 18, INK, 500);
  }
}
