# Plan 005: `splitText(target, onSplit)` re-splits on resize and font load, with cleanup between splits

> **Executor instructions**: Follow this plan step by step. Run every
> verification command and confirm the expected result before moving to the
> next step. If anything in the "STOP conditions" section occurs, stop and
> report — do not improvise. When done, update the status row for this plan
> in `plans/README.md`.
>
> **Drift check (run first)**: `git diff --stat c31306f..HEAD -- src/ tests/ README.md`
> Plan 001 must have landed (`grep -n revert src/splitter.ts` non-empty);
> otherwise STOP.

## Status

- **Priority**: P1
- **Effort**: M
- **Risk**: MED (observer loops, leaks)
- **Depends on**: plans/001-add-revert.md (works on top of 002–004 too; land after them if they're in flight to avoid conflicts in `src/index.ts`)
- **Category**: direction (Motion parity)
- **Planned at**: commit `c31306f`, 2026-12-07

## Why this matters

Line splits are only correct for the width and font they were measured at.
Motion's `splitText(el, ({ chars, words, lines }) => { ... })` re-splits when
the container width changes or a web font loads, calls the callback with the
new elements each time, and before each re-split runs whatever cleanup the
previous callback returned (a function, or the returned animation is
stopped). Today users of this library must wire `ResizeObserver` and
`document.fonts` themselves, and must undo the split manually.

This plan is library-agnostic: it does not integrate with Motion's
`scopeMotion`. Cleanup is driven by the callback's return value.

## Current state

`src/index.ts` (after plan 001):

```ts
export function splitText(
  elementOrSelector: HTMLElement | string,
  { splitBy, classNames = {}, inline }: SplitTextOptions = {},
) {
  const [element] = resolveElements(elementOrSelector);
  if (!element) {
    throw new Error("Element not found");
  }
  return splitter(element, { splitBy, classNames, inline });
}
```

`splitter` returns `{ chars, words, lines, revert }`.

happy-dom (test DOM) provides `ResizeObserver` but never fires it and has no
`document.fonts`; tests must install fakes on `globalThis`/`document`.

## Commands you will need

| Purpose                   | Command        | Expected on success       |
| ------------------------- | -------------- | ------------------------- |
| Format + lint + typecheck | `vp check`     | two `pass:` lines, exit 0 |
| Tests                     | `vp run test`  | `0 fail`                  |
| Build                     | `vp run build` | exit 0                    |

## Scope

**In scope**: `src/index.ts`, `src/types.ts`, `tests/resplit.test.ts` (create), `README.md`.

**Out of scope**: `src/splitter.ts` (call it, don't change it); Motion/GSAP imports or peer deps; continuing an animation's elapsed time across splits (deferred — see maintenance notes).

## Git workflow

- Branch: `advisor/005-resplit-on-resize`; commit e.g. `feat(*): re-split on resize and font load via onSplit callback`.

## Steps

### Step 1: Types

In `src/types.ts`:

```ts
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
```

### Step 2: Overloads in `src/index.ts`

Support all three call shapes:

```ts
splitText(target, options?)
splitText(target, onSplit)
splitText(target, options, onSplit)
```

Detect with `typeof second === "function"`. Return type in all cases: `SplitResult & { revert(): void }`.

Without `onSplit`: behaviour unchanged (return `splitter(...)`).

With `onSplit`:

```ts
const result = { chars: [], words: [], lines: [], revert } as SplitResult & { revert(): void };
let current: ReturnType<typeof splitter>;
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
```

- Initial: `split()`, then record `lastSize` = the element's inline size (`getBoundingClientRect().width`, or `.height` when `getComputedStyle(element).writingMode` starts with `vertical`/`sideways`).
- `new ResizeObserver((entries) => { ... })` observing `element`: read `entries[0].contentBoxSize?.[0]?.inlineSize ?? entries[0].contentRect.width`; if it equals `lastSize`, return (this ignores the initial observation and height-only changes caused by the split itself — that is what prevents an infinite loop). Otherwise store it and schedule `split` with `cancelAnimationFrame(frame); frame = requestAnimationFrame(split)`.
- Fonts: `document.fonts?.addEventListener("loadingdone", onFonts)` where `onFonts` schedules `split` the same way.
- `revert()`: `cancelAnimationFrame(frame)`, `observer.disconnect()`, `document.fonts?.removeEventListener("loadingdone", onFonts)`, `runCleanup()`, `current.revert()`.

The returned object is the same `result` instance each time; its `chars`/`words`/`lines` are reassigned after every split. Document that callers should read them inside `onSplit`.

**Verify**: `vp check` → pass; `vp run test` → `0 fail`.

### Step 3: Tests in `tests/resplit.test.ts`

Install a fake `ResizeObserver` on `globalThis` in `beforeEach` that records its callback and exposes `fire(inlineSize)`; restore the original in `afterEach`. Stub `requestAnimationFrame` to run synchronously (`(cb) => { cb(0); return 1; }`) and restore it after. Fake `document.fonts` as an `EventTarget` assigned via `Object.defineProperty(document, "fonts", { value: new EventTarget(), configurable: true })`; delete it in `afterEach`.

Cases:

1. `onSplit` called once initially with non-empty `words`.
2. `fire(sameSize)` → not called again; `fire(otherSize)` → called a second time.
3. Cleanup function returned from the first call runs exactly once before the second call.
4. Returning `{ stop }` → `stop` called on re-split; same for `{ kill }` and `{ cancel }` (one test each or a table-driven test).
5. `document.fonts.dispatchEvent(new Event("loadingdone"))` → re-split.
6. `revert()` → cleanup runs, original `innerHTML` restored, later `fire(newSize)` does not call `onSplit`.
7. After a re-split, the container has exactly one set of `.split-line` children (no nesting of old spans) and `result.words` contains elements attached to the document.
8. `splitText(el, { classNames: { word: "w" } }, onSplit)` → words have class `w`.

**Verify**: `vp run test` → `0 fail`.

### Step 4: README

Add "Handle resize & font loading" with the Motion-style example:

```js
splitText("h1", ({ words }) =>
  animate(words, { opacity: [0, 1], y: [10, 0] }, { delay: stagger(0.05) }),
);
```

and an example returning a cleanup function for event listeners. Note that `revert()` stops observing.

Add a "Using with Motion" subsection containing this recipe verbatim (it gives Motion's own behaviour — scoped cleanup of gestures/listeners and resuming the animation's elapsed time — without this library depending on Motion):

```js
import { splitText } from "@kojodesign/split-text";
import { animate, hover, scopeMotion, stagger } from "motion";

function withMotion(setup) {
  let time = 0;
  return (result) => {
    let animation;
    const scope = scopeMotion(() => {
      animation = setup(result);
      if (animation) animation.time = time;
    });
    return () => {
      if (animation) time = animation.time;
      scope.stop();
    };
  };
}

splitText(
  "h1",
  withMotion(({ words }) => {
    hover(words, (word) => {
      animate(word, { scale: 1.1 });
      return () => animate(word, { scale: 1 });
    });
    return animate(words, { opacity: [0, 1], y: [10, 0] }, { delay: stagger(0.05) });
  }),
);
```

Do not add `motion` to `package.json` for this; it's documentation only.

## Done criteria

- [ ] `vp check` exits 0; `vp run test` → `0 fail`, ≥ 8 new tests
- [ ] `grep -n "ResizeObserver" src/index.ts` non-empty
- [ ] `vp run build` exits 0 and `dist/index.d.ts` contains `OnSplit`
- [ ] `git status` shows only in-scope files

## STOP conditions

- Plan 001 not landed.
- The ResizeObserver test shows `onSplit` firing repeatedly without a size change (loop) and the `lastSize` guard doesn't fix it.
- You find yourself needing to modify `src/splitter.ts`.

## Maintenance notes

- Deferred: Motion continues the returned animation from the same elapsed `time` after a re-split. A generic version would copy `time`/`currentTime` from the old return value to the new one; add only if users ask — it's library-specific.
- Deferred: Motion's `scopeMotion` auto-cleanup of gestures; with this library users return a cleanup function instead.
- `src/index.ts` exports must include the new types (`SplitResult`, `OnSplit`) — check `dist/index.d.ts`.
