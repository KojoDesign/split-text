export type ElementOrSelector = Element | Element[] | NodeListOf<Element> | string;

export interface WithQuerySelectorAll {
  querySelectorAll: Element["querySelectorAll"];
}

export interface AnimationScope<T extends WithQuerySelectorAll = WithQuerySelectorAll> {
  readonly current: T;
}

export interface SelectorCache {
  [key: string]: NodeListOf<Element>;
}

export interface ClassNames {
  word?: string;
  line?: string;
  char?: string;
}

export interface SplitTextOptions {
  classNames?: ClassNames;
  inline?: boolean;
}

export interface SplitResult {
  chars: HTMLElement[];
  words: HTMLElement[];
  lines: HTMLElement[];
}

export type SplitCleanup =
  | void
  | (() => void)
  | { stop(): void }
  | { kill(): void }
  | { cancel(): void };

export type OnSplit = (result: SplitResult) => SplitCleanup;
