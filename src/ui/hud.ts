import { sfx } from "../app/audio";
import { BALANCE } from "../content/balance";
import { characterById } from "../content/characters";
import { itemById } from "../content/items";
import { totalStars } from "../core/rules/buildings";
import type { CharacterId, ItemId, MatchState, PlayerIndex } from "../core/types";
import { t } from "../i18n/t";
import { el, esc, wait } from "./dom";
import { animalSvg, COIN_SVG, d10Svg, itemSvg, STAR_SVG } from "./icons";

export interface AskOption {
  id: string;
  label: string;
  primary?: boolean;
  /** Ícone opcional (SVG) à esquerda do texto. */
  icon?: string;
  /**
   * Botão com valor escolhido pelo jogador: mostra − e + (e um controle deslizante) entre min e max.
   * O rótulo troca "{n}" pelo valor; a resposta de ask() é o valor, como texto.
   */
  range?: { min: number; max: number };
}

/** Resposta de ask() vale para estas opções? Um número dentro de uma faixa também vale. */
export function validAnswer(options: AskOption[], v: string): boolean {
  if (options.some((o) => o.id === v && !o.range)) return true;
  const n = Number(v);
  return Number.isInteger(n) && options.some((o) => o.range && n >= o.range.min && n <= o.range.max);
}

const PIPS: Record<number, number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

interface BarRefs {
  bar: HTMLDivElement;
  round: HTMLElement;
  coins: HTMLElement;
  coinStat: HTMLElement;
  stars: HTMLElement;
  starStat: HTMLElement;
  items: HTMLElement;
  shield: HTMLElement;
}

interface Shown {
  coins: number;
  stars: number;
  items: ItemId[];
}

/**
 * HUD do tabuleiro. Cada jogador tem um lado: o jogador 1 embaixo, o 2 em cima girado 180°.
 * `update()` compara com o que estava na tela e anima sozinho toda mudança de moedas, estrelas e itens,
 * então nenhum ganho ou gasto passa sem aviso. `ask()` é a única forma de pedir decisão ao jogador.
 */
export class Hud {
  private root = el("div", "hud");
  private sides: [HTMLDivElement, HTMLDivElement];
  private refs: [BarRefs, BarRefs] | null = null;
  private slots: [HTMLDivElement, HTMLDivElement];
  private shown: [Shown, Shown] | null = null;
  private dice = el("div", "dice");
  private boundMatch = "";
  private rollColor = "#2f7cf6";
  private chars: [CharacterId, CharacterId] = ["coelho", "gato"];
  auto = false;
  speed = 1;
  /** Partida em dois aparelhos: o jogador deste aparelho (fica embaixo). null = os dois no mesmo celular. */
  private local: PlayerIndex | null = null;

  constructor(private host: HTMLElement) {
    this.sides = [el("div", "side s0"), el("div", "side s1")];
    this.slots = [el("div", "slot"), el("div", "slot")];
    this.sides.forEach((s, i) => {
      s.style.setProperty("--pc", i === 0 ? "var(--p1)" : "var(--p2)");
      this.root.append(s);
    });
    this.root.append(this.dice);
    this.dice.hidden = true;
  }

  /** Em rede, o jogador deste aparelho fica embaixo e o rival em cima, nada girado. */
  setLocal(p: PlayerIndex | null): void {
    this.local = p;
    this.sides.forEach((side, i) => {
      side.className = `side s${this.pos(i as PlayerIndex)}`;
    });
  }

  /** Posição na tela (0 = embaixo, 1 = em cima) do lado do jogador p. */
  private pos(p: PlayerIndex): PlayerIndex {
    if (this.local === null) return p;
    return p === this.local ? 0 : 1;
  }

  /** Aviso fixo no lado de p enquanto ele decide no outro aparelho. Devolve quem tira o aviso. */
  hold(p: PlayerIndex, text: string): () => void {
    const slot = this.slots[p];
    slot.innerHTML = "";
    const tEl = el("div", "toast hold");
    tEl.textContent = text;
    slot.append(tEl);
    return () => tEl.remove();
  }

  mount(): void {
    this.host.append(this.root);
  }

  unmount(): void {
    this.root.remove();
    this.boundMatch = "";
  }

