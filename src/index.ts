import { splitter } from "./splitter";
import type { OnSplit, SplitCleanup, SplitResult, SplitTextOptions } from "./types";
import { resolveElements } from "./utils";

export type { OnSplit, SplitCleanup, SplitResult, SplitTextOptions };

/**
 * Splits text content of an element into characters, words, and lines.
 *
 * @param elementOrSelector - The element or selector of the element to split. If multiple elements are found, only the first will be split.
 * @param options - Options.
 * @param options.classNames - Object containing class names for different elements.
 * @param options.classNames.word - The class to apply to word elements. Default is "split-word".
 * @param options.classNames.line - The class to apply to line elements. Default is "split-line".
 * @param options.classNames.char - The class to apply to character elements. Default is "split-char".
 * @param options.inline - Whether to use 'inline' instead of 'inline-block' for display style. Default is false.
 * @param onSplit - Optional callback. When given, the text is re-split whenever the element's inline size changes or web fonts finish loading. It is called after every split; whatever it returns (a function, or an object with `stop`, `kill` or `cancel`) is run before the next split and on `revert()`.
 * @returns An object with the chars, words, and lines DOM nodes as lists, and a `revert` function. With `onSplit` the same object is returned every time and its lists are reassigned after each split, so read them inside `onSplit`.
 */
export function splitText(
  elementOrSelector: HTMLElement | string,
  onSplit: OnSplit,
): SplitResult & { revert(): void };
export function splitText(
  elementOrSelector: HTMLElement | string,
  options?: SplitTextOptions,
  onSplit?: OnSplit,
): SplitResult & { revert(): void };
export function splitText(
  elementOrSelector: HTMLElement | string,
  optionsOrOnSplit: SplitTextOptions | OnSplit = {},
  maybeOnSplit?: OnSplit,
): SplitResult & { revert(): void } {
  const [element] = resolveElements(elementOrSelector);

  if (!element) {
    throw new Error("Element not found");
  }

  const onSplit = typeof optionsOrOnSplit === "function" ? optionsOrOnSplit : maybeOnSplit;
  const { classNames = {}, inline }: SplitTextOptions =
    typeof optionsOrOnSplit === "function" ? {} : optionsOrOnSplit;
  const opts = { classNames, inline };

  if (!onSplit) {
    return splitter(element, opts);
  }

  const result = { chars: [], words: [], lines: [], revert } as SplitResult & { revert(): void };
  let current: ReturnType<typeof splitter> | undefined;
  let cleanup: SplitCleanup;
  let lastSize = -1;
  let frame = 0;

  const runCleanup = () => {
    if (typeof cleanup === "function") cleanup();
    else if (cleanup && "stop" in cleanup) cleanup.stop();
    else if (cleanup && "kill" in cleanup) cleanup.kill();
    else if (cleanup && "cancel" in cleanup) cleanup.cancel();
    cleanup = undefined;
  };

  const split = () => {
    runCleanup();
    current?.revert();
    current = splitter(element, opts);
    Object.assign(result, { chars: current.chars, words: current.words, lines: current.lines });
    cleanup = onSplit(result);
  };

  const schedule = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(split);
  };

  split();

  const observer = new ResizeObserver((entries) => {
    const entry = entries[0]!;
    const size = entry.contentBoxSize?.[0]?.inlineSize ?? entry.contentRect.width;
    if (lastSize < 0) {
      lastSize = size;
      return;
    }
    if (size === lastSize) return;
    lastSize = size;
    schedule();
  });
  observer.observe(element);

  const onFonts = () => schedule();
  document.fonts?.addEventListener("loadingdone", onFonts);

  function revert() {
    cancelAnimationFrame(frame);
    observer.disconnect();
    document.fonts?.removeEventListener("loadingdone", onFonts);
    runCleanup();
    current?.revert();
  }

  return result;
}
