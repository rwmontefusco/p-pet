import type { PlayerIndex } from "../../core/types";

export interface PlayerPointer {
  player: PlayerIndex;
  kind: "down" | "move" | "up";
  /** Coordenadas locais como o jogador vê: (0,0) no canto superior esquerdo dele. */
  x: number;
  y: number;
  /** Coordenadas da tela inteira (jogador 1 embaixo), para mini-games de campo compartilhado. */
  sx: number;
  sy: number;
  id: number;
  /** Veio do teclado (computador), não de um toque. Não use o id para isso: no iPhone ele pode ser negativo. */
  key: boolean;
}

export type RouterMode = { kind: "split" } | { kind: "turns"; current: () => PlayerIndex };

/**
 * Diz de qual jogador é cada toque. Modo split: metade de baixo = jogador 1, de cima = jogador 2.
 * O dedo fica preso à metade onde o toque começou, mesmo se escorregar para o outro lado.
 * O jogador 2 vê a metade dele girada 180°, então as coordenadas dele são convertidas aqui.
 * Modo turns: só o jogador da vez, na tela inteira girada para ele.
 * Teclado no computador: A ou Espaço = toque do jogador 1, L ou Enter = toque do jogador 2.
 */
export class TouchRouter {
  private owner = new Map<number, PlayerIndex>();
  private off: (() => void)[] = [];

  /**
   * `net`: partida em dois aparelhos. Todo toque deste aparelho é do jogador 1, e os toques do
   * jogador 2 chegam pela rede com `inject()`.
   */
  constructor(
    private el: HTMLElement,
    private mode: RouterMode,
    private onPointer: (e: PlayerPointer) => void,
    private net = false,
  ) {
    const down = (e: PointerEvent) => this.handle(e, "down");
    const move = (e: PointerEvent) => this.handle(e, "move");
    const up = (e: PointerEvent) => this.handle(e, "up");
    const key = (e: KeyboardEvent) => this.key(e);
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    window.addEventListener("keydown", key);
    this.off = [
      () => el.removeEventListener("pointerdown", down),
      () => el.removeEventListener("pointermove", move),
      () => el.removeEventListener("pointerup", up),
      () => el.removeEventListener("pointercancel", up),
      () => window.removeEventListener("keydown", key),
    ];
  }

  private toLocal(player: PlayerIndex, sx: number, sy: number): { x: number; y: number } {
    const r = this.el.getBoundingClientRect();
    const w = r.width;
    if (this.mode.kind === "split") {
      const h = r.height / 2;
      return player === 0 ? { x: sx, y: sy - h } : { x: w - sx, y: h - sy };
    }
    return player === 0 ? { x: sx, y: sy } : { x: w - sx, y: r.height - sy };
  }

  private handle(e: PointerEvent, kind: PlayerPointer["kind"]): void {
    e.preventDefault();
    const r = this.el.getBoundingClientRect();
    const sx = e.clientX - r.left;
    const sy = e.clientY - r.top;
    let player = this.owner.get(e.pointerId);
    if (kind === "down") {
      if (this.net) {
        if (this.mode.kind === "turns" && this.mode.current() !== 0) return;
        player = 0;
      } else player = this.mode.kind === "split" ? (sy >= r.height / 2 ? 0 : 1) : this.mode.current();
      this.owner.set(e.pointerId, player);
      try {
        this.el.setPointerCapture?.(e.pointerId);
      } catch {
        /* alguns navegadores recusam captura de toques sintéticos */
      }
    }
    if (player === undefined) return;
    const { x, y } = this.toLocal(player, sx, sy);
    this.onPointer({ player, kind, x, y, sx, sy, id: e.pointerId, key: false });
    if (kind === "up") this.owner.delete(e.pointerId);
  }

  /** Toque do jogador 2 vindo do outro aparelho, em coordenadas da tela inteira deste canvas. */
  inject(kind: PlayerPointer["kind"], sx: number, sy: number, rawId: number): void {
    const id = 1_000_000 + rawId;
    let player = this.owner.get(id);
    if (kind === "down") {
      if (this.mode.kind === "turns" && this.mode.current() !== 1) return;
      player = 1;
      this.owner.set(id, player);
    }
    if (player === undefined) return;
    const { x, y } = this.toLocal(player, sx, sy);
    this.onPointer({ player, kind, x, y, sx, sy, id, key: false });
    if (kind === "up") this.owner.delete(id);
  }

  private key(e: KeyboardEvent): void {
    if (e.repeat) return;
    const p: PlayerIndex | null =
      e.code === "KeyA" || e.code === "Space" ? 0 : e.code === "KeyL" || e.code === "Enter" ? 1 : null;
    if (p === null) return;
    if (this.net && p !== 0) return;
    if (this.mode.kind === "turns" && p !== this.mode.current()) return;
    e.preventDefault();
    const r = this.el.getBoundingClientRect();
    const sx = r.width / 2;
    const sy = this.mode.kind === "split" ? (p === 0 ? r.height * 0.75 : r.height * 0.25) : r.height / 2;
    const { x, y } = this.toLocal(p, sx, sy);
    this.onPointer({ player: p, kind: "down", x, y, sx, sy, id: -1 - p, key: true });
    this.onPointer({ player: p, kind: "up", x, y, sx, sy, id: -1 - p, key: true });
  }

  dispose(): void {
    for (const f of this.off) f();
    this.owner.clear();
  }
}
