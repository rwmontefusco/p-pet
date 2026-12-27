import { characterById } from "../content/characters";
import type { CharacterId, ItemId } from "../core/types";

/** Rostinho 2D de cada bicho, no mesmo estilo do placeholder 3D. Troque pelos sprites do Meshy/IA depois. */
export function animalSvg(id: CharacterId): string {
  const c = characterById(id).color;
  const stroke = "#0d3446";
  const ears: Record<CharacterId, string> = {
    coelho: `<ellipse cx="22" cy="14" rx="7" ry="18" fill="${c}" stroke="${stroke}" stroke-width="3"/><ellipse cx="42" cy="14" rx="7" ry="18" fill="${c}" stroke="${stroke}" stroke-width="3"/><ellipse cx="22" cy="15" rx="3" ry="12" fill="#ffb7c5"/><ellipse cx="42" cy="15" rx="3" ry="12" fill="#ffb7c5"/>`,
    gato: `<path d="M12 30 L16 6 L30 20 Z M52 30 L48 6 L34 20 Z" fill="${c}" stroke="${stroke}" stroke-width="3" stroke-linejoin="round"/>`,
    cachorro: `<ellipse cx="11" cy="34" rx="8" ry="14" fill="#6b4529" stroke="${stroke}" stroke-width="3"/><ellipse cx="53" cy="34" rx="8" ry="14" fill="#6b4529" stroke="${stroke}" stroke-width="3"/>`,
    tartaruga: `<path d="M8 50 Q32 18 56 50 Z" fill="#3e7d46" stroke="${stroke}" stroke-width="3"/>`,
  };
  const snout =
    id === "cachorro"
      ? `<ellipse cx="32" cy="45" rx="9" ry="6" fill="#f1dcc2"/><circle cx="32" cy="42" r="3" fill="${stroke}"/>`
      : "";
  return `<svg viewBox="0 0 64 64" aria-hidden="true">${ears[id]}<circle cx="32" cy="38" r="20" fill="${c}" stroke="${stroke}" stroke-width="3"/><circle cx="25" cy="36" r="3" fill="${stroke}"/><circle cx="39" cy="36" r="3" fill="${stroke}"/><circle cx="20" cy="43" r="3" fill="#ff9aa8"/><circle cx="44" cy="43" r="3" fill="#ff9aa8"/>${snout}</svg>`;
}

const S = `stroke="#0d3446" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"`;

/** Ícone de cada item, usado na HUD, no aviso de item usado e na Memória do Pet Shop. */
export function itemSvg(id: ItemId): string {
  const body: Record<ItemId, string> = {
    dado_duplo: `<rect x="6" y="18" width="26" height="26" rx="6" fill="#fff" ${S}/><circle cx="13" cy="25" r="2.6" fill="#0d3446"/><circle cx="25" cy="37" r="2.6" fill="#0d3446"/><rect x="30" y="10" width="26" height="26" rx="6" fill="#ffd23f" ${S} transform="rotate(12 43 23)"/><circle cx="43" cy="23" r="2.6" fill="#0d3446"/><circle cx="37" cy="17" r="2.6" fill="#0d3446"/><circle cx="49" cy="29" r="2.6" fill="#0d3446"/>`,
    troca_troca: `<circle cx="32" cy="32" r="24" fill="#a46bff" ${S}/><path d="M20 26 H42 M36 20 L42 26 L36 32 M44 40 H22 M28 34 L22 40 L28 46" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>`,
    ima: `<path d="M14 12 H26 V34 A6 6 0 0 0 38 34 V12 H50 V34 A18 18 0 0 1 14 34 Z" fill="#ff5a5a" ${S}/><rect x="14" y="12" width="12" height="8" fill="#e4ecf0" ${S}/><rect x="38" y="12" width="12" height="8" fill="#e4ecf0" ${S}/>`,
    escudo: `<path d="M32 6 L54 14 V30 C54 44 44 54 32 58 C20 54 10 44 10 30 V14 Z" fill="#26c99a" ${S}/><path d="M32 44 C22 36 20 30 24 26 C27 23 31 25 32 28 C33 25 37 23 40 26 C44 30 42 36 32 44 Z" fill="#ffb7c5" ${S}/>`,
  };
  return `<svg viewBox="0 0 64 64" aria-hidden="true">${body[id]}</svg>`;
}

