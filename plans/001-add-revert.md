# Plan 001: `splitText` returns a `revert()` that restores the original DOM exactly

> **Executor instructions**: Follow this plan step by step. Run every
> verification command and confirm the expected result before moving to the
> next step. If anything in the "STOP conditions" section occurs, stop and
> report — do not improvise. When done, update the status row for this plan
> in `plans/README.md`.
>
> **Drift check (run first)**: `git diff --stat c31306f..HEAD -- src/ tests/ README.md`
> If any in-scope file changed since this plan was written, compare the
> "Current state" excerpts against the live code before proceeding; on a
> mismatch, treat it as a STOP condition.

## Status

- **Priority**: P1
- **Effort**: S
- **Risk**: LOW
- **Depends on**: none
- **Category**: direction (Motion `splitText` parity)
- **Planned at**: commit `c31306f`, 2026-12-07

## Why this matters

`@kojodesign/split-text` is being extended to cover every use case of Motion's
`splitText` (https://motion.dev/docs/split-text). Motion's returns a `revert()`
function that puts the original nodes back. This library has no way to undo a
split: calling `splitText` twice on the same element re-splits already-split
spans, and the original `aria-label` is permanently overwritten. `revert()` is
also the foundation for re-splitting on resize (plan 005), which must revert
before splitting again.

## Current state

- `src/index.ts` — public entry; `splitText(elementOrSelector, options)` resolves the element and calls `splitter`.
- `src/splitter.ts` — does all the work; reads `textContent`, builds spans, replaces the element's content.
- `src/types.ts` — option types.
- `src/utils.ts` — `resolveElements`, `createSpan`.
- `tests/split-text.test.ts`, `tests/split-text.e2e.test.ts` — `bun:test` suites, DOM provided by happy-dom (`happydom.ts`, preloaded via `bunfig.toml`).

`src/splitter.ts:16-18` overwrites the element's label with no record of the old one:

```ts
const text = element?.textContent || "";

element.setAttribute("aria-label", text);
```

`src/splitter.ts:126-130` replaces content and returns:

```ts
// Replace content with the final structure
element.textContent = "";
element.appendChild(finalFragment);

return splitElements;
```

`splitElements` is `{ chars: HTMLElement[], words: HTMLElement[], lines: HTMLElement[] }`.

Conventions: TypeScript, ESM, double quotes, 2-space indent, formatted by
`vp check` (oxfmt). No comments that restate code. Tests use
`describe`/`it`/`expect` from `bun:test` with a `container` created in
`beforeEach` — model new tests on `tests/split-text.test.ts:1-33`.

## Commands you will need

| Purpose                   | Command                         | Expected on success       |
| ------------------------- | ------------------------------- | ------------------------- |
| Install                   | `vp install`                    | exit 0                    |
| Format + lint + typecheck | `vp check`                      | two `pass:` lines, exit 0 |
| Tests                     | `vp run test` (runs `bun test`) | `0 fail`                  |
| Build                     | `vp run build`                  | exit 0, `dist/` produced  |

Do NOT use `vp test` — it runs Vitest, but the suites import `bun:test`.

## Scope

**In scope**:

- `src/splitter.ts`
- `tests/split-text.test.ts`
- `README.md` (document `revert`)

**Out of scope**:

- `src/utils.ts` `resolveElements` — unrelated.
- Any change to how text is tokenized or lines are detected (plans 002/003).
- Adding resize handling (plan 005).

## Git workflow

- Branch: `advisor/001-add-revert`
- Conventional commits matching history, e.g. `feat(*): add revert to splitText result`.
- Do not push or open a PR unless instructed.

## Steps

### Step 1: Capture original state and return `revert`

In `splitter`, before any mutation (before line 18):

```ts
const originalNodes = Array.from(element.childNodes);
const originalAriaLabel = element.getAttribute("aria-label");
```

Keep the original nodes _as objects_ (not `innerHTML`, not clones) so event
listeners and node identity survive a revert. Since the current splitter only
reads `textContent` and then sets `element.textContent = ""`, the original
nodes are detached but still alive in `originalNodes`.

Return `{ ...splitElements, revert }` where:

```ts
const revert = () => {
  element.replaceChildren(...originalNodes);
  if (originalAriaLabel === null) element.removeAttribute("aria-label");
  else element.setAttribute("aria-label", originalAriaLabel);
};
```

**Verify**: `vp check` → pass; `vp run test` → `0 fail` (48 existing tests still pass).

### Step 2: Tests

Add a `describe("revert", ...)` block to `tests/split-text.test.ts` with:

1. After `splitText` then `revert()`, `container.innerHTML` equals the innerHTML captured before splitting (use `"<strong>Bold</strong> and <em>italic</em> text"`).
2. Node identity: grab `const strong = container.querySelector("strong")` before splitting; after `revert()`, `container.querySelector("strong") === strong`.
3. `aria-label` restored: element with `aria-label="Original"` → after revert, attribute is `"Original"`; element with no label → after revert, `hasAttribute("aria-label")` is `false`.
4. Split → revert → split again yields the same word count as the first split.

**Verify**: `vp run test` → `0 fail`, 52 tests.

### Step 3: README

Under "Usage", add a "Reverting" subsection: `const { chars, revert } = splitText("h1"); revert();` — one sentence: restores the original nodes and attributes.

**Verify**: `vp check` → pass.

## Done criteria

- [ ] `vp check` exits 0
- [ ] `vp run test` → `0 fail`, ≥ 4 new tests under `describe("revert"`
- [ ] `grep -n "revert" src/splitter.ts README.md` returns matches in both
- [ ] `git status` shows only in-scope files modified (plus `plans/README.md`)

## STOP conditions

- `src/splitter.ts` no longer matches the excerpts (drift).
- happy-dom's `replaceChildren` is missing or behaves differently from the DOM spec (identity test fails for reasons other than your code).

## Maintenance notes

- Every future plan that mutates the element (markup preservation, gradient
  styles, a11y attributes) must extend `revert` to undo its own mutation.
  Reviewers: check that each new mutation has a matching restore.
- Plan 003 changes the splitter to split _clones_ of the original nodes; it
  keeps using `originalNodes` for revert.
