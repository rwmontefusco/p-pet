import { CHARACTERS } from "../../content/characters";
import { other } from "../../core/match";
import type { PlayerIndex } from "../../core/types";
import { t } from "../../i18n/t";
import { INK, MiniGame, P_COLORS } from "../_base/MiniGame";
import type { PlayerPointer } from "../_base/TouchRouter";
import { shuffle } from "../_base/util";

/** Quatro traços de sim ou não: cor, orelha, óculos e chapéu. 16 combinações, 12 vão para a mesa. */
const TRAITS = ["laranja", "pontuda", "oculos", "chapeu"] as const;
type Trait = (typeof TRAITS)[number];
type Pet = Record<Trait, boolean>;
const COLS = 4;
const ROWS = 3;
const TURN_SECONDS = 8;

/**
 * Bicho Secreto (dedução, por turnos): cada um tem um bicho secreto entre 12. Na sua vez, faça uma
 * pergunta (o jogo responde e vira os bichos que não batem) ou toque num bicho para chutar.
 * Chute certo vence. Chute errado vira aquele bicho e passa a vez.
 */
export class BichoSecretoGame extends MiniGame {
  protected override layout = "turns" as const;
  private pets: Pet[] = [];
  private secret: [number, number] = [0, 0];
  private down: [Set<number>, Set<number>] = [new Set(), new Set()];
  private asked: [Set<Trait>, Set<Trait>] = [new Set(), new Set()];
  private turn: PlayerIndex = 0;
  private clock = 0;
  private passAt = -1;
  private answer: { text: string; good: boolean } | null = null;
  private endAt = -1;
  private winner: PlayerIndex | -1 = -1;
  private autoAt = 0;

  protected onStart(): void {
    const all: Pet[] = [];
    for (let i = 0; i < 16; i++)
      all.push({ laranja: !!(i & 1), pontuda: !!(i & 2), oculos: !!(i & 4), chapeu: !!(i & 8) });
    this.pets = shuffle(this.mg.rng, all).slice(0, COLS * ROWS);
    const a = this.mg.rng.int(0, this.pets.length - 1);
    let b = this.mg.rng.int(0, this.pets.length - 2);
    if (b >= a) b++;
    this.secret = [a, b];
    this.turn = this.mg.rng.int(0, 1) as PlayerIndex;
    this.autoAt = 0.8;
  }

  protected override currentTurn(): PlayerIndex {
    return this.turn;
  }

  private alive(p: PlayerIndex): number[] {
    return this.pets.map((_, i) => i).filter((i) => !this.down[p].has(i));
  }

  private grid(): { x0: number; y0: number; cw: number; ch: number } {
    const cw = (this.w - 24) / COLS;
    const ch = Math.min(cw * 1.1, (this.H * 0.5) / ROWS);
    return { x0: 12, y0: this.H * 0.2, cw, ch };
  }

  private buttons(): { trait: Trait; x: number; y: number; bw: number; bh: number }[] {
    const bw = (this.w - 36) / 2;
    const bh = Math.min(56, this.H * 0.07);
    const y0 = this.H * 0.75;
    return TRAITS.map((trait, i) => ({
      trait,
      x: 12 + (i % 2) * (bw + 12),
      y: y0 + Math.floor(i / 2) * (bh + 10),
      bw,
      bh,
    }));
  }

  protected onPointer(e: PlayerPointer): void {
    if (e.kind !== "down" || e.player !== this.turn || this.passAt >= 0 || this.endAt >= 0) return;
    if (e.key) {
      const q = TRAITS.find((tr) => !this.asked[e.player].has(tr));
      if (q) this.ask(q);
      else this.guess(this.alive(e.player)[0]!);
      return;
    }
    for (const b of this.buttons())
      if (e.x >= b.x && e.x <= b.x + b.bw && e.y >= b.y && e.y <= b.y + b.bh) {
        this.ask(b.trait);
        return;
      }
    const { x0, y0, cw, ch } = this.grid();
    const c = Math.floor((e.x - x0) / cw);
    const r = Math.floor((e.y - y0) / ch);
    if (c >= 0 && c < COLS && r >= 0 && r < ROWS) this.guess(r * COLS + c);
  }

