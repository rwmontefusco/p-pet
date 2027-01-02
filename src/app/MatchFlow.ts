import { BALANCE } from "../content/balance";
import { characterById } from "../content/characters";
import { itemById } from "../content/items";
import { ENABLED_MINIGAMES, minigameById } from "../content/minigames";
import { other, syncRng } from "../core/match";
import {
  buyItem,
  buyStar,
  canBuyStar,
  forkOptions,
  landOn,
  rollDice,
  type SpaceOutcome,
  space,
  step,
  useItem,
} from "../core/rules/board";
import { bidOffer, buildingAtLot, deposit, nextBuildingOnPath } from "../core/rules/buildings";
import type { BonusAward } from "../core/rules/round";
import {
  applyMinigameResult,
  awardBonusStars,
  drawMinigame,
  endRound,
  endTurn,
  finalWinner,
} from "../core/rules/round";
import type {
  BuildingDef,
  BuildingState,
  CharacterId,
  ItemId,
  MatchState,
  MiniGameResult,
  PlayerIndex,
  RuleCtx,
} from "../core/types";
import { t } from "../i18n/t";
import { wait } from "../ui/dom";
import type { AskOption } from "../ui/hud";
import { COIN_SVG, itemSvg } from "../ui/icons";
import { sfx } from "./audio";
import { events } from "./events";
import { saveMatch } from "./persist";

/** Estados da partida, os mesmos do documento técnico (MatchFlow.gd). */
export enum Phase {
  TurnStart = "TURN_START",
  ItemPhase = "ITEM_PHASE",
  Roll = "ROLL",
  Move = "MOVE",
  SpaceEffect = "SPACE_EFFECT",
  MiniGame = "MINIGAME",
  Reward = "REWARD",
  RoundEnd = "ROUND_END",
  BonusStars = "BONUS_STARS",
  Results = "RESULTS",
}

/** O que o fluxo precisa do tabuleiro. BoardScene implementa; os testes usam um falso. */
export interface FlowScene {
  setStar(spaceId: number): void;
  focus(p: PlayerIndex): void;
  overview(): void;
  /** Mapa inteiro, virado para `p`, com etiquetas sobre as casas indicadas. */
  mapView(p: PlayerIndex, labels: { spaceId: number; text: string }[]): void;
  clearLabels(): void;
  place(p: PlayerIndex, spaceId: number, both: [number, number]): void;
  setBuildings(state: Record<string, BuildingState>): void;
  claim(id: string): Promise<void>;
  hop(p: PlayerIndex, spaceId: number, both: [number, number]): Promise<void>;
  celebrate(p: PlayerIndex): Promise<void>;
  lament(p: PlayerIndex): Promise<void>;
  /** O item funcionando no tabuleiro. `both` = casas depois do efeito; `amount` = moedas puxadas. */
  itemFx(p: PlayerIndex, item: ItemId, both: [number, number], amount: number): Promise<void>;
  /** Bolha do Escudo de cada jogador, ligada ou não. */
  setShields(on: [boolean, boolean]): void;
  /** O Escudo salvou o jogador e estoura. */
  shieldPop(p: PlayerIndex): Promise<void>;
  start(): void;
  stop(): void;
}

/** O que o fluxo precisa da HUD. */
export interface FlowHud {
  update(m: MatchState): void;
  ask(p: PlayerIndex, title: string, options: AskOption[]): Promise<string>;
  toast(p: PlayerIndex, text: string, ms?: number, tone?: "" | "good" | "bad"): Promise<void>;
  good(p: PlayerIndex, text: string, ms?: number): Promise<void>;
  fail(p: PlayerIndex, text: string, ms?: number): Promise<void>;
  itemUsed(p: PlayerIndex, item: ItemId, rivalNote: string | null): Promise<void>;
  starGained(p: PlayerIndex, label?: string): Promise<void>;
  roll(p: PlayerIndex, values: number[]): Promise<void>;
  movesLeft(n: number): void;
  hideDice(): void;
  banner(title: string, sub?: string, ms?: number): Promise<void>;
  clearSlots(): void;
}

