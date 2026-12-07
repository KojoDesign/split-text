import { afterEach, beforeEach, describe, expect, it, mock } from "bun:test";

import { scopeMotion } from "motion";

import { splitText } from "../src/index";
import { fireResize } from "./resize-stub";

describe("splitText onSplit", () => {
  let el: HTMLElement;
  const fire = (size: number) => fireResize(el, size);
  let fonts: EventTarget;
  const g = globalThis as any;
  let origRAF: unknown;
  let origCAF: unknown;
  const html = "Hello brave new world";

  beforeEach(() => {
    origRAF = g.requestAnimationFrame;
    origCAF = g.cancelAnimationFrame;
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

  it("resumes the returned animation at the previous time", () => {
    const anims: { time: number }[] = [];
    splitText("#resplit", () => {
      const a = { time: 0, stop() {} };
      anims.push(a);
      return a as any;
    });
    anims[0]!.time = 0.7;
    fire(100);
    fire(300);
    expect(anims.length).toBe(2);
    expect(anims[1]!.time).toBe(0.7);
  });

  it("reverts when an enclosing Motion scope stops", () => {
    const outer = scopeMotion(() => {
      splitText("#resplit", () => {});
    });
    outer.stop();
    expect(el.innerHTML).toBe(html);
  });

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
