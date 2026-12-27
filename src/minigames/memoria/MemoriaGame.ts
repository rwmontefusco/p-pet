import { CHARACTERS } from "../../content/characters";
import { ITEMS } from "../../content/items";
import { other } from "../../core/match";
import type { PlayerIndex } from "../../core/types";
import { t } from "../../i18n/t";
import { animalSvg, itemSvg } from "../../ui/icons";
import { INK, MiniGame, P_COLORS, svgImage } from "../_base/MiniGame";
import type { PlayerPointer } from "../_base/TouchRouter";

const COLS = 4;
const ROWS = 4;

interface Card {
  kind: number;
  open: boolean;
  matched: boolean;
  /** 0 = de costas, 1 = virada. Anima a virada. */
  flip: number;
}

/**
 * Memória do Pet Shop (memória, por turnos): grade 4×4 com 8 pares (os 4 bichos e os 4 itens).
 * Quem acerta um par joga de novo. Vence quem fizer mais pares. A tela gira para o jogador da vez.
 */
export class MemoriaGame extends MiniGame {
  protected override layout = "turns" as const;
  private cards: Card[] = [];
  private turn: PlayerIndex = 0;
  private picks: number[] = [];
  private hideAt = -1;
  private pairs: [number, number] = [0, 0];
  private seen = new Map<number, number[]>();
  private autoAt = 0;
  private images: (HTMLImageElement | null)[] = [];

  protected onStart(): void {
    this.images = [
      ...CHARACTERS.map((c) => svgImage(animalSvg(c.id))),
      ...ITEMS.map((i) => svgImage(itemSvg(i.id))),
    ];
    const kinds = Array.from({ length: (COLS * ROWS) / 2 }, (_, i) => [i, i]).flat();
    for (let i = kinds.length - 1; i > 0; i--) {
      const j = this.mg.rng.int(0, i);
      [kinds[i], kinds[j]] = [kinds[j]!, kinds[i]!];
    }
    this.cards = kinds.map((kind) => ({ kind, open: false, matched: false, flip: 0 }));
    this.turn = this.mg.rng.int(0, 1) as PlayerIndex;
    this.autoAt = 0.6;
  }

  protected override currentTurn(): PlayerIndex {
    return this.turn;
  }

  private grid(): { x0: number; y0: number; size: number; gap: number } {
    const gap = 10;
    const size = Math.min((this.w - 32 - gap * (COLS - 1)) / COLS, (this.H * 0.64 - gap * (ROWS - 1)) / ROWS);
    const gw = size * COLS + gap * (COLS - 1);
    return { x0: (this.w - gw) / 2, y0: this.H * 0.24, size, gap };
  }

  private cardAt(x: number, y: number): number {
    const { x0, y0, size, gap } = this.grid();
    const c = Math.floor((x - x0) / (size + gap));
    const r = Math.floor((y - y0) / (size + gap));
    if (c < 0 || c >= COLS || r < 0 || r >= ROWS) return -1;
    return r * COLS + c;
  }

  protected onPointer(e: PlayerPointer): void {
    if (e.kind !== "down" || e.player !== this.turn) return;
    const i = e.key ? this.cards.findIndex((c) => !c.open && !c.matched) : this.cardAt(e.x, e.y);
    this.pick(i);
  }

  private pick(i: number): void {
    const c = this.cards[i];
    if (!c || c.open || c.matched || this.picks.length >= 2 || this.hideAt >= 0) return;
    c.open = true;
    this.picks.push(i);
    const list = this.seen.get(c.kind) ?? [];
    if (!list.includes(i)) list.push(i);
    this.seen.set(c.kind, list);
    if (this.picks.length < 2) return;
    const [a, b] = this.picks.map((k) => this.cards[k]!);
    if (a!.kind === b!.kind) {
      a!.matched = b!.matched = true;
      this.pairs[this.turn] += 1;
      this.picks = [];
      this.feedback(this.turn, "good", t("minigame.memoria.pair"));
      if (this.cards.every((x) => x.matched)) {
        const [p0, p1] = this.pairs;
        this.finish(p0 === p1 ? -1 : p0 > p1 ? 0 : 1);
      }
    } else {
      this.feedback(this.turn, "bad", t("minigame.memoria.miss"));
      this.hideAt = this.elapsed + 0.9;
    }
    this.autoAt = this.elapsed + 0.5;
  }

