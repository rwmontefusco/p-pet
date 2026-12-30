import { CHARACTERS } from "../../content/characters";
import { other } from "../../core/match";
import type { PlayerIndex } from "../../core/types";
import { t } from "../../i18n/t";
import { INK, MiniGame, P_COLORS } from "../_base/MiniGame";
import type { PlayerPointer } from "../_base/TouchRouter";
import { tableFrame } from "../_base/util";

const LINES = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
] as const;
const MOVE_SECONDS = 6;
type Cell = PlayerIndex | null;

function lineWinner(cells: readonly (Cell | "draw")[]): PlayerIndex | null {
  for (const [a, b, c] of LINES) {
    const v = cells[a];
    if ((v === 0 || v === 1) && v === cells[b] && v === cells[c]) return v;
  }
  return null;
}

/**
 * Velha Gigante (estratégia, por turnos): 9 jogos da velha dentro de um grande. A casa onde você joga
 * manda o rival para o tabuleirinho da mesma posição. Tabuleirinho fechado: jogue onde quiser.
 * Ganhe 3 tabuleirinhos em linha. 6 s por jogada. Acabou o tempo: vence quem tem mais tabuleirinhos.
 */
export class VelhaGiganteGame extends MiniGame {
  protected override layout = "turns" as const;
  private cells: Cell[][] = [];
  private small: (Cell | "draw")[] = [];
  private forced = -1;
  private turn: PlayerIndex = 0;
  private clock = 0;
  private last: [number, number] | null = null;
  private endAt = -1;
  private winner: PlayerIndex | -1 = -1;
  private autoAt = 0;

  protected onStart(): void {
    this.cells = Array.from({ length: 9 }, () => Array<Cell>(9).fill(null));
    this.small = Array(9).fill(null);
    this.turn = this.mg.rng.int(0, 1) as PlayerIndex;
    this.autoAt = 0.5;
  }

  protected override currentTurn(): PlayerIndex {
    return this.turn;
  }

  private board(): { x0: number; y0: number; size: number } {
    const size = Math.min(this.w - 24, this.H * 0.62);
    return { x0: (this.w - size) / 2, y0: this.H * 0.56 - size / 2, size };
  }

  private legal(): [number, number][] {
    const out: [number, number][] = [];
    const boards =
      this.forced >= 0 && this.small[this.forced] === null ? [this.forced] : [...Array(9).keys()];
    for (const b of boards) {
      if (this.small[b] !== null) continue;
      for (let c = 0; c < 9; c++) if (this.cells[b]![c] === null) out.push([b, c]);
    }
    return out;
  }

  protected onPointer(e: PlayerPointer): void {
    if (e.kind !== "down" || e.player !== this.turn || this.endAt >= 0) return;
    if (e.key) {
      const l = this.legal();
      if (l.length) this.place(...l[0]!);
      return;
    }
    const x = e.player === 0 ? e.x : this.w - e.x;
    const y = e.player === 0 ? e.y : this.H - e.y;
    const { x0, y0, size } = this.board();
    const col = Math.floor(((x - x0) / size) * 9);
    const row = Math.floor(((y - y0) / size) * 9);
    if (col < 0 || col > 8 || row < 0 || row > 8) return;
    const b = Math.floor(row / 3) * 3 + Math.floor(col / 3);
    const c = (row % 3) * 3 + (col % 3);
    if (this.legal().some(([lb, lc]) => lb === b && lc === c)) this.place(b, c);
    else this.feedback(this.turn, "bad", t("minigame.velha_gigante.not_here"));
  }

  private place(b: number, c: number): void {
    const p = this.turn;
    this.cells[b]![c] = p;
    this.last = [b, c];
    const w = lineWinner(this.cells[b]!);
    if (w !== null) {
      this.small[b] = w;
      this.feedback(p, "good", t("minigame.velha_gigante.board"));
    } else if (this.cells[b]!.every((v) => v !== null)) this.small[b] = "draw";
    const big = lineWinner(this.small);
    if (big !== null) {
      this.winner = big;
      this.feedback(big, "good", t("minigame.velha_gigante.win"));
      this.endAt = this.elapsed + 1.2;
      return;
    }
    this.forced = c;
    this.turn = other(p);
    this.clock = 0;
    this.autoAt = this.elapsed + 0.4 + this.mg.rng.next() * 0.4;
    if (this.legal().length === 0) {
      this.winner = this.leader();
      this.endAt = this.elapsed + 0.8;
    }
  }

  protected override onAuto(): void {
    if (this.elapsed < this.autoAt || this.endAt >= 0) return;
    const l = this.legal();
    if (!l.length) return;
    const p = this.turn;
    const wins = l.find(([b, c]) => {
      this.cells[b]![c] = p;
      const ok = lineWinner(this.cells[b]!) === p;
      this.cells[b]![c] = null;
      return ok;
    });
    this.place(...(wins ?? this.mg.rng.pick(l)));
  }

