import { CHARACTERS, characterById } from "../content/characters";
import { totalStars } from "../core/rules/buildings";
import type { BonusAward } from "../core/rules/round";
import type { BoardData, CharacterId, MatchState, PlayerIndex } from "../core/types";
import { t } from "../i18n/t";
import { el, esc, wait } from "./dom";
import { animalSvg, STAR_SVG } from "./icons";
import { mgIcon } from "./mgIcons";

const PC = ["var(--p1)", "var(--p2)"];
const HB = ["#d9e8ff", "#ffdede"];

function halves(): { root: HTMLDivElement; half: [HTMLDivElement, HTMLDivElement] } {
  const root = el("div", "screen halves");
  const h0 = el("div", "half h0");
  const h1 = el("div", "half h1");
  [h0, h1].forEach((h, i) => {
    h.style.setProperty("--pc", PC[i]!);
    h.style.setProperty("--hb", HB[i]!);
  });
  root.append(h1, h0);
  return { root, half: [h0, h1] };
}

/** Dentro da página do Claude (iframe) a câmera e a rede local não estão garantidas: o modo em rede fica de fora. */
function framed(): boolean {
  try {
    return window.top !== window.self;
  } catch {
    return true;
  }
}

export function titleScreen(
  host: HTMLElement,
  canResume: boolean,
  auto: boolean,
  net = false,
): Promise<"play" | "resume" | "net" | "practice"> {
  const s = el("div", "screen title");
  const cast = CHARACTERS.map((c) => animalSvg(c.id)).join("");
  s.innerHTML = `<div class="box">
    <div class="cast">${cast}</div>
    <h1>${esc(t("app.title"))}</h1>
    <p>${esc(t("app.subtitle"))}</p>
    ${canResume ? `<button data-go="resume">${esc(t("app.resume"))}</button>` : ""}
    <button class="primary" data-go="play">${esc(t("app.play"))}</button>
    ${framed() ? "" : `<button data-go="net" data-testid="play-net">${esc(t("app.play_net"))}</button>`}
    <button data-go="practice" data-testid="practice">${esc(t("app.practice"))}</button>
    <p class="hint">${esc(t("app.hint"))}</p>
  </div>`;
  host.append(s);
  return new Promise((resolve) => {
    s.addEventListener("click", (e) => {
      const go = (e.target as HTMLElement).closest<HTMLElement>("[data-go]")?.dataset.go;
      if (go === "play" || go === "resume" || go === "net" || go === "practice") {
        s.remove();
        resolve(go);
      }
    });
    if (auto)
      setTimeout(
        () => s.querySelector<HTMLButtonElement>(`[data-go="${net ? "net" : "play"}"]`)?.click(),
        200,
      );
  });
}

/** Cada jogador escolhe na própria metade. O mesmo bicho não pode ser pego duas vezes. */
export function pickScreen(host: HTMLElement, auto: boolean): Promise<[CharacterId, CharacterId]> {
  const { root, half } = halves();
  const sel: [CharacterId | null, CharacterId | null] = [null, null];
  const render = () => {
    half.forEach((h, i) => {
      const p = i as PlayerIndex;
      const rival = sel[p === 0 ? 1 : 0];
      h.innerHTML = `<h2>${esc(t(p === 0 ? "player.1" : "player.2"))} · ${esc(t("pick.title"))}</h2>
        <div class="picks">${CHARACTERS.map(
          (
            c,
          ) => `<button class="pick${sel[p] === c.id ? " sel" : ""}" data-p="${p}" data-c="${c.id}" ${rival === c.id ? "disabled" : ""}>
            ${animalSvg(c.id)}<span>${esc(t(c.nameKey))}</span></button>`,
        ).join("")}</div>`;
    });
  };
  render();
  host.append(root);
  return new Promise((resolve) => {
    root.addEventListener("click", async (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button.pick");
      if (!b || b.disabled) return;
      sel[Number(b.dataset.p) as PlayerIndex] = b.dataset.c as CharacterId;
      render();
      if (sel[0] && sel[1]) {
        await wait(500);
        root.remove();
        resolve([sel[0], sel[1]]);
      }
    });
    if (auto) {
      setTimeout(() => root.querySelector<HTMLButtonElement>('[data-p="0"][data-c="coelho"]')?.click(), 150);
      setTimeout(() => root.querySelector<HTMLButtonElement>('[data-p="1"][data-c="gato"]')?.click(), 300);
    }
  });
}

export async function bonusScreen(
  host: HTMLElement,
  m: MatchState,
  awards: BonusAward[],
  speed: number,
): Promise<void> {
  const { root, half } = halves();
  const name = (p: PlayerIndex) => t(characterById(m.players[p].character).nameKey);
  half.forEach((h) => {
    h.innerHTML = `<div class="res"><h2>${esc(t("bonus.title"))}</h2>${awards
      .map((a, i) => {
        const who = a.to.length === 2 ? t("bonus.both") : a.to.length === 1 ? name(a.to[0]!) : "—";
        return `<div class="bonusline" style="animation-delay:${0.4 + i * 0.7}s"><span class="star" style="animation-delay:${0.6 + i * 0.7}s">${STAR_SVG}</span> ${esc(t(`bonus.${a.id}`))}: <b>${esc(who)}</b> <small>+1 ★</small></div>`;
      })
      .join("")}</div>`;
  });
  host.append(root);
  await wait(3200 / speed);
  root.remove();
}

