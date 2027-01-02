// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { Hud, validAnswer } from "../src/ui/hud";

describe("escolha do valor do depósito", () => {
  it("começa no mínimo, sobe e desce com + e −, e não passa dos limites", async () => {
    const hud = new Hud(document.createElement("div"));
    // Sem partida ligada o espaço do jogador ainda não está na tela; lê direto dele.
    const slot = (hud as unknown as { slots: HTMLElement[] }).slots[0]!;
    const ans = hud.ask(0, "Quanto?", [
      { id: "deposit", label: "Depositar {n}", primary: true, range: { min: 6, max: 9 } },
      { id: "no", label: "Agora não" },
    ]);
    const [minus, plus] = [...slot.querySelectorAll<HTMLButtonElement>(".amount .step")];
    const confirm = slot.querySelector<HTMLButtonElement>('[data-opt="deposit"]')!;
    expect(confirm.textContent).toContain("Depositar 6");
    expect(minus!.disabled).toBe(true);
    for (let i = 0; i < 5; i++) {
      plus!.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
      plus!.dispatchEvent(new PointerEvent("pointerup", { bubbles: true }));
    }
    expect(confirm.textContent).toContain("Depositar 9");
    expect(plus!.disabled).toBe(true);
    minus!.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    minus!.dispatchEvent(new PointerEvent("pointerup", { bubbles: true }));
    confirm.click();
    expect(await ans).toBe("8");
  });

  it("a resposta que chega pela rede só vale dentro da faixa", () => {
    const opts = [
      { id: "deposit", label: "x", range: { min: 6, max: 9 } },
      { id: "no", label: "não" },
    ];
    expect(validAnswer(opts, "7")).toBe(true);
    expect(validAnswer(opts, "no")).toBe(true);
    expect(validAnswer(opts, "10")).toBe(false);
    expect(validAnswer(opts, "deposit")).toBe(false);
    expect(validAnswer(opts, "6.5")).toBe(false);
  });
});
