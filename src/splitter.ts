import { splitChars, splitWords } from "./tokenize";
import type { SplitTextOptions } from "./types";
import { createSpan } from "./utils";

const INTERACTIVE = "a[href], button, input, select, textarea, [tabindex], [contenteditable]";
const NAMEABLE = /^H[1-6]$/;
const SR_ONLY_STYLE =
  "position:absolute;width:1px;height:1px;margin:-1px;padding:0;border:0;overflow:hidden;clip-path:inset(50%);white-space:nowrap;user-select:none";

type Token = { node: Text; words: { word: string; chars: string[] | null }[] };

interface Flow {
  vertical: boolean;
  rightToLeft: boolean;
  inlineStart: (rect: DOMRect) => number;
}

const isSpace = (node: Node | null) =>
  node?.nodeType === Node.TEXT_NODE && !node.textContent?.trim();

function readFlow({ writingMode, direction }: CSSStyleDeclaration): Flow {
  return {
    vertical: /^(vertical|sideways)/.test(writingMode),
    rightToLeft: writingMode.endsWith("-rl"),
    inlineStart: (rect) => (direction === "ltr" ? rect.left : -rect.right),
  };
}

function tokenize(element: Element): Token[] {
  const tokens: Token[] = [];
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);

  while (walker.nextNode()) {
    const node = walker.currentNode as Text;

    if (node.parentElement?.closest("script, style, svg")) {
      continue;
    }

    tokens.push({
      node,
      words: splitWords(node.data).map((word) => ({
        word,
        chars: splitChars(word),
      })),
    });
  }

  return tokens;
}

// Inline-start position of every char while the text is still unsplit, so kerning lost by
// wrapping each char in its own span can be restored afterwards.
function measureChars(tokens: Token[], { inlineStart }: Flow) {
  const origins: number[] = [];
  const range = document.createRange();

  for (const { node, words } of tokens) {
    let cursor = 0;

    for (const { word, chars } of words) {
      let offset = node.data.indexOf(word, cursor);

      cursor = offset + word.length;

      for (const char of chars ?? []) {
        range.setStart(node, offset);
        range.setEnd(node, offset + char.length);
        origins.push(inlineStart(range.getBoundingClientRect()));
        offset += char.length;
      }
    }
  }
  return origins;
}

function wrapWords(tokens: Token[], { classNames = {}, inline }: SplitTextOptions) {
  const display = inline ? "inline" : "inline-block";
  const chars: HTMLElement[] = [];
  const words: HTMLElement[] = [];
  const plainWords: HTMLElement[] = [];

  for (const { node, words: parts } of tokens) {
    if (!parts.length) {
      continue;
    }

    const fragment = document.createDocumentFragment();

    if (/^\s/.test(node.data)) {
      fragment.append(" ");
    }

    parts.forEach(({ word, chars: wordChars }, i) => {
      const wordSpan = createSpan(classNames.word ?? "split-word", words.length, display);
      words.push(wordSpan);

      if (wordChars) {
        for (const char of wordChars) {
          const charSpan = createSpan(classNames.char ?? "split-char", chars.length, display);
          charSpan.textContent = char;
          wordSpan.appendChild(charSpan);
          chars.push(charSpan);
        }
      } else {
        wordSpan.textContent = word;
        plainWords.push(wordSpan);
      }

      fragment.appendChild(wordSpan);
      if (i < parts.length - 1) {
        fragment.append(" ");
      }
    });

    if (/\s$/.test(node.data)) {
      fragment.append(" ");
    }
    node.replaceWith(fragment);
  }

  return { chars, words, plainWords };
}

// Extends a line's last word to the whitespace and <br> that follow it, climbing out of
// inline ancestors it ends so they aren't left behind as empty clones on the next line.
function endOfLine(word: Node, root: Node) {
  let end = word;

  const climb = () => {
    while (!end.nextSibling && end.parentNode && end.parentNode !== root) {
      end = end.parentNode;
    }
  };

  climb();

  if (isSpace(end.nextSibling)) {
    end = end.nextSibling!;
    climb();
  }

  if (end.nextSibling?.nodeName === "BR") {
    end = end.nextSibling;
  }

  return end;
}

function findLastWords(words: HTMLElement[], { vertical, rightToLeft }: Flow) {
  const lastWords: HTMLElement[] = [];
  let linePosition = 0;

  words.forEach((word, i) => {
    const rect = word.getBoundingClientRect();
    const position = vertical ? (rightToLeft ? -rect.right : rect.left) : rect.top;
    const size = vertical ? rect.width : rect.height;

    if (i === 0 || position - linePosition > size / 2) {
      if (i > 0) {
        lastWords.push(words[i - 1]!);
      }
      linePosition = position;
    }
  });

  if (words.length) {
    lastWords.push(words[words.length - 1]!);
  }

  return lastWords;
}

