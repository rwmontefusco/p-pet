// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { type PlayerPointer, TouchRouter } from "../src/minigames/_base/TouchRouter";

function surface(): HTMLDivElement {
  const el = document.createElement("div");
  el.getBoundingClientRect = () => ({ width: 400, height: 800, left: 0, top: 0 }) as DOMRect;
  document.body.append(el);
  return el;
}

function touch(el: HTMLElement, type: string, x: number, y: number, pointerId: number): void {
  const e = new Event(type, { bubbles: true, cancelable: true }) as PointerEvent;
  Object.assign(e, { clientX: x, clientY: y, pointerId });
  el.dispatchEvent(e);
}

describe("TouchRouter", () => {
  it("toque com pointerId negativo (iPhone) é toque, não teclado, e usa a posição", () => {
    const el = surface();
    const got: PlayerPointer[] = [];
    const r = new TouchRouter(el, { kind: "turns", current: () => 0 }, (e) => got.push(e));
    touch(el, "pointerdown", 300, 100, -7);
    r.dispose();
    expect(got[0]).toMatchObject({ key: false, x: 300, y: 100, player: 0 });
  });

  it("modo split: metade de cima é do jogador 2, com coordenadas giradas", () => {
    const el = surface();
    const got: PlayerPointer[] = [];
    const r = new TouchRouter(el, { kind: "split" }, (e) => got.push(e));
    touch(el, "pointerdown", 100, 100, 1);
    touch(el, "pointerdown", 100, 700, 2);
    r.dispose();
    expect(got[0]).toMatchObject({ player: 1, x: 300, y: 300 });
    expect(got[1]).toMatchObject({ player: 0, x: 100, y: 300 });
  });
});