export function resultsScreen(
  host: HTMLElement,
  m: MatchState,
  winner: PlayerIndex | -1,
  auto: boolean,
  /** Convidado em rede: só mostra; quem criou a sala decide a revanche. */
  readonly = false,
): Promise<"rematch" | "home"> {
  const { root, half } = halves();
  const name = (p: PlayerIndex) => t(characterById(m.players[p].character).nameKey);
  const head = winner === -1 ? t("results.tie") : t("results.winner", { name: name(winner) });
  const order: PlayerIndex[] = winner === 1 ? [1, 0] : [0, 1];
  half.forEach((h) => {
    h.innerHTML = `<div class="res"><h2 data-testid="winner">${esc(head)}</h2>
      ${order
        .map((p) => {
          const pl = m.players[p];
          return `<div class="row${p === winner ? " win" : ""}" style="--pc:${PC[p]}"><span class="icon">${animalSvg(pl.character)}</span>
          <b>${esc(name(p))}</b><span class="stat"><span class="staricon">★</span>${totalStars(m, p)}</span>
          <span class="stat"><span class="coin"></span>${pl.coins}</span></div>`;
        })
        .join("")}
      ${
        readonly
          ? `<p class="hint">${esc(t("net.results_host"))}</p>`
          : `<div class="opts"><button data-go="home">${esc(t("results.home"))}</button><button class="primary" data-go="rematch">${esc(t("results.rematch"))}</button></div>`
      }</div>`;
  });
  host.append(root);
  return new Promise((resolve) => {
    root.addEventListener("click", (e) => {
      const go = (e.target as HTMLElement).closest<HTMLElement>("[data-go]")?.dataset.go;
      if (go === "rematch" || go === "home") {
        root.remove();
        resolve(go);
      }
    });
    void auto;
  });
}

/** Escolha do mapa (os dois jogadores decidem juntos, um toque basta). */
export function mapScreen(
  host: HTMLElement,
  boards: readonly BoardData[],
  auto: boolean,
): Promise<BoardData> {
  const s = el("div", "screen title maps");
  s.innerHTML = `<div class="box"><h1 class="small">${esc(t("map.title"))}</h1>
    ${boards
      .map(
        (b) =>
          `<button class="mapcard" data-map="${esc(b.id)}"><b>${esc(t(b.nameKey))}</b><span>${esc(t(b.descKey))}</span></button>`,
      )
      .join("")}</div>`;
  host.append(s);
  return new Promise((resolve) => {
    s.addEventListener("click", (e) => {
      const id = (e.target as HTMLElement).closest<HTMLElement>("[data-map]")?.dataset.map;
      const b = boards.find((x) => x.id === id);
      if (!b) return;
      s.remove();
      resolve(b);
    });
    if (auto) setTimeout(() => s.querySelector<HTMLButtonElement>("[data-map]")?.click(), 200);
  });
}

/** Em rede: cada aparelho escolhe só o próprio bicho. `taken` já foi pego pelo outro. */
export function pickOneScreen(
  host: HTMLElement,
  p: PlayerIndex,
  taken: CharacterId | null,
  auto: boolean,
): Promise<CharacterId> {
  const s = el("div", "screen halves pickone");
  const h = el("div", "half h0");
  h.style.setProperty("--pc", PC[p]!);
  h.style.setProperty("--hb", HB[p]!);
  h.innerHTML = `<h2>${esc(t("net.you"))} · ${esc(t("pick.title"))}</h2>
    <div class="picks">${CHARACTERS.map(
      (c) => `<button class="pick" data-c="${c.id}" ${taken === c.id ? "disabled" : ""}>
        ${animalSvg(c.id)}<span>${esc(t(taken === c.id ? "pick.taken" : c.nameKey))}</span></button>`,
    ).join("")}</div>`;
  s.append(h);
  host.append(s);
  return new Promise((resolve) => {
    s.addEventListener("click", async (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button.pick");
      if (!b || b.disabled) return;
      b.classList.add("sel");
      await wait(350);
      s.remove();
      resolve(b.dataset.c as CharacterId);
    });
    if (auto)
      setTimeout(() => s.querySelector<HTMLButtonElement>("button.pick:not([disabled])")?.click(), 150);
  });
}

/** Tela de espera simples. Devolve quem fecha. */
export function waitScreen(host: HTMLElement, text: string): () => void {
  const s = el("div", "screen title net-lobby waiting");
  s.innerHTML = `<div class="box"><p class="status">${esc(text)}</p></div>`;
  host.append(s);
  return () => s.remove();
}

/** Treino: grade de cards com todos os mini-games. Toque num para jogar uma vez, sem tabuleiro. null = voltar. */
export function practiceScreen(
  host: HTMLElement,
  games: readonly {
    id: string;
    nameKey: string;
    instructionKey: string;
    mode: string;
    targetSeconds: number;
  }[],
): Promise<string | null> {
  const s = el("div", "screen practice");
  s.innerHTML = `<header class="phead">
      <button class="back" data-mg="" aria-label="${esc(t("net.back"))}">‹ ${esc(t("net.back"))}</button>
      <div><h1>${esc(t("practice.title"))}</h1><p>${esc(t("practice.hint"))}</p></div>
    </header>
    <div class="pscroll"><div class="mgrid">${games
      .map((g) => {
        const ic = mgIcon(g.id);
        const mode = t(g.mode === "turns" ? "practice.turns" : "practice.together");
        return `<button class="mgcard" data-mg="${esc(g.id)}" style="--mc:${ic.color}">
          <span class="art">${ic.svg}</span>
          <span class="body"><b>${esc(t(g.nameKey))}</b>
          <span class="desc">${esc(t(g.instructionKey))}</span>
          <span class="tags"><i>${esc(mode)}</i><i>~${g.targetSeconds} s</i></span></span>
        </button>`;
      })
      .join("")}</div></div>`;
  host.append(s);
  return new Promise((resolve) => {
    s.addEventListener("click", (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>("[data-mg]");
      if (!b) return;
      s.remove();
      resolve(b.dataset.mg || null);
    });
  });
}