function wrapLines(
  element: Element,
  words: HTMLElement[],
  flow: Flow,
  { classNames = {}, inline }: SplitTextOptions,
) {
  const lastWords = findLastWords(words, flow);
  const range = document.createRange();

  const lines = lastWords.map((last, i) => {
    range.setStart(element, 0);

    if (i === lastWords.length - 1) {
      range.setEnd(element, element.childNodes.length);
    } else {
      range.setEndAfter(endOfLine(last, element));
    }

    const lineSpan = createSpan(classNames.line ?? "split-line", i, inline ? "inline" : "block");

    lineSpan.append(range.extractContents());

    return lineSpan;
  });

  element.prepend(...lines);

  return lines;
}

function restoreKerning(chars: HTMLElement[], origins: number[], { inlineStart }: Flow) {
  const now = chars.map((char) => inlineStart(char.getBoundingClientRect()));

  chars.forEach((char, i) => {
    if (!char.previousElementSibling) {
      return;
    }

    const correction = origins[i]! - origins[i - 1]! - (now[i]! - now[i - 1]!);

    if (Math.abs(correction) > 0.01) {
      char.style.marginInlineStart = `${correction}px`;
    }
  });
}

// `background-clip: text` paints the gradient per box, so each split piece gets a copy of
// the parent's gradient offset to where it sits inside the parent.
function applyClippedBackground(
  element: Element & ElementCSSInlineStyle,
  style: CSSStyleDeclaration,
  targets: HTMLElement[],
) {
  const clip = style.backgroundClip || style.getPropertyValue("-webkit-background-clip");

  if (clip !== "text" || style.backgroundImage === "none") {
    return;
  }

  const image = style.backgroundImage;
  const box = element.getBoundingClientRect();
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

  element.style.backgroundImage = "none";
}

function hideFromScreenReaders(
  element: Element,
  lines: HTMLElement[],
  originalNodes: Node[],
  label: string,
) {
  if (element.querySelector(INTERACTIVE)) {
    return;
  }

  for (const line of lines) {
    line.setAttribute("aria-hidden", "true");
  }

  if (NAMEABLE.test(element.tagName) || element.hasAttribute("role")) {
    if (!element.hasAttribute("aria-label")) {
      element.setAttribute("aria-label", label);
    }
    return;
  }

  const srOnly = document.createElement("span");

  srOnly.className = "split-sr-only";
  srOnly.style.cssText = SR_ONLY_STYLE;

  srOnly.append(...originalNodes.map((node) => node.cloneNode(true)));
  element.append(srOnly);
}

function removeDuplicateIds(element: Element) {
  const seen = new Set<string>();

  for (const el of element.querySelectorAll("[id]")) {
    if (seen.has(el.id)) {
      el.removeAttribute("id");
    } else {
      seen.add(el.id);
    }
  }
}

/**
 * Splits text content of a single element into characters, words, and lines.
 */
export function splitter(element: Element, options: SplitTextOptions = {}) {
  const styled = element as Element & ElementCSSInlineStyle;
  const originalNodes = Array.from(element.childNodes);
  const originalAriaLabel = element.getAttribute("aria-label");
  const originalBackgroundImage = styled.style.backgroundImage;
  const label = (element.textContent ?? "").replace(/\s+/g, " ").trim();

  element.replaceChildren(...originalNodes.map((node) => node.cloneNode(true)));

  const style = getComputedStyle(element);
  const flow = readFlow(style);
  const tokens = tokenize(element);
  const origins = flow.vertical ? null : measureChars(tokens, flow);

  const { chars, words, plainWords } = wrapWords(tokens, options);
  const lines = wrapLines(element, words, flow, options);

  if (origins) {
    restoreKerning(chars, origins, flow);
  }

  applyClippedBackground(styled, style, [...chars, ...plainWords]);
  hideFromScreenReaders(element, lines, originalNodes, label);
  removeDuplicateIds(element);

  const revert = () => {
    styled.style.backgroundImage = originalBackgroundImage;
    element.replaceChildren(...originalNodes);
    if (originalAriaLabel === null) {
      element.removeAttribute("aria-label");
    } else {
      element.setAttribute("aria-label", originalAriaLabel);
    }
  };

  return { chars, words, lines, revert };
}
