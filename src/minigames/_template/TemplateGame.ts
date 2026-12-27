import type { PlayerIndex } from "../../core/types";
import { MiniGame, P_COLORS } from "../_base/MiniGame";
import type { PlayerPointer } from "../_base/TouchRouter";

/**
 * Molde de mini-game. Para criar um novo:
 * 1. Copie esta pasta para src/minigames/<id>/ e renomeie a classe.
 * 2. Registre em src/minigames/registry.ts.
 * 3. Ligue `enabled: true` em src/content/minigames.ts e crie as chaves de texto em src/i18n/pt-BR.ts.
 * 4. Teste sozinho em http://localhost:5173/?mg=<id> (ou ?mg=<id>&auto&fast) e escreva o onAuto.
 * Desenhe sempre em coordenadas locais da metade (0..this.w, 0..this.h): a base gira a metade do jogador 2.
 */
export class TemplateGame extends MiniGame {
  private taps: [number, number] = [0, 0];

  protected onStart(): void {}

  protected onUpdate(_dt: number): void {
    if (this.taps[0] >= 10) this.finish(0);
    else if (this.taps[1] >= 10) this.finish(1);
  }

  protected override onAuto(): void {
    if (this.mg.rng.next() < 0.1) this.taps[this.mg.rng.next() < 0.5 ? 0 : 1] += 1;
  }

  protected onPointer(e: PlayerPointer): void {
    if (e.kind === "down") this.taps[e.player] += 1;
  }

  protected leader(): PlayerIndex | -1 {
    if (this.taps[0] === this.taps[1]) return -1;
    return this.taps[0] > this.taps[1] ? 0 : 1;
  }

  protected drawHalf(p: PlayerIndex): void {
    this.text(String(this.taps[p]), this.w / 2, this.h / 2, 64, P_COLORS[p]);
  }
}
