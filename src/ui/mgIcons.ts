/**
 * Ícone e cor de cada mini-game, para os cards do Treinar e para a tela de instrução.
 * Desenhos simples e originais em SVG 64×64. Mini-game novo: acrescente aqui (sem ícone cai no genérico).
 */
const W = `fill="#fff"`;
const INK = "#0d3446";
const S = (d: string) => `<svg viewBox="0 0 64 64" aria-hidden="true">${d}</svg>`;

export const MG_ICONS: Record<string, { color: string; svg: string }> = {
  petisco: {
    color: "#ff9f43",
    svg: S(
      `<path d="M18 30 a8 8 0 1 1 6 -12 h16 a8 8 0 1 1 6 12 a8 8 0 1 1 -6 12 h-16 a8 8 0 1 1 -6 -12z" ${W} stroke="${INK}" stroke-width="3"/>`,
    ),
  },
  hockey: {
    color: "#1fb5c9",
    svg: S(
      `<circle cx="32" cy="38" r="10" fill="${INK}"/><circle cx="22" cy="20" r="9" ${W} stroke="${INK}" stroke-width="3"/><circle cx="22" cy="20" r="3" fill="${INK}"/>`,
    ),
  },
  penalti: {
    color: "#3ec46d",
    svg: S(
      `<rect x="8" y="14" width="48" height="26" rx="3" fill="none" stroke="#fff" stroke-width="4"/><circle cx="32" cy="48" r="8" fill="#7a5230" stroke="${INK}" stroke-width="3"/>`,
    ),
  },
  memoria: {
    color: "#a66bff",
    svg: S(
      `<rect x="8" y="12" width="20" height="26" rx="4" ${W}/><rect x="36" y="12" width="20" height="26" rx="4" fill="${INK}" opacity=".35"/><rect x="22" y="30" width="20" height="26" rx="4" ${W} stroke="${INK}" stroke-width="3"/>`,
    ),
  },
  quatro_na_linha: {
    color: "#2f7cf6",
    svg: S(
      `<rect x="8" y="10" width="48" height="44" rx="6" fill="#fff" opacity=".25"/>${[0, 1, 2, 3].map((i) => `<circle cx="${16 + i * 11}" cy="${46 - i * 11}" r="5" fill="#ffd23f"/>`).join("")}`,
    ),
  },
  cabo: {
    color: "#c98b4f",
    svg: S(
      `<path d="M6 32 H58" stroke="#fff" stroke-width="6" stroke-linecap="round"/><rect x="28" y="24" width="8" height="16" fill="#ff6b5a"/>`,
    ),
  },
  bicho_secreto: {
    color: "#ff9f43",
    svg: S(
      `<path d="M18 26 L20 10 L28 20 M46 26 L44 10 L36 20" fill="#fff"/><circle cx="32" cy="34" r="16" ${W}/><circle cx="26" cy="32" r="5" fill="none" stroke="${INK}" stroke-width="3"/><circle cx="38" cy="32" r="5" fill="none" stroke="${INK}" stroke-width="3"/><text x="32" y="58" font-size="16" text-anchor="middle" font-weight="700" fill="${INK}">?</text>`,
    ),
  },
  velha_gigante: {
    color: "#5b6cff",
    svg: S(
      `<path d="M24 8 V56 M40 8 V56 M8 24 H56 M8 40 H56" stroke="#fff" stroke-width="4"/><circle cx="16" cy="16" r="5" fill="none" stroke="#ffd23f" stroke-width="3"/><path d="M44 44 l8 8 m0 -8 l-8 8" stroke="#ff6b5a" stroke-width="3"/>`,
    ),
  },
  copo: {
    color: "#c98b4f",
    svg: S(
      `${[
        [32, 18],
        [24, 30],
        [40, 30],
      ]
        .map(([x, y]) => `<circle cx="${x}" cy="${y}" r="7" fill="#ff6b5a" stroke="#fff" stroke-width="2"/>`)
        .join("")}<circle cx="32" cy="50" r="5" ${W} stroke="${INK}" stroke-width="2"/>`,
    ),
  },
  raquetada: {
    color: "#0f5d6e",
    svg: S(
      `<rect x="12" y="8" width="22" height="6" rx="3" fill="#f04848"/><rect x="30" y="50" width="22" height="6" rx="3" fill="#2f7cf6"/><circle cx="34" cy="32" r="5" fill="#ffd23f"/>`,
    ),
  },
  par_relampago: {
    color: "#ffb020",
    svg: S(
      `<rect x="10" y="14" width="20" height="28" rx="4" ${W}/><rect x="34" y="14" width="20" height="28" rx="4" ${W}/><path d="M34 44 L28 54 H34 L30 62" stroke="${INK}" stroke-width="3" fill="none"/>`,
    ),
  },
  fliperama: {
    color: "#1d2b53",
    svg: S(
      `<circle cx="22" cy="20" r="7" fill="#ff6b5a"/><circle cx="42" cy="24" r="7" fill="#ffd23f"/><path d="M12 50 L26 56 M52 50 L38 56" stroke="#7ee8fa" stroke-width="5" stroke-linecap="round"/><circle cx="32" cy="38" r="4" fill="#fff"/>`,
    ),
  },
  flecha: {
    color: "#6cc04a",
    svg: S(
      `<circle cx="32" cy="24" r="16" ${W}/><circle cx="32" cy="24" r="10" fill="#ff6b5a"/><circle cx="32" cy="24" r="4" fill="#ffd23f"/><path d="M32 60 V30" stroke="${INK}" stroke-width="3"/>`,
    ),
  },
  gravidade: {
    color: "#5a4fcf",
    svg: S(
      `<rect x="6" y="8" width="52" height="5" fill="#fff" opacity=".6"/><rect x="6" y="51" width="52" height="5" fill="#fff" opacity=".6"/><rect x="38" y="13" width="7" height="18" rx="2" fill="#ff6b5a"/><circle cx="20" cy="44" r="7" fill="#fff"/><path d="M20 34 V22 m-5 5 l5 -5 l5 5" stroke="#ffd23f" stroke-width="3" fill="none"/>`,
    ),
  },
  muralha: {
    color: "#9fd8ef",
    svg: S(
      `${[0, 1, 2, 3, 4].map((i) => `<rect x="${7 + i * 10.5}" y="30" width="9" height="6" fill="#c0603c"/>`).join("")}<rect x="22" y="46" width="20" height="9" rx="4" fill="#2f7cf6"/><rect x="30" y="38" width="4" height="9" fill="#2f7cf6"/><circle cx="32" cy="16" r="3" fill="#f04848"/>`,
    ),
  },
  almofadas: {
    color: "#7bc96f",
    svg: S(
      `<path d="M0 54 Q32 20 64 54 V64 H0Z" fill="#fff" opacity=".45"/><rect x="24" y="12" width="16" height="11" rx="5" ${W} stroke="${INK}" stroke-width="2.5"/><path d="M8 44 Q20 8 32 16" stroke="#fff" stroke-width="2" stroke-dasharray="3 4" fill="none"/>`,
    ),
  },
  barquinhos: {
    color: "#1fb5c9",
    svg: S(
      `<path d="M12 36 H52 L46 46 H18Z" ${W}/><path d="M32 12 V36 M32 14 L46 30 H32" fill="#ffd23f" stroke="#fff" stroke-width="2"/><path d="M6 52 q6 -4 12 0 t12 0 t12 0 t12 0" stroke="#fff" stroke-width="3" fill="none"/>`,
    ),
  },
};

export function mgIcon(id: string): { color: string; svg: string } {
  return (
    MG_ICONS[id] ?? {
      color: "#1fb5c9",
      svg: S(
        `<circle cx="32" cy="32" r="18" ${W}/><text x="32" y="40" font-size="22" text-anchor="middle" font-weight="700" fill="${INK}">?</text>`,
      ),
    }
  );
}
