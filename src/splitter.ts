import { splitChars, splitWords } from "./tokenize";
import type { SplitTextOptions } from "./types";
import { createSpan } from "./utils";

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

  element.setAttribute("aria-label", element.textContent ?? "");
  element.replaceChildren(...originalNodes.map((node) => node.cloneNode(true)));

  const chars: HTMLElement[] = [];
  const words: HTMLElement[] = [];

  const textNodes: Text[] = [];
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    if (!node.parentElement?.closest("script, style, svg")) textNodes.push(node);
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

  const writingMode = getComputedStyle(element).writingMode;
  const vertical = /^(vertical|sideways)/.test(writingMode);
  const rightToLeft = writingMode.endsWith("-rl");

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

  const seenIds = new Set<string>();
  for (const el of element.querySelectorAll("[id]")) {
    if (seenIds.has(el.id)) el.removeAttribute("id");
    else seenIds.add(el.id);
  }

  const revert = () => {
    element.replaceChildren(...originalNodes);
    if (originalAriaLabel === null) element.removeAttribute("aria-label");
    else element.setAttribute("aria-label", originalAriaLabel);
  };

  return { chars, words, lines, revert };
}
