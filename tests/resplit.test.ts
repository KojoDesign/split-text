import { afterEach, beforeEach, describe, expect, it, mock } from "bun:test";

import { splitText } from "../src/index";

describe("splitText onSplit", () => {
  let el: HTMLElement;
  let fire: (size: number) => void;
  let fonts: EventTarget;
  const g = globalThis as any;
  let origRO: unknown;
  let origRAF: unknown;
  let origCAF: unknown;
  const html = "Hello brave new world";

  beforeEach(() => {
    origRO = g.ResizeObserver;
    origRAF = g.requestAnimationFrame;
    origCAF = g.cancelAnimationFrame;
    g.ResizeObserver = class {
      connected = true;
      constructor(cb: (entries: unknown[]) => void) {
        fire = (size) => {
          if (this.connected) cb([{ contentRect: { width: size } }]);
        };
      }
      observe() {}
      disconnect() {
        this.connected = false;
      }
    };
    g.requestAnimationFrame = (cb: (t: number) => void) => {
      cb(0);
      return 1;
    };
    g.cancelAnimationFrame = () => {};
    fonts = new EventTarget();
    Object.defineProperty(document, "fonts", { value: fonts, configurable: true });

    el = document.createElement("div");
    el.id = "resplit";
    el.innerHTML = html;
    document.body.appendChild(el);
  });

  afterEach(() => {
    document.body.removeChild(el);
    g.ResizeObserver = origRO;
    g.requestAnimationFrame = origRAF;
    g.cancelAnimationFrame = origCAF;
    delete (document as any).fonts;
  });

  it("calls onSplit once initially with words", () => {
    let wordCount = 0;
    const onSplit = mock((r: { words: HTMLElement[] }) => {
      wordCount = r.words.length;
    });
    splitText("#resplit", onSplit);
    expect(onSplit).toHaveBeenCalledTimes(1);
    expect(wordCount).toBeGreaterThan(0);
  });

  it("re-splits only when size changes", () => {
    const onSplit = mock(() => {});
    splitText("#resplit", onSplit);
    fire(500);
    expect(onSplit).toHaveBeenCalledTimes(1);
    fire(500);
    expect(onSplit).toHaveBeenCalledTimes(1);
    fire(600);
    expect(onSplit).toHaveBeenCalledTimes(2);
    fire(600);
    expect(onSplit).toHaveBeenCalledTimes(2);
  });

  it("runs returned cleanup once before the next split", () => {
    const cleanup = mock(() => {});
    const onSplit = mock(() => cleanup);
    splitText("#resplit", onSplit);
    expect(cleanup).toHaveBeenCalledTimes(0);
    fire(100);
    fire(300);
    expect(cleanup).toHaveBeenCalledTimes(1);
    expect(onSplit).toHaveBeenCalledTimes(2);
  });

  for (const method of ["stop", "kill", "cancel"]) {
    it(`calls ${method}() on returned object`, () => {
      const fn = mock(() => {});
      splitText("#resplit", () => ({ [method]: fn }) as any);
      fire(100);
      fire(300);
      expect(fn).toHaveBeenCalledTimes(1);
    });
  }

  it("re-splits on font load", () => {
    const onSplit = mock(() => {});
    splitText("#resplit", onSplit);
    fonts.dispatchEvent(new Event("loadingdone"));
    expect(onSplit).toHaveBeenCalledTimes(2);
  });

  it("revert runs cleanup, restores html and stops observing", () => {
    const cleanup = mock(() => {});
    const onSplit = mock(() => cleanup);
    const result = splitText("#resplit", onSplit);
    result.revert();
    expect(cleanup).toHaveBeenCalledTimes(1);
    expect(el.innerHTML).toBe(html);
    fire(500);
    fonts.dispatchEvent(new Event("loadingdone"));
    expect(onSplit).toHaveBeenCalledTimes(1);
  });

  it("does not nest old markup after a re-split", () => {
    const result = splitText("#resplit", () => {});
    fire(100);
    fire(300);
    expect(el.querySelectorAll(".split-line .split-line").length).toBe(0);
    expect(result.words.length).toBeGreaterThan(0);
    expect(result.words.every((w) => document.body.contains(w))).toBe(true);
  });

  it("accepts options and onSplit together", () => {
    const result = splitText("#resplit", { classNames: { word: "w" } }, () => {});
    expect(result.words.every((w) => w.classList.contains("w"))).toBe(true);
  });
});