export interface FlowScreens {
  bonus(m: MatchState, awards: BonusAward[]): Promise<void>;
  results(m: MatchState, winner: PlayerIndex | -1): Promise<"rematch" | "home">;
}

export type PlayMinigame = (
  id: string,
  opts: { characters: [CharacterId, CharacterId]; seed: number },
) => Promise<MiniGameResult>;

export interface FlowDeps {
  ctx: RuleCtx;
  scene: FlowScene;
  hud: FlowHud;
  screens: FlowScreens;
  playMinigame: PlayMinigame;
  speed: number;
  /** Salva a partida para continuar depois. Em rede fica desligado. */
  persist?: boolean;
}

/**
 * Máquina de estados da partida: um laço com await nas animações, sem biblioteca de FSM.
 * Só ela chama as regras (core/rules) e emite eventos. Cenas e HUD só mostram.
 */
export class MatchFlow {
  phase: Phase = Phase.TurnStart;
  private startedAt = performance.now();

  constructor(private d: FlowDeps) {}

  private get m() {
    return this.d.ctx.match;
  }

  /** Bolha do Escudo conforme o estado da partida. */
  private syncShields(): void {
    this.d.scene.setShields([this.m.players[0].shield, this.m.players[1].shield]);
  }

  private both(): [number, number] {
    return [this.m.players[0].spaceId, this.m.players[1].spaceId];
  }

  private set(phase: Phase): void {
    this.phase = phase;
    if (typeof document !== "undefined") document.documentElement.dataset.phase = phase;
  }

  async run(): Promise<"rematch" | "home"> {
    const { ctx, scene, hud } = this.d;
    scene.setStar(ctx.board.rules === "classic" ? this.m.starSpaceId : -1);
    scene.setBuildings(this.m.buildings);
    hud.update(this.m);
    events.emit("match_start", {
      matchId: this.m.matchId,
      seed: this.m.seed,
      characters: this.m.players.map((p) => p.character),
    });

    while (!this.m.finished) {
      this.set(Phase.TurnStart);
      syncRng(ctx);
      if (this.d.persist !== false) saveMatch(this.m);
      const p = this.m.turnPlayer;
      scene.focus(p);
      hud.update(this.m);
      events.emit("turn_start", { player: p, round: this.m.round });
      await wait(350 / this.d.speed);
      await this.turn(p);
      hud.update(this.m);
      if (!endTurn(ctx).roundOver) continue;

      await this.minigame();
      this.set(Phase.RoundEnd);
      events.emit("round_end", { round: this.m.round });
      if (endRound(ctx).matchOver) break;
      hud.update(this.m);
    }

    this.set(Phase.BonusStars);
    scene.overview();
    hud.clearSlots();
    const awards = awardBonusStars(ctx);
    events.emit("bonus", { awards });
    hud.update(this.m);
    await this.d.screens.bonus(this.m, awards);

    this.set(Phase.Results);
    const winner = finalWinner(ctx);
    if (this.d.persist !== false) saveMatch(null);
    events.emit("match_end", { winner, seconds: Math.round((performance.now() - this.startedAt) / 1000) });
    sfx("win");
    return this.d.screens.results(this.m, winner);
  }

