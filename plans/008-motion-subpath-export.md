# Plan 008: Ship an opt-in `@kojodesign/split-text/motion` entry with Motion's scoped cleanup and time-resume built in

> **Executor instructions**: Follow this plan step by step. Run every
> verification command and confirm the expected result before moving to the
> next step. If anything in the "STOP conditions" section occurs, stop and
> report — do not improvise. When done, update the status row for this plan
> in `plans/README.md`.
>
> **Drift check (run first)**: `git diff --stat c31306f..HEAD -- src/ tests/ package.json vite.config.ts README.md`
> Plan 005 must have landed: `src/index.ts` accepts an `onSplit` callback and
> `src/types.ts` exports `SplitResult`, `SplitCleanup`, `OnSplit`. If not, STOP.

## Status

- **Priority**: P2
- **Effort**: M
- **Risk**: MED (packaging: exports map, optional peer dep, multi-entry build)
- **Depends on**: plans/005-resplit-on-resize.md
- **Category**: direction (Motion integration)
- **Planned at**: commit `c31306f`, 2026-12-07

## Why this matters

With plan 005, users re-split on resize via `splitText(el, onSplit)`, and
the callback's return value is cleaned up before each re-split. Motion users
want what Motion's own `splitText` does automatically: everything started in
the callback (animations, `hover`, `press`, `inView`, `scroll`) is stopped
before the next split, and the returned animation resumes at the same elapsed
`time`, so a resize doesn't replay an entrance animation. Today that needs a
hand-written wrapper around Motion's `scopeMotion`.

This plan ships that wrapper as a **separate subpath entry** that imports
`motion`, with `motion` as an **optional peer dependency**. The main entry
(`@kojodesign/split-text`) stays dependency-free and never references Motion.
Users who don't import `/motion` never resolve it. Runtime detection
(`try { await import("motion") }` in the main entry) is rejected: bundlers
try to resolve the specifier at build time and fail when it's absent, and it
would make `splitText` async.

## Current state

- `src/index.ts` — main entry; after plan 005 has overloads `splitText(target, options?)`, `splitText(target, onSplit)`, `splitText(target, options, onSplit)`, returning `SplitResult & { revert(): void }`.
- `src/types.ts` — exports `SplitResult`, `SplitCleanup`, `OnSplit`, `SplitTextOptions`.
- `vite.config.ts:17-25` — build config:

```ts
  pack: {
    entry: ["src/index.ts"],
    format: ["esm", "cjs", "iife"],
    dts: true,
    outputOptions: {
      name: "SplitText",
    },
    fixedExtension: false,
  },
```

`vp pack` is tsdown underneath (`node_modules/vite-plus/docs/config/pack.md`: "reads tsdown settings from the `pack` block … See tsdown's configuration"). tsdown treats `peerDependencies` as external by default.

- `package.json` `exports` today:

```json
  "exports": {
    ".": {
      "types": "./dist/index.d.ts",
      "require": "./dist/index.cjs",
      "import": "./dist/index.js"
    }
  },
```

and `"peerDependencies": { "typescript": "^7.0.2" }` (pre-existing; leave it alone in this plan — see Maintenance notes).

Motion's `scopeMotion` (free, `import { scopeMotion } from "motion"`, docs https://motion.dev/docs/scope-motion):

- `scopeMotion(root?, setup, options?)` runs `setup` immediately and collects `animate`, `hover`, `press`, `inView`, `scroll`, `drag`, `delay`… started in it, including in their callbacks.
- `setup` may return a cleanup function; it runs when the scope stops.
- `scope.stop()` stops everything, leaves styles. `scope.run(fn)` runs `fn` inside the scope.
- A scope created inside another scope belongs to it; stopping/cancelling the outer one cancels the inner.
- Passing a root element makes selectors inside `setup` resolve within it.

Motion's animation controls (returned by `animate`) expose a read/write `time` (seconds).

## Commands you will need

