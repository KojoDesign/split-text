import { afterEach, beforeEach, describe, expect, it } from "bun:test";

import { splitText } from "../src/index";

describe("accessibility", () => {
  let root: HTMLElement;

  beforeEach(() => {
    root = document.createElement("div");
    document.body.appendChild(root);
  });

  afterEach(() => {
    document.body.removeChild(root);
  });

  const make = (tag: string, html: string, attrs: Record<string, string> = {}) => {
    const el = document.createElement(tag);
    el.id = "a11y";
    el.innerHTML = html;
    for (const [k, v] of Object.entries(attrs)) {
      el.setAttribute(k, v);
    }
    root.appendChild(el);
    return el;
  };

  it("labels headings and hides lines", () => {
    const h1 = make("h1", "Hello world");
    splitText("#a11y");

    expect(h1.getAttribute("aria-label")).toBe("Hello world");
    const lines = h1.querySelectorAll(".split-line");
    expect(lines.length).toBeGreaterThan(0);
    for (const line of lines) {
      expect(line.getAttribute("aria-hidden")).toBe("true");
    }
    expect(h1.querySelector(".split-sr-only")).toBeNull();
  });

  it("keeps an author-provided aria-label", () => {
    const h1 = make("h1", "Hello world", { "aria-label": "Custom" });
    splitText("#a11y");

    expect(h1.getAttribute("aria-label")).toBe("Custom");
  });

  it("adds a visually-hidden copy on paragraphs", () => {
    const p = make("p", "Hello world");
    splitText("#a11y");

    expect(p.hasAttribute("aria-label")).toBe(false);
    for (const line of p.querySelectorAll(".split-line")) {
      expect(line.getAttribute("aria-hidden")).toBe("true");
    }
    const srOnly = p.querySelectorAll(".split-sr-only");
    expect(srOnly).toHaveLength(1);
    expect(srOnly[0]!.textContent).toBe("Hello world");
  });

  it("leaves interactive content exposed", () => {
    const p = make("p", 'Go <a href="/x">home</a>');
    splitText("#a11y");

    expect(p.querySelector("[aria-hidden]")).toBeNull();
    expect(p.querySelector(".split-sr-only")).toBeNull();
    expect(p.hasAttribute("aria-label")).toBe(false);
  });

  it("does not duplicate ids in the hidden copy", () => {
    const p = make("p", '<em id="k">a</em> b');
    splitText("#a11y");

    expect(p.querySelector(".split-sr-only [id]")).toBeNull();
  });

  it("removes accessibility additions on revert", () => {
    const p = make("p", "Hello world");
    splitText("#a11y").revert();

    expect(p.querySelector(".split-sr-only")).toBeNull();
    expect(p.querySelector("[aria-hidden]")).toBeNull();
    expect(p.hasAttribute("aria-label")).toBe(false);
  });
});
