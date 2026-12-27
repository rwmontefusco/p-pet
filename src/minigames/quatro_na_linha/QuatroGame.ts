import { CHARACTERS } from "../../content/characters";
import { other } from "../../core/match";
import type { PlayerIndex } from "../../core/types";
import { t } from "../../i18n/t";
import { INK, MiniGame, P_COLORS } from "../_base/MiniGame";
import type { PlayerPointer } from "../_base/TouchRouter";

const COLS = 6;
const ROWS = 5;
const MOVE_SECONDS = 5;

/**
 * Quatro na Linha (estratégia, por turnos): Lig-4 numa grade de 6 colunas por 5 linhas, 5 s por jogada.
 * O tabuleiro fica parado na mesa (as peças caem para o lado do jogador 1); só o cabeçalho gira
 * para o jogador da vez. Estourou o tempo, a peça cai numa coluna sorteada.
 */
export class QuatroGame extends MiniGame {
  protected override layout = "turns" as const;
  /** grid[col][row], row 0 = embaixo (lado do jogador 1). */
  private grid: (PlayerIndex | null)[][] = [];
  private turn: PlayerIndex = 0;
  private clock = 0;
  private falling: { col: number; row: number; y: number; p: PlayerIndex } | null = null;
  private win: { p: PlayerIndex; cells: [number, number][] } | null = null;
  private endAt = -1;
  private autoAt = 0;

  protected onStart(): void {
    this.grid = Array.from({ length: COLS }, () => Array<PlayerIndex | null>(ROWS).fill(null));
    this.turn = this.mg.rng.int(0, 1) as PlayerIndex;
    this.autoAt = 0.5 + this.mg.rng.next();
  }

  protected override currentTurn(): PlayerIndex {
    return this.turn;
  }

  private board(): { x0: number; y0: number; cell: number } {
    const cell = Math.min((this.w - 32) / COLS, (this.H * 0.55) / ROWS);
    return { x0: (this.w - cell * COLS) / 2, y0: this.H / 2 - (cell * ROWS) / 2, cell };
  }

  private openCols(): number[] {
    return Array.from({ length: COLS }, (_, c) => c).filter((c) => this.grid[c]![ROWS - 1] === null);
  }

  protected onPointer(e: PlayerPointer): void {
    if (e.kind !== "down" || e.player !== this.turn) return;
    if (e.key) {
      this.drop(this.openCols()[Math.floor(this.openCols().length / 2)] ?? 0);
      return;
    }
    const worldX = e.player === 0 ? e.x : this.w - e.x;
    const { x0, cell } = this.board();
    const col = Math.floor((worldX - x0) / cell);
    if (col >= 0 && col < COLS) this.drop(col);
  }

  private drop(col: number): void {
    if (this.falling || this.win || this.endAt >= 0) return;
    const row = this.grid[col]?.indexOf(null) ?? -1;
    if (row < 0) {
      this.feedback(this.turn, "bad", t("minigame.quatro_na_linha.full"));
      return;
    }
    this.falling = { col, row, y: ROWS + 0.5, p: this.turn };
  }

  protected override onAuto(): void {
    if (this.falling || this.elapsed < this.autoAt) return;
    const open = this.openCols();
    if (open.length === 0) return;
    const winning = open.find((c) => this.wouldWin(c, this.turn));
    const block = open.find((c) => this.wouldWin(c, other(this.turn)));
    this.drop(winning ?? block ?? open[this.mg.rng.int(0, open.length - 1)]!);
    this.autoAt = this.elapsed + 0.6 + this.mg.rng.next() * 0.6;
  }

  private wouldWin(col: number, p: PlayerIndex): boolean {
    const row = this.grid[col]!.indexOf(null);
    if (row < 0) return false;
    this.grid[col]![row] = p;
    const w = this.lineAt(col, row);
    this.grid[col]![row] = null;
    return w !== null;
  }

  private lineAt(col: number, row: number): [number, number][] | null {
    const p = this.grid[col]![row];
    if (p === null || p === undefined) return null;
    for (const [dc, dr] of [
      [1, 0],
      [0, 1],
      [1, 1],
      [1, -1],
    ] as const) {
      const cells: [number, number][] = [[col, row]];
      for (const s of [1, -1]) {
        let c = col + dc * s;
        let r = row + dr * s;
        while (c >= 0 && c < COLS && r >= 0 && r < ROWS && this.grid[c]![r] === p) {
          cells.push([c, r]);
          c += dc * s;
          r += dr * s;
        }
      }
      if (cells.length >= 4) return cells;
    }
    return null;
  }