  private ask(trait: Trait): void {
    const p = this.turn;
    if (this.asked[p].has(trait)) return;
    this.asked[p].add(trait);
    const yes = this.pets[this.secret[other(p)]]![trait];
    for (const i of this.alive(p)) if (this.pets[i]![trait] !== yes) this.down[p].add(i);
    this.answer = { text: t(yes ? "minigame.bicho_secreto.yes" : "minigame.bicho_secreto.no"), good: yes };
    this.passAt = this.elapsed + 1.1;
  }

  private guess(i: number): void {
    const p = this.turn;
    if (i < 0 || this.down[p].has(i)) return;
    if (i === this.secret[other(p)]) {
      this.winner = p;
      this.feedback(p, "good", t("minigame.bicho_secreto.right"));
      this.endAt = this.elapsed + 1.2;
      return;
    }
    this.down[p].add(i);
    this.feedback(p, "bad", t("minigame.bicho_secreto.wrong"));
    this.answer = null;
    this.passAt = this.elapsed + 0.9;
  }

  protected override onAuto(): void {
    if (this.elapsed < this.autoAt || this.passAt >= 0 || this.endAt >= 0) return;
    const p = this.turn;
    const alive = this.alive(p);
    const q = TRAITS.filter((tr) => !this.asked[p].has(tr));
    if (alive.length === 1 || q.length === 0 || this.mg.rng.next() < 0.12)
      this.guess(this.mg.rng.pick(alive));
    else this.ask(this.mg.rng.pick(q));
    this.autoAt = this.elapsed + 0.7 + this.mg.rng.next() * 0.5;
  }

  protected onUpdate(dt: number): void {
    if (this.endAt >= 0) {
      if (this.elapsed >= this.endAt) this.finish(this.winner);
      return;
    }
    if (this.passAt >= 0) {
      if (this.elapsed >= this.passAt) {
        this.passAt = -1;
        this.answer = null;
        this.turn = other(this.turn);
        this.clock = 0;
        this.autoAt = this.elapsed + 0.6;
      }
      return;
    }
    this.clock += dt;
    if (this.clock >= TURN_SECONDS) {
      this.feedback(this.turn, "bad", t("minigame.timeout_move"));
      const q = TRAITS.find((tr) => !this.asked[this.turn].has(tr));
      if (q) this.ask(q);
      else this.passAt = this.elapsed + 0.5;
    }
  }

  protected leader(): PlayerIndex | -1 {
    const a = this.alive(0).length;
    const b = this.alive(1).length;
    return a === b ? -1 : a < b ? 0 : 1;
  }

