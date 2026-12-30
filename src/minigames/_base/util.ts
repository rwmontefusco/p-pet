import type { Rng } from "../../core/rng";

/** Embaralha no lugar com o RNG da partida (determinístico pela seed). */
export function shuffle<T>(rng: Rng, items: T[]): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    [items[i], items[j]] = [items[j]!, items[i]!];
  }
  return items;
}

export function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

/** Distância do ponto (px, py) ao segmento (ax, ay)-(bx, by), com o ponto mais próximo. */
export function segPoint(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): { d: number; x: number; y: number; t: number } {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy || 1;
  const t = clamp(((px - ax) * dx + (py - ay) * dy) / len2, 0, 1);
  const x = ax + dx * t;
  const y = ay + dy * t;
  return { d: Math.hypot(px - x, py - y), x, y, t };
}

/** Desfaz o giro da tela do jogador 2 no layout turns (para desenhar na orientação da mesa). */
export function tableFrame(g: CanvasRenderingContext2D, p: 0 | 1, w: number, H: number): void {
  if (p === 1) {
    g.translate(w, H);
    g.rotate(Math.PI);
  }
}