  protected onUpdate(dt: number): void {
    if (this.endAt >= 0) {
      if (this.elapsed >= this.endAt) this.finish(this.win ? this.win.p : -1);
      return;
    }
    if (this.falling) {
      const f = this.falling;
      f.y -= dt * 14;
      if (f.y <= f.row) {
        this.grid[f.col]![f.row] = f.p;
        this.falling = null;
        const line = this.lineAt(f.col, f.row);
        if (line) {
          this.win = { p: f.p, cells: line };
          this.feedback(f.p, "good", t("minigame.quatro_na_linha.four"));
          this.endAt = this.elapsed + 1;
          return;
        }
        if (this.openCols().length === 0) {
          this.endAt = this.elapsed + 0.6;
          return;
        }
        this.turn = other(this.turn);
        this.clock = 0;
        this.autoAt = this.elapsed + 0.6 + this.mg.rng.next() * 0.6;
      }
      return;
    }
    this.clock += dt;
    if (this.clock >= MOVE_SECONDS) {
      this.feedback(this.turn, "bad", t("minigame.timeout_move"));
      const open = this.openCols();
      this.drop(open[this.mg.rng.int(0, open.length - 1)]!);
      this.clock = 0;
    }
  }

  protected leader(): PlayerIndex | -1 {
    return this.win ? this.win.p : -1;
  }

  protected override drawTurn(p: PlayerIndex): void {
    const g = this.ctx2d;
    g.fillStyle = P_COLORS[p];
    g.fillRect(0, 0, this.w, this.H * 0.04);
    this.drawFace(p, this.w * 0.15, this.H * 0.12, 60);
    const name = t(CHARACTERS.find((c) => c.id === this.mg.characters[p])!.nameKey);
    this.text(t("minigame.turn_of", { name }), this.w * 0.58, this.H * 0.1, 24, INK);
    const left = Math.max(0, 1 - this.clock / MOVE_SECONDS);
    g.fillStyle = "rgba(13,52,70,.15)";
    g.fillRect(this.w * 0.35, this.H * 0.15, this.w * 0.5, 10);
    g.fillStyle = left < 0.35 ? "#ff3b3b" : P_COLORS[p];
    g.fillRect(this.w * 0.35, this.H * 0.15, this.w * 0.5 * left, 10);

    // O tabuleiro fica na orientação da mesa: desfaz o giro do jogador 2.
    g.save();
    if (p === 1) {
      g.translate(this.w, this.H);
      g.rotate(Math.PI);
    }
    const { x0, y0, cell } = this.board();
    g.fillStyle = "#1fb5c9";
    g.beginPath();
    g.roundRect(x0 - 8, y0 - 8, cell * COLS + 16, cell * ROWS + 16, 18);
    g.fill();
    const rowY = (r: number) => y0 + (ROWS - 1 - r) * cell + cell / 2;
    for (let c = 0; c < COLS; c++) {
      for (let r = 0; r < ROWS; r++) {
        const v = this.grid[c]![r];
        g.fillStyle = v === null || v === undefined ? "#e8f7fb" : P_COLORS[v];
        g.beginPath();
        g.arc(x0 + c * cell + cell / 2, rowY(r), cell * 0.38, 0, Math.PI * 2);
        g.fill();
      }
    }
    if (this.falling) {
      const f = this.falling;
      g.fillStyle = P_COLORS[f.p];
      g.beginPath();
      g.arc(
        x0 + f.col * cell + cell / 2,
        y0 + (ROWS - 1 - f.y) * cell + cell / 2,
        cell * 0.38,
        0,
        Math.PI * 2,
      );
      g.fill();
    }
    if (this.win) {
      g.strokeStyle = "#ffd23f";
      g.lineWidth = 6;
      for (const [c, r] of this.win.cells) {
        g.beginPath();
        g.arc(x0 + c * cell + cell / 2, rowY(r), cell * 0.42, 0, Math.PI * 2);
        g.stroke();
      }
    }
    g.restore();
  }

  protected drawHalf(_p: PlayerIndex): void {}
}