  /** Bicho desenhado: cabeça colorida, orelhas pontudas ou redondas, óculos e chapéu. */
  private pet(x: number, y: number, s: number, pet: Pet, faded = false): void {
    const g = this.ctx2d;
    g.globalAlpha = faded ? 0.18 : 1;
    const fur = pet.laranja ? "#ff9f43" : "#54a0ff";
    g.fillStyle = fur;
    for (const side of [-1, 1]) {
      g.beginPath();
      if (pet.pontuda) {
        g.moveTo(x + side * s * 0.38, y - s * 0.08);
        g.lineTo(x + side * s * 0.3, y - s * 0.5);
        g.lineTo(x + side * s * 0.08, y - s * 0.28);
      } else g.arc(x + side * s * 0.3, y - s * 0.3, s * 0.15, 0, Math.PI * 2);
      g.fill();
    }
    g.beginPath();
    g.arc(x, y, s * 0.36, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = INK;
    for (const side of [-1, 1]) {
      g.beginPath();
      g.arc(x + side * s * 0.13, y - s * 0.03, s * 0.045, 0, Math.PI * 2);
      g.fill();
    }
    g.beginPath();
    g.arc(x, y + s * 0.12, s * 0.05, 0, Math.PI * 2);
    g.fill();
    if (pet.oculos) {
      g.strokeStyle = INK;
      g.lineWidth = Math.max(2, s * 0.04);
      for (const side of [-1, 1]) {
        g.beginPath();
        g.arc(x + side * s * 0.13, y - s * 0.03, s * 0.1, 0, Math.PI * 2);
        g.stroke();
      }
      g.beginPath();
      g.moveTo(x - s * 0.03, y - s * 0.03);
      g.lineTo(x + s * 0.03, y - s * 0.03);
      g.stroke();
    }
    if (pet.chapeu) {
      g.fillStyle = "#7b4dff";
      g.fillRect(x - s * 0.28, y - s * 0.4, s * 0.56, s * 0.07);
      g.fillRect(x - s * 0.17, y - s * 0.62, s * 0.34, s * 0.24);
    }
    g.globalAlpha = 1;
  }

  protected override drawTurn(p: PlayerIndex): void {
    const g = this.ctx2d;
    const name = t(CHARACTERS.find((c) => c.id === this.mg.characters[p])!.nameKey);
    this.drawFace(p, this.w * 0.12, this.H * 0.07, 50);
    this.text(t("minigame.turn_of", { name }), this.w * 0.55, this.H * 0.06, 22, INK);
    const left = Math.max(0, 1 - this.clock / TURN_SECONDS);
    g.fillStyle = "rgba(13,52,70,.15)";
    g.fillRect(this.w * 0.3, this.H * 0.105, this.w * 0.6, 8);
    g.fillStyle = left < 0.35 ? "#ff3b3b" : P_COLORS[p];
    g.fillRect(this.w * 0.3, this.H * 0.105, this.w * 0.6 * left, 8);
    this.text(t("minigame.bicho_secreto.hint"), this.w / 2, this.H * 0.16, 16, INK, 500);

    const { x0, y0, cw, ch } = this.grid();
    this.pets.forEach((pet, i) => {
      const cx = x0 + (i % COLS) * cw + cw / 2;
      const cy = y0 + Math.floor(i / COLS) * ch + ch / 2;
      g.fillStyle = "#ffffff";
      g.beginPath();
      g.roundRect(cx - cw / 2 + 4, cy - ch / 2 + 4, cw - 8, ch - 8, 12);
      g.fill();
      const hit = this.winner === p && i === this.secret[other(p)];
      if (hit) {
        g.strokeStyle = "#ffd23f";
        g.lineWidth = 6;
        g.stroke();
      }
      this.pet(cx, cy + ch * 0.06, Math.min(cw, ch) * 0.82, pet, this.down[p].has(i));
    });

    for (const b of this.buttons()) {
      const used = this.asked[p].has(b.trait);
      g.fillStyle = used ? "rgba(13,52,70,.12)" : P_COLORS[p];
      g.beginPath();
      g.roundRect(b.x, b.y, b.bw, b.bh, 14);
      g.fill();
      this.text(
        t(`minigame.bicho_secreto.q_${b.trait}`),
        b.x + b.bw / 2,
        b.y + b.bh / 2,
        18,
        used ? INK : "#fff",
      );
    }
    if (this.answer)
      this.text(this.answer.text, this.w / 2, this.H * 0.7, 30, this.answer.good ? "#1f9d55" : "#d62828");
    // Lembrete discreto do próprio bicho.
    this.text(t("minigame.bicho_secreto.yours"), this.w * 0.78, this.H * 0.955, 13, INK, 500);
    this.pet(this.w * 0.93, this.H * 0.955, 34, this.pets[this.secret[p]]!);
  }

  protected drawHalf(_p: PlayerIndex): void {}
}