| Purpose                   | Command            | Expected on success                   |
| ------------------------- | ------------------ | ------------------------------------- |
| Install                   | `vp install`       | exit 0                                |
| Add dev dep               | `vp add -D motion` | exit 0, `motion` in `devDependencies` |
| Format + lint + typecheck | `vp check`         | two `pass:` lines, exit 0             |
| Tests                     | `vp run test`      | `0 fail`                              |
| Build                     | `vp run build`     | exit 0                                |

## Scope

**In scope**: `src/motion.ts` (create), `tests/motion.test.ts` (create), `package.json`, `vite.config.ts`, `README.md`.

**Out of scope**:

- `src/index.ts`, `src/splitter.ts` — the subpath composes the public API; it must not need core changes.
- Adding `motion` to `dependencies` (must stay an optional peer + dev dep).
- An IIFE build of the `/motion` entry (script-tag users can use the recipe in the README with the global `Motion` object).
- The `typescript` peer dependency.

## Git workflow

- Branch: `advisor/008-motion-subpath`; commit e.g. `feat(motion): add @kojodesign/split-text/motion entry`.

## Steps

### Step 1: Dependencies

1. `vp add -D motion`.
2. Find the first `motion` version that exports `scopeMotion`: check https://github.com/motiondivision/motion/blob/main/CHANGELOG.md for the entry introducing `scopeMotion`. Use `^<that version>` as the peer range (if it's a minor within the current major, e.g. `^15.x.0`). If the changelog doesn't say, STOP and report.
3. In `package.json` add `"motion": "<range>"` to `peerDependencies` and:

```json
  "peerDependenciesMeta": {
    "motion": { "optional": true }
  },
```

**Verify**: `vp install` → exit 0; `vp check` → pass.

### Step 2: `src/motion.ts`

Exports a `splitText` with **the same three overloads and return type** as `src/index.ts` (import the types from `./types`; re-export everything else from `./index` except `splitText` so `/motion` is a drop-in replacement):

```ts
import { scopeMotion } from "motion";

import { splitText as baseSplitText } from "./index";
```

Behaviour:

- Without a callback: delegate to `baseSplitText` unchanged.
- With `onSplit`:
  1. Resolve the element exactly once with the same `resolveElements` helper the core uses (`./utils`), throwing `"Element not found"` like the core.
  2. Create an **owner scope** at call time: `const owner = scopeMotion(() => () => handle?.revert())`. Because it's created synchronously during the user's call, if the user is inside their own `scopeMotion`, `owner` is nested in it — so stopping the user's scope reverts the split (Motion parity). Guard against recursion with a `reverting` boolean in `revert`.
  3. Keep `let time = 0`. Wrap the user's callback:

```ts
const wrapped = (result) =>
  owner.run(() => {
    let animation;
    const scope = scopeMotion(element, () => {
      const ret = onSplit(result);
      if (typeof ret === "function") return ret;
      if (ret && typeof ret === "object" && "time" in ret) {
        animation = ret;
        animation.time = time;
      }
    });
    return () => {
      if (animation) time = animation.time;
      scope.stop();
    };
  });
```

     Rooting each scope at `element` makes selectors in the callback resolve inside the split element (Motion parity). The returned function is plan 005's cleanup, run before every re-split and on `revert`.

4. `const handle = baseSplitText(element, options, wrapped)`. Return an object whose `chars`/`words`/`lines` are `handle`'s (same live object is fine — return `handle` itself after replacing its `revert` with one that sets `reverting`, calls the original `handle.revert()`, then `owner.stop()`).

Type `onSplit` in this file as returning `SplitCleanup | { time: number; stop(): void }` so returning a Motion animation type-checks.

**Verify**: `vp check` → pass.

### Step 3: Build and exports

