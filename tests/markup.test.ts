import { afterEach, beforeEach, describe, expect, it } from "bun:test";

import { splitText } from "../src/index";
import { stubLines } from "./layout-stub";

describe("markup and lines", () => {
  let container: HTMLElement;
  let restore = () => {};

  beforeEach(() => {
    container = document.createElement("div");
    container.id = "markup";
    document.body.appendChild(container);
  });

  afterEach(() => {
    restore();
    restore = () => {};
    document.body.removeChild(container);
  });

  const wordsPerLine = (lines: HTMLElement[]) =>
    lines.map((line) => line.querySelectorAll(".split-word").length);

  it("keeps links around their words", () => {
    restore = stubLines(10);
    container.innerHTML = '<a href="/x">Hello there</a> friend';

    const result = splitText("#markup");

    expect(result.words).toHaveLength(3);
    expect(container.querySelectorAll("a")).toHaveLength(1);
    expect(container.querySelector("a")!.querySelectorAll(".split-word")).toHaveLength(2);
  });

  it("duplicates a link that spans lines", () => {
    restore = stubLines(1);
    container.innerHTML = '<a href="/x">Hello there</a> friend';

    const result = splitText("#markup");
    const links = Array.from(container.querySelectorAll("a"));

    expect(result.lines).toHaveLength(3);
    expect(links).toHaveLength(2);
    expect(links[0]!.closest(".split-line")).toBe(result.lines[0]!);
    expect(links[1]!.closest(".split-line")).toBe(result.lines[1]!);
    expect(links.map((a) => a.getAttribute("href"))).toEqual(["/x", "/x"]);
    expect(wordsPerLine(result.lines)).toEqual([1, 1, 1]);
  });

  it("keeps <br> at the end of its line", () => {
    restore = stubLines(1);
    container.innerHTML = "One<br>Two";

    const result = splitText("#markup");

    expect(result.lines).toHaveLength(2);
    expect(result.lines[0]!.querySelector("br")).not.toBeNull();
    expect(result.lines[1]!.querySelector("br")).toBeNull();
    expect(result.lines[0]!.style.display).toBe("block");
  });

  it("removes duplicate ids from split copies", () => {
    restore = stubLines(1);
    container.innerHTML = '<em id="k">a b c</em>';

    const result = splitText("#markup");

    expect(result.lines).toHaveLength(3);
    expect(container.querySelectorAll(".split-line em")).toHaveLength(3);
    expect(container.querySelectorAll(".split-line #k")).toHaveLength(1);
  });

  it("groups words into lines by block position", () => {
    restore = stubLines(2);
    container.textContent = "a b c d e";

    expect(wordsPerLine(splitText("#markup").lines)).toEqual([2, 2, 1]);
  });

  it("detects lines in vertical writing modes", () => {
    restore = stubLines(2, "vertical");
    container.style.writingMode = "vertical-rl";
    container.textContent = "a b c d";

    expect(wordsPerLine(splitText("#markup").lines)).toEqual([2, 2]);
  });

  it("reverts markup exactly", () => {
    restore = stubLines(1);
    container.innerHTML = '<a href="/x">Hello <b id="y">there</b></a><br>friend';
    const before = container.innerHTML;

    splitText("#markup").revert();

    expect(container.innerHTML).toBe(before);
  });

  it("preserves text and spacing between elements", () => {
    container.innerHTML = "<strong>Bold</strong> and <em>italic</em> text";
    const before = container.textContent!.replace(/\s+/g, " ").trim();

    splitText("#markup");

    const visible = Array.from(container.querySelectorAll(".split-line"), (l) => l.textContent);
    expect(visible.join("").replace(/\s+/g, " ").trim()).toBe(before);
    expect(container.querySelector("strong .split-word")?.textContent).toBe("Bold");
    expect(container.querySelector("em .split-word")?.textContent).toBe("italic");
  });
});
