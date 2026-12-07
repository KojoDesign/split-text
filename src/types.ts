import type { AnimationPlaybackControls } from "motion";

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

export type SplitCleanup = void | (() => void) | AnimationPlaybackControls;

export type SplitHandle = SplitResult & { revert(): void };

export type OnSplit = (result: SplitResult) => SplitCleanup;