1. Make `pack` build two configurations: the existing one unchanged (`src/index.ts`, esm/cjs/iife, `name: "SplitText"`), and a second with `entry: ["src/motion.ts"]`, `format: ["esm", "cjs"]`, `dts: true`, `fixedExtension: false`. tsdown accepts an array of configs; try `pack: [configA, configB]`. If `vp check` reports a type error on an array, STOP and report (don't hack around it).
2. Add to `package.json` `exports`:

```json
    "./motion": {
      "types": "./dist/motion.d.ts",
      "require": "./dist/motion.cjs",
      "import": "./dist/motion.js"
    }
```

**Verify**: `vp run build` → exit 0; `ls dist` shows `motion.js`, `motion.cjs`, `motion.d.ts` alongside the existing `index.*` files; `grep -c "from \"motion\"\|require(\"motion\")" dist/motion.js dist/motion.cjs` → ≥ 1 each (Motion is external, not bundled); `grep -l "scopeMotion" dist/index.*` → no matches.

### Step 4: Tests in `tests/motion.test.ts`

Use `mock.module("motion", () => ({ scopeMotion: fakeScopeMotion }))` from `bun:test`, declared **before** importing `../src/motion`. `fakeScopeMotion(rootOrSetup, maybeSetup)` records calls, runs setup, stores its returned cleanup, and returns `{ stop: mock(() => cleanup?.()), run: (fn) => fn() }`. Reuse plan 005's fake `ResizeObserver` and synchronous `requestAnimationFrame` setup (copy from `tests/resplit.test.ts`).

Cases:

1. No callback → behaves like core (`words.length` correct, no `scopeMotion` calls).
2. Callback returns `{ time: 0, stop() {} }`; set `animation.time = 0.7` inside the test, trigger a resize → the second returned animation object has `time === 0.7` set by the wrapper.
3. On re-split, the first per-split scope's `stop` was called once.
4. Per-split scope received the split element as its root argument.
5. Callback returning a function → that function runs on re-split.
6. `revert()` → per-split scope stopped, owner scope stopped, original `innerHTML` restored, no infinite recursion.
7. Owner scope's cleanup (simulate the user's outer scope stopping by calling the stored owner cleanup) → the split is reverted.

**Verify**: `vp run test` → `0 fail`; `vp check` → pass.

### Step 5: README

Add "Using with Motion": `import { splitText } from "@kojodesign/split-text/motion"`, the resize example returning `animate(...)`, a `hover` example with no cleanup, a note that `motion` must be installed, and that the main entry stays dependency-free. If plan 005 added a hand-written `withMotion` recipe, keep it under a "Without the /motion entry" subheading for IIFE/script-tag users.

## Done criteria

- [ ] `vp check` exits 0; `vp run test` → `0 fail`, `tests/motion.test.ts` has 7 passing tests
- [ ] `vp run build` exits 0; `dist/motion.{js,cjs,d.ts}` exist; `dist/index.*` contain no `motion` import
- [ ] `package.json`: `motion` in `peerDependencies` + `peerDependenciesMeta.motion.optional === true` + `devDependencies`; not in `dependencies`
- [ ] `git status` shows only in-scope files (plus lockfile)

## STOP conditions

- Plan 005 not landed.
- The `scopeMotion` introduction version can't be determined (Step 1.2).
- `vp pack` doesn't accept multiple configs and a single multi-entry config can't keep IIFE for `index` only.
- `dist/motion.*` bundles Motion's code instead of importing it (externalisation failed).
- Implementing the wrapper requires changing `src/index.ts` or `src/splitter.ts`.

## Maintenance notes

- Motion's own `splitText` semantics may evolve; this entry mirrors them as of https://motion.dev/docs/split-text on 2026-12-07 (scoped cleanup, time resume, outer-scope revert). Re-check on Motion majors and widen the peer range deliberately.
- Pre-existing oddity, not touched here: `peerDependencies.typescript: "^7.0.2"` forces consumers to have TypeScript 7 while `devDependencies.typescript` is `^6`. A runtime DOM library normally has no TypeScript peer. Worth a separate look.
- Reviewer: confirm `dist/index.iife.js` didn't change size meaningfully (Motion must not leak into the main bundle).