  private async turn(p: PlayerIndex): Promise<void> {
    const { ctx, scene, hud } = this.d;
    const player = this.m.players[p];

    // ITEM_PHASE + ROLL: um só painel com "rolar" e um botão por item que ele tem.
    this.set(Phase.ItemPhase);
    const options: AskOption[] = [{ id: "roll", label: t("hud.roll"), primary: true }];
    for (const it of [...new Set(player.items)])
      options.push({
        id: it,
        label: t("hud.use_item", { item: t(itemById(it).nameKey) }),
        icon: itemSvg(it),
      });
    const choice = await hud.ask(p, t("hud.your_turn"), options);
    let diceCount: 1 | 2 = 1;
    if (choice !== "roll") diceCount = await this.useItem(p, choice as ItemId);

    this.set(Phase.Roll);
    const values = rollDice(ctx, diceCount);
    sfx("dice");
    events.emit("dice_rolled", { player: p, values });
    await hud.roll(p, values);

    this.set(Phase.Move);
    let left = values.reduce((a, b) => a + b, 0);
    hud.movesLeft(left);
    while (left > 0) {
      const here = space(ctx.board, player.spaceId);
      let pick: number | undefined;
      if (here.next.length > 1) pick = await this.chooseFork(p, left);
      const to = step(ctx, p, pick);
      left -= 1;
      hud.movesLeft(left);
      sfx("hop");
      await scene.hop(p, to, this.both());
      events.emit("moved", { player: p, spaceId: to });
      if (ctx.board.rules === "classic" && to === this.m.starSpaceId) await this.offerStar(p);
      const building = ctx.board.rules === "casinhas" ? buildingAtLot(ctx.board, to) : undefined;
      if (building) await this.offerBuilding(p, building);
    }
    hud.hideDice();

    this.set(Phase.SpaceEffect);
    const outcome = landOn(ctx, p);
    events.emit("space_landed", { player: p, outcome });
    await this.showOutcome(p, outcome);
    hud.update(this.m);
  }

  /**
   * Bifurcação: mostra o mapa inteiro e, em cada botão, o que espera por aquele caminho:
   * na regra classic, as casas até a estrela; na casinhas, a próxima construção e suas estrelas.
   */
  private async chooseFork(p: PlayerIndex, left: number): Promise<number> {
    const { ctx, scene, hud } = this.d;
    const from = this.m.players[p].spaceId;
    const pathName = (id: number) => t(ctx.board.spaces[id]!.branchLabelKey ?? String(id));
    const opts = forkOptions(ctx, from).map((o) => {
      const path = pathName(o.spaceId);
      if (ctx.board.rules === "casinhas") {
        const nb = nextBuildingOnPath(ctx.board, o.spaceId);
        const dist = nb ? nb.steps : Number.POSITIVE_INFINITY;
        const name = nb ? t(nb.building.nameKey) : "";
        const stars = nb?.building.stars ?? 0;
        const key = dist <= left ? "hud.path_building_reach" : "hud.path_building";
        return {
          id: o.spaceId,
          dist,
          map: t("hud.path_building_map", { path, name, stars }),
          button: t(key, { path: path.toLowerCase(), name, stars, n: dist }),
        };
      }
      const key = o.toStar <= left ? "hud.path_reach" : "hud.path_option";
      return {
        id: o.spaceId,
        dist: o.toStar,
        map: t("hud.path_map", { path, n: o.toStar }),
        button: t(key, { path: path.toLowerCase(), n: o.toStar }),
      };
    });
    scene.mapView(
      p,
      opts.map((o) => ({ spaceId: o.id, text: o.map })),
    );
    const best = Math.min(...opts.map((o) => o.dist));
    const id = await hud.ask(
      p,
      t("hud.choose_path_moves", { n: left }),
      opts.map((o) => ({ id: String(o.id), label: o.button, primary: o.dist === best })),
    );
    scene.clearLabels();
    scene.focus(p);
    return Number(id);
  }

