import type { AnimationPlaybackControls } from "motion";

export interface SplitTextOptions {
  charClass?: string;
  wordClass?: string;
  lineClass?: string;
}

export interface SplitResult {
  chars: HTMLElement[];
  words: HTMLElement[];
  lines: HTMLElement[];
}

export type SplitCleanup = void | (() => void) | AnimationPlaybackControls;

export type SplitHandle = SplitResult & { revert(): void };

export type OnSplit = (result: SplitResult) => SplitCleanup;
