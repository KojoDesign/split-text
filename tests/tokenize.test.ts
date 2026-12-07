import { describe, expect, it } from "bun:test";

import { splitChars, splitWords } from "../src/tokenize";

describe("splitWords", () => {
  it("splits on any whitespace", () => {
    expect(splitWords("Line one\nLine two")).toEqual(["Line", "one", "Line", "two"]);
  });

  it("ignores leading, trailing and repeated whitespace", () => {
    expect(splitWords("  a\t\tb  ")).toEqual(["a", "b"]);
  });

  it("keeps punctuation attached", () => {
    expect(splitWords("Hello, world!")).toEqual(["Hello,", "world!"]);
    expect(splitWords("foo-bar")).toEqual(["foo-bar"]);
  });

  it("finds words in Chinese", () => {
    const words = splitWords("我喜欢猫");
    expect(words.length).toBeGreaterThan(1);
    expect(words.join("")).toBe("我喜欢猫");
  });

  it("finds words in Thai", () => {
    const words = splitWords("สวัสดีครับ");
    expect(words.length).toBeGreaterThan(1);
    expect(words.join("")).toBe("สวัสดีครับ");
  });
});

describe("splitChars", () => {
  it("keeps multi-part emoji whole", () => {
    expect(splitChars("👨‍👩‍👧")).toHaveLength(1);
    expect(splitChars("🇯🇵👍🏽")).toHaveLength(2);
  });

  it("splits plain text", () => {
    expect(splitChars("abc")).toEqual(["a", "b", "c"]);
  });

  it("returns null for joining scripts", () => {
    expect(splitChars("مرحبا")).toBeNull();
    expect(splitChars("नमस्ते")).toBeNull();
  });
});