  /** Passou pela casa da frente de uma construção: comprar, tomar do rival ou reforçar. */
  private async offerBuilding(p: PlayerIndex, def: BuildingDef): Promise<void> {
    const { ctx, scene, hud } = this.d;
    const st = this.m.buildings[def.id]!;
    const offer = bidOffer(ctx, p, def.id);
    const name = t(def.nameKey);
    const ownerName = st.owner === null ? "" : t(characterById(this.m.players[st.owner].character).nameKey);
    const coins = this.m.players[p].coins;
    if (!offer.affordable) {
      if (offer.kind === "reinforce") return;
      // Fica na tela até o jogador fechar, para dar tempo de ler quanto falta.
      const key = offer.kind === "buy" ? "building.cant_buy" : "building.cant_take";
      await hud.ask(p, t(key, { name, n: offer.minimum, coins, owner: ownerName }), [
        { id: "ok", label: t("hud.close"), primary: true },
      ]);
      return;
    }
    const title =
      offer.kind === "buy"
        ? t("building.ask_buy", { name, stars: def.stars, n: offer.minimum })
        : offer.kind === "take"
          ? t("building.ask_take", {
              name,
              stars: def.stars,
              owner: ownerName,
              value: st.value,
              n: offer.minimum,
            })
          : t("building.ask_reinforce", { name, value: st.value });
    const pay = {
      id: "deposit",
      label: t("building.deposit", { n: "{n}" }),
      icon: COIN_SVG,
      primary: offer.kind !== "reinforce",
      range: { min: offer.minimum, max: offer.maximum },
    };
    const no = { id: "no", label: t("hud.no"), primary: offer.kind === "reinforce" };
    const ans = await hud.ask(p, title, offer.kind === "reinforce" ? [no, pay] : [pay, no]);
    if (ans === "no") return;
    const amount = Math.max(offer.minimum, Math.min(offer.maximum, Math.round(Number(ans)) || offer.minimum));
    const res = deposit(ctx, p, def.id, amount);
    events.emit("building_deposit", {
      player: p,
      id: def.id,
      amount,
      kind: res.kind,
      previousOwner: res.previousOwner,
    });
    hud.update(this.m);
    scene.setBuildings(this.m.buildings);
    const me = t(characterById(this.m.players[p].character).nameKey);
    if (res.kind === "reinforce") {
      await Promise.all([
        scene.claim(def.id),
        hud.good(p, t("building.reinforced", { name, value: res.value }), 1400),
      ]);
      return;
    }
    const gain = t(res.kind === "take" ? "building.took" : "building.bought", { name, stars: res.stars });
    const lost =
      res.previousOwner !== null
        ? Promise.all([
            hud.fail(res.previousOwner, t("building.lost", { owner: me, name, stars: res.stars }), 1800),
            scene.lament(res.previousOwner),
          ])
        : Promise.resolve();
    await Promise.all([scene.claim(def.id), scene.celebrate(p), hud.starGained(p, gain), lost]);
  }

  private async useItem(p: PlayerIndex, item: ItemId): Promise<1 | 2> {
    const { ctx, scene, hud } = this.d;
    const use = useItem(ctx, p, item);
    events.emit("item_used", { player: p, item });
    const userName = t(characterById(this.m.players[p].character).nameKey);
    const hitsRival = item === "ima" || item === "troca_troca";
    const note = hitsRival
      ? t("item.used_on_you", { name: userName, item: t(itemById(item).nameKey) })
      : null;
    // O item aparece sobre o bicho e o efeito acontece no tabuleiro, junto com o cartão que explica.
    await Promise.all([scene.itemFx(p, item, this.both(), use.stolen), hud.itemUsed(p, item, note)]);
    if (use.swapped) {
      scene.place(p, this.m.players[p].spaceId, this.both());
      scene.place(other(p), this.m.players[other(p)].spaceId, this.both());
      scene.focus(p);
    }
    hud.update(this.m);
    this.syncShields();
    return use.diceCount;
  }

  private async offerStar(p: PlayerIndex): Promise<void> {
    const { ctx, scene, hud } = this.d;
    if (!canBuyStar(ctx, p)) {
      const coins = this.m.players[p].coins;
      await hud.fail(p, t("hud.star_no_money", { price: BALANCE.starPrice, coins }));
      return;
    }
    const yes = await hud.ask(p, t("hud.buy_star", { price: BALANCE.starPrice }), [
      { id: "yes", label: t("hud.yes"), primary: true },
      { id: "no", label: t("hud.no") },
    ]);
    if (yes !== "yes") return;
    const { newStarSpaceId } = buyStar(ctx, p);
    events.emit("star_bought", { player: p, round: this.m.round, newStarSpaceId });
    hud.update(this.m);
    await Promise.all([scene.celebrate(p), hud.starGained(p)]);
    scene.setStar(newStarSpaceId);
  }

