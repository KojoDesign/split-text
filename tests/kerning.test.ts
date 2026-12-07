import { afterEach, describe, expect, it } from "bun:test";

import { splitText } from "../src/index";

const rect = (left: number, width = 8) =>
  ({ left, right: left + width, top: 0, bottom: 16, width, height: 16 }) as DOMRect;

let restore: (() => void) | undefined;

function stub(orig: Record<number, number>, now: number[], mirror = false) {
  const range = Range.prototype.getBoundingClientRect;
  const el = HTMLElement.prototype.getBoundingClientRect;
  const place = (left: number) => (mirror ? rect(1000 - left - 8) : rect(left));

  Range.prototype.getBoundingClientRect = function (this: Range) {
    return place(orig[this.startOffset]!);
  };
  HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
    if (this.classList.contains("split-char")) {
      return place(now[Number(this.dataset.index)]!);
    }
    if (this.classList.contains("split-word")) {
      return rect(0);
    }
    return el.call(this);
  };
  restore = () => {
    Range.prototype.getBoundingClientRect = range;
    HTMLElement.prototype.getBoundingClientRect = el;
  };
}

const margins = (chars: HTMLElement[]) => chars.map((c) => c.style.marginInlineStart);

function make(text: string, style = "") {
  const el = document.createElement("p");
  el.id = "k";
  el.style.cssText = style;
  el.textContent = text;
  document.body.append(el);
  return "#k";
}

afterEach(() => {
  restore?.();
  restore = undefined;
  document.body.replaceChildren();
});

describe("kerning preservation", () => {
  it("corrects kerned pairs within a word", () => {
    stub({ 0: 0, 1: 8, 2: 18 }, [0, 10, 20]);
    const { chars } = splitText(make("AVA"));
    expect(margins(chars)).toEqual(["", "-2px", ""]);
  });

  it("does not correct across words", () => {
    stub({ 0: 0, 1: 8, 3: 20, 4: 28 }, [0, 10, 30, 40]);
    const { chars } = splitText(make("AV AV"));
    expect(margins(chars)).toEqual(["", "-2px", "", "-2px"]);
  });

  it("skips correction in vertical writing modes", () => {
    stub({ 0: 0, 1: 8, 2: 18 }, [0, 10, 20]);
    const { chars } = splitText(make("AVA", "writing-mode: vertical-rl"));
    expect(margins(chars)).toEqual(["", "", ""]);
  });

  it("uses the right edge in rtl", () => {
    stub({ 0: 0, 1: 8, 2: 18 }, [0, 10, 20], true);
    const { chars } = splitText(make("AVA", "direction: rtl"));
    expect(margins(chars)).toEqual(["", "-2px", ""]);
  });

  it("ignores words without char spans", () => {
    stub({}, []);
    const { chars } = splitText(make("مرحبا"));
    expect(chars).toHaveLength(0);
  });
});