  protected onUpdate(dt: number): void {
    if (this.endAt >= 0) {
      if (this.elapsed >= this.endAt) this.finish(this.winner);
      return;
    }
    this.clock += dt;
    if (this.clock >= MOVE_SECONDS) {
      this.feedback(this.turn, "bad", t("minigame.timeout_move"));
      this.place(...this.mg.rng.pick(this.legal()));
    }
  }

  protected leader(): PlayerIndex | -1 {
    const a = this.small.filter((v) => v === 0).length;
    const b = this.small.filter((v) => v === 1).length;
    return a === b ? -1 : a > b ? 0 : 1;
  }

  private mark(p: PlayerIndex, x: number, y: number, r: number): void {
    const g = this.ctx2d;
    g.strokeStyle = P_COLORS[p];
    g.lineWidth = Math.max(3, r * 0.28);
    g.lineCap = "round";
    g.beginPath();
    if (p === 0) g.arc(x, y, r * 0.7, 0, Math.PI * 2);
    else {
      g.moveTo(x - r * 0.65, y - r * 0.65);
      g.lineTo(x + r * 0.65, y + r * 0.65);
      g.moveTo(x + r * 0.65, y - r * 0.65);
      g.lineTo(x - r * 0.65, y + r * 0.65);
    }
    g.stroke();
  }

  protected override drawTurn(p: PlayerIndex): void {
    const g = this.ctx2d;
    const name = t(CHARACTERS.find((c) => c.id === this.mg.characters[p])!.nameKey);
    this.drawFace(p, this.w * 0.12, this.H * 0.07, 50);
    this.text(t("minigame.turn_of", { name }), this.w * 0.55, this.H * 0.06, 22, INK);
    const left = Math.max(0, 1 - this.clock / MOVE_SECONDS);
    g.fillStyle = "rgba(13,52,70,.15)";
    g.fillRect(this.w * 0.3, this.H * 0.105, this.w * 0.6, 8);
    g.fillStyle = left < 0.35 ? "#ff3b3b" : P_COLORS[p];
    g.fillRect(this.w * 0.3, this.H * 0.105, this.w * 0.6 * left, 8);
    this.mark(p, this.w * 0.12, this.H * 0.16, 14);
    this.text(t("minigame.velha_gigante.your_mark"), this.w * 0.5, this.H * 0.16, 16, INK, 500);

    g.save();
    tableFrame(g, p, this.w, this.H);
    const { x0, y0, size } = this.board();
    const s3 = size / 3;
    const s9 = size / 9;
    g.fillStyle = "#ffffff";
    g.beginPath();
    g.roundRect(x0 - 6, y0 - 6, size + 12, size + 12, 16);
    g.fill();
    const open = new Set(this.legal().map(([b]) => b));
    for (let b = 0; b < 9; b++) {
      const bx = x0 + (b % 3) * s3;
      const by = y0 + Math.floor(b / 3) * s3;
      if (open.has(b) && this.endAt < 0) {
        g.fillStyle = p === 0 ? "rgba(47,124,246,.16)" : "rgba(240,72,72,.16)";
        g.fillRect(bx + 3, by + 3, s3 - 6, s3 - 6);
      }
      g.strokeStyle = "rgba(13,52,70,.25)";
      g.lineWidth = 1.5;
      for (let i = 1; i < 3; i++) {
        g.beginPath();
        g.moveTo(bx + i * s9, by + 6);
        g.lineTo(bx + i * s9, by + s3 - 6);
        g.moveTo(bx + 6, by + i * s9);
        g.lineTo(bx + s3 - 6, by + i * s9);
        g.stroke();
      }
      for (let c = 0; c < 9; c++) {
        const v = this.cells[b]![c];
        if (v === null || v === undefined) continue;
        const cx = bx + (c % 3) * s9 + s9 / 2;
        const cy = by + Math.floor(c / 3) * s9 + s9 / 2;
        this.mark(v, cx, cy, s9 * 0.42);
        if (this.last && this.last[0] === b && this.last[1] === c) {
          g.strokeStyle = "#ffd23f";
          g.lineWidth = 3;
          g.strokeRect(cx - s9 / 2 + 2, cy - s9 / 2 + 2, s9 - 4, s9 - 4);
        }
      }
      const sv = this.small[b];
      if (sv === 0 || sv === 1) {
        g.fillStyle = "rgba(255,255,255,.75)";
        g.fillRect(bx + 2, by + 2, s3 - 4, s3 - 4);
        this.mark(sv, bx + s3 / 2, by + s3 / 2, s3 * 0.4);
      }
    }
    g.strokeStyle = INK;
    g.lineWidth = 4;
    for (let i = 1; i < 3; i++) {
      g.beginPath();
      g.moveTo(x0 + i * s3, y0);
      g.lineTo(x0 + i * s3, y0 + size);
      g.moveTo(x0, y0 + i * s3);
      g.lineTo(x0 + size, y0 + i * s3);
      g.stroke();
    }
    g.restore();
  }

  protected drawHalf(_p: PlayerIndex): void {}
}