  private bind(m: MatchState): void {
    this.boundMatch = m.matchId;
    this.chars = [m.players[0].character, m.players[1].character];
    this.refs = [0, 1].map((i) => {
      const p = i as PlayerIndex;
      const pl = m.players[p];
      const side = this.sides[p];
      side.innerHTML = "";
      const bar = el("div", "bar");
      bar.innerHTML = `<span class="icon">${animalSvg(pl.character)}</span>
        <span class="who">${esc(t(characterById(pl.character).nameKey))}<small data-r></small></span>
        <span class="items" data-i></span>
        <span class="chip shield" data-sh hidden title="${esc(t("hud.shield_on"))}">${itemSvg("escudo")}<span class="lbl">${esc(t("hud.shield_on"))}</span></span>
        <span class="stat" data-cs><span class="coin"></span><span data-c>${pl.coins}</span></span>
        <span class="stat" data-ss><span class="staricon">★</span><span data-s>${totalStars(m, p)}</span></span>`;
      side.append(bar, this.slots[p]);
      const q = <T extends HTMLElement>(sel: string) => bar.querySelector<T>(sel)!;
      return {
        bar,
        round: q("[data-r]"),
        coins: q("[data-c]"),
        coinStat: q("[data-cs]"),
        stars: q("[data-s]"),
        starStat: q("[data-ss]"),
        items: q("[data-i]"),
        shield: q("[data-sh]"),
      };
    }) as [BarRefs, BarRefs];
    const snap = (p: PlayerIndex): Shown => ({
      coins: m.players[p].coins,
      stars: totalStars(m, p),
      items: [...m.players[p].items],
    });
    this.shown = [snap(0), snap(1)];
    for (const p of [0, 1] as PlayerIndex[])
      this.refs[p].items.innerHTML = this.chips(m.players[p].items, []);
  }

  update(m: MatchState): void {
    if (this.boundMatch !== m.matchId || !this.refs || !this.shown) this.bind(m);
    for (const p of [0, 1] as PlayerIndex[]) {
      const pl = m.players[p];
      const r = this.refs![p];
      const was = this.shown![p];
      r.bar.classList.toggle("turn", m.turnPlayer === p && !m.finished);
      r.round.textContent = t("hud.round", { round: m.round, max: m.maxRounds });
      r.shield.hidden = !pl.shield;

      const dc = pl.coins - was.coins;
      if (dc !== 0) this.coinChange(p, was.coins, pl.coins);
      const stars = totalStars(m, p);
      if (stars !== was.stars) {
        r.stars.textContent = String(stars);
        this.pulse(r.starStat, stars > was.stars ? "up" : "down");
      }
      if (pl.items.join() !== was.items.join()) r.items.innerHTML = this.chips(pl.items, was.items);
      if (pl.items.length > was.items.length) sfx("item");
      this.shown![p] = { coins: pl.coins, stars, items: [...pl.items] };
    }
  }

  private chips(items: ItemId[], before: ItemId[]): string {
    return items
      .map((it, i) => {
        const isNew = before[i] !== it;
        const name = esc(t(itemById(it).nameKey));
        return `<span class="chip${isNew && before.length < items.length ? " new" : ""}" title="${name}">${itemSvg(it)}<span class="lbl">${name}</span></span>`;
      })
      .join("");
  }

