import { CHARACTERS } from "../../content/characters";
import { ITEMS } from "../../content/items";
import type { PlayerIndex } from "../../core/types";
import { t } from "../../i18n/t";
import { animalSvg, itemSvg } from "../../ui/icons";
import { INK, MiniGame, P_COLORS, svgImage } from "../_base/MiniGame";
import type { PlayerPointer } from "../_base/TouchRouter";
import { shuffle } from "../_base/util";

const COLS = 4;
const ROWS = 3;
const PEEK = 1.6;

interface Card {
  kind: number;
  open: boolean;
  done: boolean;
}

/**
 * Par Relâmpago (memória, simultâneo): cada um tem a própria mesa de 12 cartas. Elas aparecem por
 * um instante e viram. Ache os 6 pares antes do rival. Errou, as cartas ficam à mostra meio segundo.
 */
export class ParRelampagoGame extends MiniGame {
  private cards: [Card[], Card[]] = [[], []];
  private picks: [number[], number[]] = [[], []];
  private hideAt: [number, number] = [-1, -1];
  private images: (HTMLImageElement | null)[] = [];
  private memory: [Map<number, number[]>, Map<number, number[]>] = [new Map(), new Map()];
  private autoAt: [number, number] = [0, 0];

  protected onStart(): void {
    this.images = [
      ...CHARACTERS.map((c) => svgImage(animalSvg(c.id))),
      ...ITEMS.slice(0, 2).map((i) => svgImage(itemSvg(i.id))),
    ];
    for (const p of [0, 1] as PlayerIndex[]) {
      const kinds = shuffle(this.mg.rng, Array.from({ length: (COLS * ROWS) / 2 }, (_, i) => [i, i]).flat());
      this.cards[p] = kinds.map((kind) => ({ kind, open: false, done: false }));
    }
    this.autoAt = [PEEK + 0.4 + this.mg.rng.next() * 0.4, PEEK + 0.4 + this.mg.rng.next() * 0.4];
  }

  private grid(): { x0: number; y0: number; size: number; gap: number } {
    const gap = 8;
    const size = Math.min((this.w - 32 - gap * (COLS - 1)) / COLS, (this.h * 0.78 - gap * (ROWS - 1)) / ROWS);
    return { x0: (this.w - size * COLS - gap * (COLS - 1)) / 2, y0: this.h * 0.16, size, gap };
  }

  private pairs(p: PlayerIndex): number {
    return this.cards[p].filter((c) => c.done).length / 2;
  }

  protected onPointer(e: PlayerPointer): void {
    if (e.kind !== "down" || this.elapsed < PEEK) return;
    const p = e.player;
    if (e.key) {
      this.pick(
        p,
        this.cards[p].findIndex((c) => !c.open && !c.done),
      );
      return;
    }
    const { x0, y0, size, gap } = this.grid();
    const c = Math.floor((e.x - x0) / (size + gap));
    const r = Math.floor((e.y - y0) / (size + gap));
    if (c >= 0 && c < COLS && r >= 0 && r < ROWS) this.pick(p, r * COLS + c);
  }

  private pick(p: PlayerIndex, i: number): void {
    const card = this.cards[p][i];
    if (!card || card.open || card.done || this.hideAt[p] >= 0 || this.picks[p].length >= 2) return;
    card.open = true;
    this.picks[p].push(i);
    const seen = this.memory[p].get(card.kind) ?? [];
    if (!seen.includes(i)) this.memory[p].set(card.kind, [...seen, i]);
    if (this.picks[p].length < 2) return;
    const [a, b] = this.picks[p] as [number, number];
    const ca = this.cards[p][a]!;
    const cb = this.cards[p][b]!;
    if (ca.kind === cb.kind) {
      ca.done = cb.done = true;
      this.picks[p] = [];
      this.feedback(p, "good", t("minigame.memoria.pair"));
      if (this.pairs(p) === (COLS * ROWS) / 2) this.finish(p);
    } else {
      this.feedback(p, "bad", t("minigame.memoria.miss"));
      this.hideAt[p] = this.elapsed + 0.55;
    }
  }

  protected override onAuto(): void {
    for (const p of [0, 1] as PlayerIndex[]) {
      if (this.elapsed < this.autoAt[p] || this.hideAt[p] >= 0) continue;
      const cards = this.cards[p];
      const closed = cards.map((_, i) => i).filter((i) => !cards[i]!.open && !cards[i]!.done);
      let i = -1;
      const first = this.picks[p][0];
      if (first !== undefined) {
        const known = (this.memory[p].get(cards[first]!.kind) ?? []).find(
          (j) => j !== first && closed.includes(j),
        );
        i = known !== undefined && this.mg.rng.next() < 0.75 ? known : this.mg.rng.pick(closed);
      } else {
        const pair = [...this.memory[p].values()].find(
          (v) => v.filter((j) => closed.includes(j)).length === 2,
        );
        i = pair && this.mg.rng.next() < 0.7 ? pair[0]! : this.mg.rng.pick(closed);
      }
      this.pick(p, i);
      this.autoAt[p] = this.elapsed + 0.35 + this.mg.rng.next() * 0.45;
    }
  }

  protected onUpdate(): void {
    for (const p of [0, 1] as PlayerIndex[]) {
      if (this.hideAt[p] >= 0 && this.elapsed >= this.hideAt[p]) {
        for (const i of this.picks[p]) this.cards[p][i]!.open = false;
        this.picks[p] = [];
        this.hideAt[p] = -1;
      }
    }
  }

  protected leader(): PlayerIndex | -1 {
    const a = this.pairs(0);
    const b = this.pairs(1);
    return a === b ? -1 : a > b ? 0 : 1;
  }

  protected drawHalf(p: PlayerIndex): void {
    const g = this.ctx2d;
    const peek = this.phase !== "play" || this.elapsed < PEEK;
    const { x0, y0, size, gap } = this.grid();
    this.cards[p].forEach((c, i) => {
      const x = x0 + (i % COLS) * (size + gap);
      const y = y0 + Math.floor(i / COLS) * (size + gap);
      const shown = peek || c.open || c.done;
      g.fillStyle = c.done ? "rgba(255,255,255,.55)" : shown ? "#ffffff" : P_COLORS[p];
      g.beginPath();
      g.roundRect(x, y, size, size, 12);
      g.fill();
      if (shown) {
        const img = this.images[c.kind];
        g.globalAlpha = c.done ? 0.5 : 1;
        if (img?.complete && img.naturalWidth)
          g.drawImage(img, x + size * 0.1, y + size * 0.1, size * 0.8, size * 0.8);
        else this.text(String(c.kind + 1), x + size / 2, y + size / 2, size * 0.4, INK);
        g.globalAlpha = 1;
      } else {
        g.fillStyle = "rgba(255,255,255,.3)";
        g.beginPath();
        g.arc(x + size / 2, y + size / 2, size * 0.16, 0, Math.PI * 2);
        g.fill();
      }
    });
    const msg =
      peek && this.phase === "play"
        ? t("minigame.par_relampago.look")
        : t("minigame.par_relampago.pairs", { n: this.pairs(p) });
    this.text(msg, this.w / 2, this.h * 0.08, 18, INK, 500);
  }
}
