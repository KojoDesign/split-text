import { splitChars, splitWords } from "./tokenize";
import type { SplitTextOptions } from "./types";
import { createSpan } from "./utils";

const INTERACTIVE = "a[href], button, input, select, textarea, [tabindex], [contenteditable]";
const NAMEABLE = /^H[1-6]$/;
const SR_ONLY_STYLE =
  "position:absolute;width:1px;height:1px;margin:-1px;padding:0;border:0;overflow:hidden;clip-path:inset(50%);white-space:nowrap;user-select:none";

const isSpace = (node: Node | null) =>
  node?.nodeType === Node.TEXT_NODE && !node.textContent?.trim();

// Extends a line's last word to the whitespace and <br> that follow it, climbing out of
// inline ancestors it ends so they aren't left behind as empty clones on the next line.
function endOfLine(word: Node, root: Node) {
  let end = word;
  const climb = () => {
    while (!end.nextSibling && end.parentNode && end.parentNode !== root) end = end.parentNode;
  };

  climb();
  if (isSpace(end.nextSibling)) {
    end = end.nextSibling!;
    climb();
  }
  if (end.nextSibling?.nodeName === "BR") end = end.nextSibling;

  return end;
}

/**
 * Splits text content of a single element into characters, words, and lines.
 */
export function splitter(element: Element, { classNames = {}, inline }: SplitTextOptions = {}) {
  const wordClass = classNames.word ?? "split-word";
  const lineClass = classNames.line ?? "split-line";
  const charClass = classNames.char ?? "split-char";

  const originalNodes = Array.from(element.childNodes);
  const originalAriaLabel = element.getAttribute("aria-label");

  const label = (element.textContent ?? "").replace(/\s+/g, " ").trim();
  element.replaceChildren(...originalNodes.map((node) => node.cloneNode(true)));

  const chars: HTMLElement[] = [];
  const words: HTMLElement[] = [];

  const textNodes: Text[] = [];
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    if (!node.parentElement?.closest("script, style, svg")) textNodes.push(node);
  }

  const { writingMode, direction } = getComputedStyle(element);
  const vertical = /^(vertical|sideways)/.test(writingMode);
  const rightToLeft = writingMode.endsWith("-rl");
  const inlineStart = (rect: DOMRect) => (direction === "ltr" ? rect.left : -rect.right);

  const origins: number[] = [];
  const startsWord: boolean[] = [];
  if (!vertical) {
    const measure = document.createRange();
    for (const node of textNodes) {
      const text = node.data;
      let cursor = 0;
      for (const word of splitWords(text)) {
        if (!word) continue;
        let offset = text.indexOf(word, cursor);
        cursor = offset + word.length;
        (splitChars(word) ?? []).forEach((g, j) => {
          measure.setStart(node, offset);
          measure.setEnd(node, offset + g.length);
          origins.push(inlineStart(measure.getBoundingClientRect()));
          startsWord.push(j === 0);
          offset += g.length;
        });
      }
    }
  }

  for (const node of textNodes) {
    const text = node.data;
    const parts = splitWords(text);

    if (!parts.some(Boolean)) continue;

    const fragment = document.createDocumentFragment();

    if (/^\s/.test(text)) fragment.append(" ");

    for (let i = 0; i < parts.length; i++) {
      const word = parts[i];

      if (!word) continue;

      const wordSpan = createSpan(wordClass, words.length, inline);
      words.push(wordSpan);

      const wordChars = splitChars(word);

      if (wordChars) {
        for (const char of wordChars) {
          const charSpan = createSpan(charClass, chars.length, inline);
          charSpan.textContent = char;
          wordSpan.appendChild(charSpan);
          chars.push(charSpan);
        }
      } else {
        wordSpan.textContent = word;
      }

      fragment.appendChild(wordSpan);

      if (i < parts.length - 1) fragment.append(" ");
    }

    if (/\s$/.test(text)) fragment.append(" ");

    node.replaceWith(fragment);
  }

  const lastWords: HTMLElement[] = [];
  let linePosition = 0;

  words.forEach((word, i) => {
    const rect = word.getBoundingClientRect();
    const position = vertical ? (rightToLeft ? -rect.right : rect.left) : rect.top;
    const size = vertical ? rect.width : rect.height;

    if (i === 0 || position - linePosition > size / 2) {
      if (i > 0) lastWords.push(words[i - 1]!);
      linePosition = position;
    }
  });

  if (words.length) lastWords.push(words[words.length - 1]!);

  const range = document.createRange();
  const lines = lastWords.map((last, i) => {
    range.setStart(element, 0);

    if (i === lastWords.length - 1) range.setEnd(element, element.childNodes.length);
    else range.setEndAfter(endOfLine(last, element));

    const lineSpan = createSpan(lineClass, i, inline);
    lineSpan.style.display = inline ? "inline" : "block";
    lineSpan.append(range.extractContents());
    return lineSpan;
  });

  element.prepend(...lines);

  if (!vertical) {
    const now = chars.map((char) => inlineStart(char.getBoundingClientRect()));
    chars.forEach((char, i) => {
      if (startsWord[i]) return;
      const correction = origins[i]! - origins[i - 1]! - (now[i]! - now[i - 1]!);
      if (Math.abs(correction) > 0.01) char.style.marginInlineStart = `${correction}px`;
    });
  }

  const styled = element as Element & ElementCSSInlineStyle;
  const originalBackgroundImage = styled.style.backgroundImage;
  const computed = getComputedStyle(element);
  const clip = computed.backgroundClip || computed.getPropertyValue("-webkit-background-clip");
  if (clip === "text" && computed.backgroundImage !== "none") {
    const image = computed.backgroundImage;
    const box = element.getBoundingClientRect();
    const targets = [...chars, ...words.filter((word) => !word.querySelector(`.${charClass}`))];
    const rects = targets.map((t) => t.getBoundingClientRect());
    targets.forEach((t, i) => {
      const r = rects[i]!;
      t.style.backgroundImage = image;
      t.style.backgroundSize = `${box.width}px ${box.height}px`;
      t.style.backgroundPosition = `${box.left - r.left}px ${box.top - r.top}px`;
      t.style.backgroundRepeat = "no-repeat";
      t.style.backgroundClip = "text";
      t.style.setProperty("-webkit-background-clip", "text");
      t.style.color = "transparent";
    });
    styled.style.backgroundImage = "none";
  }

  if (!element.querySelector(INTERACTIVE)) {
    for (const line of lines) line.setAttribute("aria-hidden", "true");

    if (NAMEABLE.test(element.tagName) || element.hasAttribute("role")) {
      if (originalAriaLabel === null) element.setAttribute("aria-label", label);
    } else {
      const srOnly = document.createElement("span");
      srOnly.className = "split-sr-only";
      srOnly.style.cssText = SR_ONLY_STYLE;
      srOnly.append(...originalNodes.map((node) => node.cloneNode(true)));
      for (const el of srOnly.querySelectorAll("[id]")) el.removeAttribute("id");
      element.append(srOnly);
    }
  }

  const seenIds = new Set<string>();
  for (const el of element.querySelectorAll("[id]")) {
    if (seenIds.has(el.id)) el.removeAttribute("id");
    else seenIds.add(el.id);
  }

  const revert = () => {
    styled.style.backgroundImage = originalBackgroundImage;
    element.replaceChildren(...originalNodes);
    if (originalAriaLabel === null) element.removeAttribute("aria-label");
    else element.setAttribute("aria-label", originalAriaLabel);
  };

  return { chars, words, lines, revert };
}
