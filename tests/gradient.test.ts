import { afterEach, describe, expect, it } from "bun:test";

import { splitText } from "../src/index";

const el = HTMLElement.prototype.getBoundingClientRect;

function setup(style: string) {
  HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
    const r = (left: number, width: number, height: number) =>
      ({ left, right: left + width, top: 0, bottom: height, width, height }) as DOMRect;
    if (this.classList.contains("split-char")) {
      return r(Number(this.dataset.index) * 10, 10, 20);
    }
    if (this.classList.contains("split-word")) {
      return r(0, 30, 20);
    }
    return r(0, 100, 20);
  };
  const p = document.createElement("p");
  p.id = "g";
  p.style.cssText = style;
  p.textContent = "abc";
  document.body.append(p);
  return p;
}

afterEach(() => {
  HTMLElement.prototype.getBoundingClientRect = el;
  document.body.replaceChildren();
});

const GRADIENT = "background-image: linear-gradient(red, blue); background-clip: text";

describe("gradient text", () => {
  it("offsets each char's background by its position", () => {
    setup(GRADIENT);
    const { chars } = splitText("#g");
    expect(chars.map((c) => Math.abs(parseFloat(c.style.backgroundPosition)))).toEqual([0, 10, 20]);
    expect(chars[1]!.style.backgroundPosition).toStartWith("-10px");
    expect(chars[1]!.style.backgroundSize).toBe("100px 20px");
  });

  it("clears the container background and restores it on revert", () => {
    const p = setup(GRADIENT);
    const { revert } = splitText("#g");
    expect(p.style.backgroundImage).toBe("none");
    revert();
    expect(p.style.backgroundImage).toContain("linear-gradient");
  });

  it("leaves chars alone without background-clip: text", () => {
    setup("background-image: linear-gradient(red, blue)");
    const { chars } = splitText("#g");
    expect(chars[0]!.style.backgroundImage).toBe("");
  });
});