/** Moeda e estrela em SVG, para as animações da HUD. */
export const COIN_SVG = `<svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="13" fill="#ffd23f" stroke="#b37d00" stroke-width="3"/><circle cx="16" cy="16" r="7" fill="none" stroke="#b37d00" stroke-width="2"/></svg>`;
export const STAR_SVG = `<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M32 4 L40 23 L60 24 L44 37 L50 58 L32 46 L14 58 L20 37 L4 24 L24 23 Z" fill="#ffd23f" stroke="#b37d00" stroke-width="3.5" stroke-linejoin="round"/><circle cx="25" cy="30" r="2.6" fill="#0d3446"/><circle cx="39" cy="30" r="2.6" fill="#0d3446"/><path d="M27 37 Q32 41 37 37" fill="none" stroke="#0d3446" stroke-width="2.5" stroke-linecap="round"/></svg>`;

/**
 * d10 desenhado como o dado de verdade (trapezoedro pentagonal): a face da frente em losango com o número
 * grande e quatro faces vizinhas em volta, mais escuras, com números de lado. A cor é a do jogador.
 */
export function d10Svg(n: number, color: string): string {
  const wrap = (v: number) => ((((v - 1) % 10) + 10) % 10) + 1;
  const label = (v: number) => (v === 6 || v === 9 ? `${v}.` : String(v));
  const faces: {
    pts: string;
    shade: string;
    num: number;
    x: number;
    y: number;
    size: number;
    rot: number;
  }[] = [
    {
      pts: "50,4 23,57 8,63 4,37",
      shade: "rgba(0,0,0,.12)",
      num: wrap(n + 3),
      x: 19,
      y: 43,
      size: 11,
      rot: -28,
    },
    {
      pts: "50,4 96,37 92,63 77,57",
      shade: "rgba(0,0,0,.26)",
      num: wrap(n + 7),
      x: 81,
      y: 43,
      size: 11,
      rot: 28,
    },
    {
      pts: "23,57 50,79 50,106 8,63",
      shade: "rgba(0,0,0,.32)",
      num: wrap(n + 4),
      x: 34,
      y: 78,
      size: 10,
      rot: 152,
    },
    {
      pts: "77,57 92,63 50,106 50,79",
      shade: "rgba(0,0,0,.42)",
      num: wrap(n + 6),
      x: 66,
      y: 78,
      size: 10,
      rot: -152,
    },
    { pts: "50,4 77,57 50,79 23,57", shade: "rgba(255,255,255,.14)", num: n, x: 50, y: 53, size: 27, rot: 0 },
  ];
  const body = faces
    .map(
      (f) =>
        `<polygon points="${f.pts}" fill="${color}"/><polygon points="${f.pts}" fill="${f.shade}" stroke="rgba(13,52,70,.55)" stroke-width="1.4" stroke-linejoin="round"/>` +
        `<text x="${f.x}" y="${f.y}" transform="rotate(${f.rot} ${f.x} ${f.y})" font-family="Fredoka, system-ui, sans-serif" font-weight="700" font-size="${f.size}" fill="#fff" fill-opacity="${f.size > 20 ? 1 : 0.8}" text-anchor="middle" dominant-baseline="central">${label(f.num)}</text>`,
    )
    .join("");
  const shine = `<polyline points="23,57 50,4 77,57" fill="none" stroke="rgba(255,255,255,.55)" stroke-width="2" stroke-linejoin="round"/>`;
  return `<svg viewBox="0 0 100 110" aria-hidden="true">${body}${shine}</svg>`;
}