  protected override onAuto(): void {
    if (this.elapsed < this.autoAt || this.hideAt >= 0) return;
    this.autoAt = this.elapsed + 0.45;
    const closed = this.cards.map((c, i) => ({ c, i })).filter((x) => !x.c.open && !x.c.matched);
    if (closed.length === 0) return;
    const open = this.picks[0];
    if (open !== undefined) {
      const known = (this.seen.get(this.cards[open]!.kind) ?? []).find(
        (i) => i !== open && !this.cards[i]!.matched,
      );
      if (known !== undefined && this.mg.rng.next() < 0.7) {
        this.pick(known);
        return;
      }
    } else {
      for (const [, idx] of this.seen) {
        const live = idx.filter((i) => !this.cards[i]!.matched);
        if (live.length === 2 && this.mg.rng.next() < 0.6) {
          this.pick(live[0]!);
          return;
        }
      }
    }
    this.pick(closed[this.mg.rng.int(0, closed.length - 1)]!.i);
  }

  protected onUpdate(dt: number): void {
    for (const c of this.cards) {
      const target = c.open || c.matched ? 1 : 0;
      c.flip += Math.sign(target - c.flip) * Math.min(Math.abs(target - c.flip), dt * 6);
    }
    if (this.hideAt >= 0 && this.elapsed >= this.hideAt) {
      for (const i of this.picks) this.cards[i]!.open = false;
      this.picks = [];
      this.hideAt = -1;
      this.turn = other(this.turn);
      this.autoAt = this.elapsed + 0.6;
    }
  }

  protected leader(): PlayerIndex | -1 {
    const [a, b] = this.pairs;
    return a === b ? -1 : a > b ? 0 : 1;
  }

  protected override drawTurn(p: PlayerIndex): void {
    const g = this.ctx2d;
    g.fillStyle = P_COLORS[p];
    g.fillRect(0, 0, this.w, this.H * 0.04);
    this.drawFace(p, this.w * 0.15, this.H * 0.12, 64);
    this.text(
      t("minigame.turn_of", { name: t(CHARACTERS.find((c) => c.id === this.mg.characters[p])!.nameKey) }),
      this.w * 0.58,
      this.H * 0.1,
      24,
      INK,
    );
    this.text(
      t("minigame.memoria.pairs", { a: this.pairs[p], b: this.pairs[other(p)] }),
      this.w * 0.58,
      this.H * 0.16,
      18,
      INK,
      500,
    );
    const { x0, y0, size, gap } = this.grid();
    this.cards.forEach((c, i) => {
      const x = x0 + (i % COLS) * (size + gap);
      const y = y0 + Math.floor(i / COLS) * (size + gap);
      const sx = Math.abs(Math.cos(c.flip * Math.PI));
      const face = c.flip > 0.5;
      g.save();
      g.translate(x + size / 2, y + size / 2);
      g.scale(Math.max(0.05, sx), 1);
      g.fillStyle = face ? (c.matched ? "#fff7d1" : "#ffffff") : "#f6d58e";
      g.strokeStyle = c.matched ? "#ffd23f" : INK;
      g.lineWidth = 3;
      g.beginPath();
      g.roundRect(-size / 2, -size / 2, size, size, 12);
      g.fill();
      g.stroke();
      if (face) {
        const img = this.images[c.kind];
        if (img?.complete && img.naturalWidth)
          g.drawImage(img, -size * 0.38, -size * 0.38, size * 0.76, size * 0.76);
        else this.text(String(c.kind + 1), 0, 0, size * 0.4, INK);
      } else {
        g.fillStyle = "rgba(13,52,70,.25)";
        for (const [dx, dy, r] of [
          [0, 0.08, 0.16],
          [-0.17, -0.12, 0.07],
          [0, -0.2, 0.07],
          [0.17, -0.12, 0.07],
        ] as const) {
          g.beginPath();
          g.arc(dx * size, dy * size, r * size, 0, Math.PI * 2);
          g.fill();
        }
      }
      g.restore();
    });
  }

  protected drawHalf(_p: PlayerIndex): void {}
}
