import {
  type AnimationPlaybackControls,
  type MotionScope,
  resize,
  resolveElements,
  scopeMotion,
} from "motion";

import { splitter } from "./splitter";
import type { OnSplit, SplitCleanup, SplitResult, SplitTextOptions } from "./types";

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
 * @param onSplit - Optional callback. When given, the text is re-split whenever the element's inline size changes or web fonts finish loading. It runs in a Motion scope rooted at the element, so everything it starts is stopped before the next split and on `revert()`. A returned function is run then too, and a returned animation resumes at the same time after a re-split.
 * @returns An object with the chars, words, and lines DOM nodes as lists, and a `revert` function. With `onSplit` the same object is returned every time and its lists are reassigned after each split, so read them inside `onSplit`.
 */
export function splitText(
  elementOrSelector: Element | string,
  onSplit: OnSplit,
): SplitResult & { revert(): void };
export function splitText(
  elementOrSelector: Element | string,
  options?: SplitTextOptions,
  onSplit?: OnSplit,
): SplitResult & { revert(): void };
export function splitText(
  elementOrSelector: Element | string,
  optionsOrOnSplit: SplitTextOptions | OnSplit = {},
  maybeOnSplit?: OnSplit,
): SplitResult & { revert(): void } {
  const [element] = resolveElements(elementOrSelector);
  if (!element) throw new Error("Element not found");

  const onSplit = typeof optionsOrOnSplit === "function" ? optionsOrOnSplit : maybeOnSplit;
  const opts = typeof optionsOrOnSplit === "function" ? {} : optionsOrOnSplit;

  if (!onSplit) return splitter(element, opts);

  const result: SplitResult & { revert(): void } = {
    chars: [],
    words: [],
    lines: [],
    revert: () => owner.stop(),
  };
  let current: ReturnType<typeof splitter> | undefined;
  let splitScope: MotionScope | undefined;
  let animation: AnimationPlaybackControls | undefined;
  let time = 0;
  let lastSize = -1;
  let frame = 0;

  const split = () => {
    if (animation) time = animation.time;
    animation = undefined;
    splitScope?.stop();
    current?.revert();
    current = splitter(element, opts);
    Object.assign(result, { chars: current.chars, words: current.words, lines: current.lines });
    // Not nested in `owner`, which would otherwise collect a cleanup per re-split.
    splitScope = owner.ignore(() =>
      scopeMotion(element, () => {
        const ret = onSplit(result);
        if (typeof ret === "function") return ret;
        if (ret) {
          animation = ret;
          animation.time = time;
        }
      }),
    );
  };

  const schedule = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(split);
  };

  // Stopping an enclosing Motion scope stops `owner` too, which reverts the split.
  const owner = scopeMotion(() => {
    resize(element, (_, { width }) => {
      if (lastSize >= 0 && width !== lastSize) schedule();
      lastSize = width;
    });
    document.fonts?.addEventListener("loadingdone", schedule);

    return () => {
      cancelAnimationFrame(frame);
      document.fonts?.removeEventListener("loadingdone", schedule);
      splitScope?.stop();
      current?.revert();
    };
  });

  split();

  return result;
}