  private async showOutcome(p: PlayerIndex, o: SpaceOutcome): Promise<void> {
    const { ctx, scene, hud } = this.d;
    hud.update(this.m);
    switch (o.type) {
      case "blue":
      case "start":
        return hud.good(p, t(`space.${o.type}`, { n: o.coins }));
      case "red":
        if (o.shielded) {
          await Promise.all([scene.shieldPop(p), hud.good(p, t("item.shield_saved"), 1500)]);
          return;
        }
        await Promise.all([hud.fail(p, t("space.red", { n: o.coins })), scene.lament(p)]);
        return;
      case "item":
        return o.item
          ? hud.good(p, t("space.item", { item: t(itemById(o.item).nameKey) }))
          : hud.good(p, t("space.item_full", { n: o.coins }));
      case "luck":
        if (o.event.kind === "swap") {
          scene.place(p, this.m.players[p].spaceId, this.both());
          scene.place(other(p), this.m.players[other(p)].spaceId, this.both());
          scene.focus(p);
          return hud.toast(p, t("space.luck_swap"), 1400);
        }
        if (o.coins >= 0) return hud.good(p, t("space.luck_coins", { n: o.event.delta }), 1300);
        await Promise.all([hud.fail(p, t("space.luck_coins", { n: o.event.delta }), 1300), scene.lament(p)]);
        return;
      case "shop": {
        if (o.offer.length === 0) return hud.fail(p, t("space.shop_empty"));
        const ans = await hud.ask(p, t("hud.shop"), [
          ...o.offer.map((id, i) => ({
            id,
            label: t("hud.shop_item", { item: t(itemById(id).nameKey), price: itemById(id).price }),
            icon: itemSvg(id),
            primary: i === 0,
          })),
          { id: "none", label: t("hud.shop_leave") },
        ]);
        if (ans !== "none" && buyItem(ctx, p, ans as ItemId)) {
          events.emit("item_bought", { player: p, item: ans as ItemId });
          hud.update(this.m);
          await wait(700 / this.d.speed);
        }
        return;
      }
    }
  }

  private async minigame(): Promise<void> {
    const { ctx, scene, hud } = this.d;
    this.set(Phase.MiniGame);
    const id = drawMinigame(ctx, ENABLED_MINIGAMES);
    events.emit("minigame_start", { id });
    hud.clearSlots();
    scene.overview();
    await hud.banner(t("minigame.next"), t(minigameById(id).nameKey));
    scene.stop();
    const result = await this.d.playMinigame(id, {
      characters: [this.m.players[0].character, this.m.players[1].character],
      seed: ctx.rng.int(1, 2 ** 30),
    });
    scene.start();

    this.set(Phase.Reward);
    const reward = applyMinigameResult(ctx, result);
    events.emit("minigame_end", { id, result, reward });
    hud.update(this.m);
    if (reward.kind === "tie") {
      await Promise.all(
        ([0, 1] as PlayerIndex[]).map((q) =>
          hud.good(q, t("minigame.reward.tie", { coins: reward.coins[q] }), 1500),
        ),
      );
    } else {
      const w = reward.winner;
      const l = other(w);
      const item = reward.item ? ` + ${t(itemById(reward.item).nameKey)}` : "";
      await Promise.all([
        hud.good(w, t("minigame.reward.win", { coins: reward.winnerCoins, item }), 1700),
        scene.celebrate(w),
        reward.shielded
          ? Promise.all([scene.shieldPop(l), hud.good(l, t("item.shield_saved"), 1700)])
          : Promise.all([
              hud.fail(l, t("minigame.reward.lose", { coins: reward.loserCoins }), 1700),
              scene.lament(l),
            ]),
      ]);
    }
  }
}