  /** Contador de moedas anima até o valor novo, com "+n" ou "−n" subindo do lado. */
  private coinChange(p: PlayerIndex, from: number, to: number): void {
    const r = this.refs![p];
    const delta = to - from;
    const gain = delta > 0;
    this.pulse(r.coinStat, gain ? "up" : "down");
    if (!gain) this.pulse(r.bar, "hit");
    sfx(gain ? "coin" : "spend");
    const fl = el("span", `float ${gain ? "gain" : "loss"}`);
    fl.innerHTML = `${gain ? "+" : "−"}${Math.abs(delta)} ${COIN_SVG}`;
    r.coinStat.append(fl);
    setTimeout(() => fl.remove(), 1400);
    if (!gain) {
      for (let i = 0; i < Math.min(5, Math.ceil(Math.abs(delta) / 4)); i++) {
        const c = el("span", "coindrop", COIN_SVG);
        c.style.setProperty("--dx", `${(i - 2) * 14}px`);
        c.style.animationDelay = `${i * 60}ms`;
        r.coinStat.append(c);
        setTimeout(() => c.remove(), 1100);
      }
    }
    const start = performance.now();
    const dur = 500 / this.speed;
    const tick = (now: number) => {
      const k = Math.min(1, (now - start) / dur);
      r.coins.textContent = String(Math.round(from + (to - from) * k));
      if (k < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  private pulse(node: HTMLElement, cls: "up" | "down" | "hit"): void {
    node.classList.remove("up", "down", "hit");
    void node.offsetWidth;
    node.classList.add(cls);
    setTimeout(() => node.classList.remove(cls), 900);
  }

  /** Clarão no lado do jogador: vermelho com tremida no erro, dourado no acerto. */
  private flash(p: PlayerIndex, kind: "good" | "bad"): void {
    const f = el("div", `flash f${this.pos(p)} ${kind}`);
    this.root.append(f);
    setTimeout(() => f.remove(), 900);
    if (kind === "bad") {
      this.pulse(this.refs?.[p].bar ?? this.sides[p], "hit");
      try {
        navigator.vibrate?.(120);
      } catch {
        /* sem vibração */
      }
    }
  }

  /** Algo deu errado para o jogador: casa vermelha, penalidade, falta de moedas. */
  async fail(p: PlayerIndex, text: string, ms = 1300): Promise<void> {
    this.flash(p, "bad");
    sfx("fail");
    await this.toast(p, text, ms, "bad");
  }

  async good(p: PlayerIndex, text: string, ms = 1200): Promise<void> {
    this.flash(p, "good");
    await this.toast(p, text, ms, "good");
  }

  /** Cartão grande do item usado, no lado de quem usou. O rival recebe um aviso se o item mexer com ele. */
  async itemUsed(p: PlayerIndex, item: ItemId, rivalNote: string | null): Promise<void> {
    const def = itemById(item);
    const user = t(characterById(this.charOf(p)).nameKey);
    const card = el("div", "itemcard");
    card.innerHTML = `<span class="big">${itemSvg(item)}</span>
      <span><small>${esc(t("item.used_by", { name: user }))}</small><b>${esc(t(def.nameKey))}</b>
      <span>${esc(t(def.effectKey, { n: BALANCE.items.imaSteal }))}</span></span>`;
    this.slots[p].innerHTML = "";
    this.slots[p].append(card);
    this.flash(p, "good");
    sfx("item");
    const other = (p === 0 ? 1 : 0) as PlayerIndex;
    const rival = rivalNote ? this.fail(other, rivalNote, 1700) : Promise.resolve();
    await Promise.all([wait(1700 / this.speed), rival]);
    card.remove();
  }

  /** Estrela grande no meio, virada para quem ganhou, que depois voa para o placar dele. */
  async starGained(p: PlayerIndex, label = t("star.gained")): Promise<void> {
    const o = el("div", `starburst r${this.pos(p)}`);
    o.innerHTML = `<div class="rays"></div><div class="star">${STAR_SVG}</div><b>${esc(label)}</b>`;
    this.root.append(o);
    sfx("star");
    this.flash(p, "good");
    await wait(1100 / this.speed);
    o.classList.add(`fly${this.pos(p)}`);
    await wait(500 / this.speed);
    o.remove();
    if (this.refs) this.pulse(this.refs[p].starStat, "up");
  }

  private charOf(p: PlayerIndex): CharacterId {
    return this.chars[p];
  }

  ask(p: PlayerIndex, title: string, options: AskOption[]): Promise<string> {
    const slot = this.slots[p];
    slot.innerHTML = "";
    const panel = el("div", "panel");
    panel.innerHTML = `<h3>${esc(title)}</h3><div class="opts"></div>`;
    const opts = panel.querySelector(".opts")!;
    return new Promise((resolve) => {
      for (const o of options) {
        const b = el("button", o.primary ? `p${p + 1}` : "");
        const paint = (label: string) => {
          b.innerHTML = `${o.icon ? `<span class="bicon">${o.icon}</span>` : ""}${esc(label)}`;
        };
        b.dataset.opt = o.id;
        let value = o.range?.min ?? 0;
        if (o.range) {
          const r = o.range;
          paint(o.label.replace("{n}", String(value)));
          const row = el("div", "amount");
          row.innerHTML = `<button class="step" data-d="-1" aria-label="−">−</button>
            <div class="val"><b></b><input type="range" min="${r.min}" max="${r.max}" step="1" value="${value}"${r.min === r.max ? " disabled" : ""}></div>
            <button class="step" data-d="1" aria-label="+">+</button>`;
          const out = row.querySelector("b")!;
          const slider = row.querySelector("input")!;
          const set = (n: number) => {
            value = Math.max(r.min, Math.min(r.max, Math.round(n)));
            out.textContent = String(value);
            slider.value = String(value);
            paint(o.label.replace("{n}", String(value)));
            for (const st of row.querySelectorAll<HTMLButtonElement>(".step"))
              st.disabled = st.dataset.d === "-1" ? value <= r.min : value >= r.max;
          };
          set(value);
          slider.addEventListener("input", () => set(Number(slider.value)));
          for (const st of row.querySelectorAll<HTMLButtonElement>(".step")) {
            const d = Number(st.dataset.d);
            // Tocar sobe ou desce 1; segurar repete, cada vez mais rápido.
            let timer = 0;
            const stop = () => window.clearTimeout(timer);
            const repeat = (ms: number) => {
              set(value + d);
              timer = window.setTimeout(() => repeat(Math.max(45, ms * 0.8)), ms);
            };
            st.addEventListener("pointerdown", (e) => {
              e.preventDefault();
              sfx("tap");
              repeat(380);
            });
            st.addEventListener("pointerup", stop);
            st.addEventListener("pointerleave", stop);
            st.addEventListener("pointercancel", stop);
            st.addEventListener("click", (e) => {
              // Teclado ou leitor de tela: o clique sem ponteiro também conta.
              if ((e as PointerEvent).pointerType === "" || e.detail === 0) set(value + d);
            });
          }
          panel.insertBefore(row, opts);
        } else paint(o.label);
        b.addEventListener("click", () => {
          sfx("tap");
          slot.innerHTML = "";
          resolve(o.range ? String(value) : o.id);
        });
        opts.append(b);
      }
      slot.append(panel);
      if (this.auto) {
        const pick = options.find((o) => o.primary) ?? options[0]!;
        setTimeout(
          () => (panel.querySelector(`[data-opt="${pick.id}"]`) as HTMLButtonElement | null)?.click(),
          250 / this.speed,
        );
      }
    });
  }

  async toast(p: PlayerIndex, text: string, ms = 1100, tone: "" | "good" | "bad" = ""): Promise<void> {
    const slot = this.slots[p];
    slot.innerHTML = "";
    const tEl = el("div", `toast ${tone}`);
    tEl.textContent = text;
    slot.append(tEl);
    await wait(ms / this.speed);
    if (tEl.isConnected) tEl.remove();
  }

  /** Mostra o dado rolando e para nos valores. Gira para quem está jogando. */
  async roll(p: PlayerIndex, values: number[]): Promise<void> {
    this.rollColor = p === 0 ? "#2f7cf6" : "#f04848";
    this.dice.hidden = false;
    this.dice.className = `dice r${this.pos(p)}`;
    this.dice.innerHTML = values.map(() => `<div class="die spin"></div>`).join("");
    const dies = [...this.dice.querySelectorAll<HTMLDivElement>(".die")];
    for (let i = 0; i < 10; i++) {
      for (const d of dies) this.face(d, 1 + Math.floor(Math.random() * BALANCE.dice.faces));
      await wait(65 / this.speed);
    }
    dies.forEach((d, i) => {
      d.classList.remove("spin");
      d.classList.add("land");
      this.face(d, values[i]!);
    });
    await wait(550 / this.speed);
  }

  movesLeft(n: number): void {
    let left = this.dice.querySelector<HTMLDivElement>(".left");
    if (!left) {
      left = el("div", "left");
      this.dice.append(left);
    }
    left.textContent = n > 0 ? t("hud.moves_left", { n }) : "";
  }

  hideDice(): void {
    this.dice.hidden = true;
  }

  private face(d: HTMLDivElement, n: number): void {
    // Até 6 faces: pontinhos. Acima disso (d10): o número dentro do dado em forma de pipa.
    if (BALANCE.dice.faces > 6) {
      d.classList.add("d10");
      d.innerHTML = d10Svg(n, this.rollColor);
      return;
    }
    const on = new Set(PIPS[n]);
    d.innerHTML = Array.from({ length: 9 }, (_, i) =>
      on.has(i) ? `<span class="pip"></span>` : "<span></span>",
    ).join("");
  }

  async banner(title: string, sub = "", ms = 1500): Promise<void> {
    const b = el("div", "banner");
    b.innerHTML = `<div>${esc(title)}${sub ? `<small>${esc(sub)}</small>` : ""}</div>`;
    this.root.append(b);
    await wait(ms / this.speed);
    b.remove();
  }

  clearSlots(): void {
    for (const s of this.slots) s.innerHTML = "";
  }
}
