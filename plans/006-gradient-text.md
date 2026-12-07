# Plan 006: Keep `background-clip: text` gradients continuous across split characters

> **Executor instructions**: Follow this plan step by step. Run every
> verification command and confirm the expected result before moving to the
> next step. If anything in the "STOP conditions" section occurs, stop and
> report — do not improvise. When done, update the status row for this plan
> in `plans/README.md`.
>
> **Drift check (run first)**: `git diff --stat c31306f..HEAD -- src/ tests/ README.md`
> Plan 003 must have landed (`grep -n extractContents src/splitter.ts` non-empty); otherwise STOP.

## Status

- **Priority**: P3
- **Effort**: S
- **Risk**: LOW
- **Depends on**: plans/003-preserve-markup-and-lines.md, plans/007-preserve-kerning.md (slices must be measured after kerning margins are applied)
- **Category**: direction (Motion parity)
- **Planned at**: commit `c31306f`, 2026-12-07

## Why this matters

Text styled with `background-clip: text` (gradient text) disappears or
smears once its characters are transformed, because the gradient is painted
by the parent. Motion's `splitText` gives each character its own slice of the
background so the gradient stays continuous while characters move. Because
plan 005 re-runs the splitter on resize, the slices are recomputed for free.

## Current state

After plan 003, `splitter` ends with line spans in the element and returns
`{ chars, words, lines, revert }`. Words in joining scripts (Arabic, Indic)
have no char spans (plan 002) — the word span holds the text directly.
Tests use the layout stub in `tests/layout-stub.ts` (plan 003).

## Commands you will need

| Purpose                   | Command       | Expected on success       |
| ------------------------- | ------------- | ------------------------- |
| Format + lint + typecheck | `vp check`    | two `pass:` lines, exit 0 |
| Tests                     | `vp run test` | `0 fail`                  |

## Scope

**In scope**: `src/splitter.ts`, `tests/gradient.test.ts` (create), `README.md`.
**Out of scope**: any other styling of spans; animating anything.

## Git workflow

- Branch: `advisor/006-gradient-text`; commit e.g. `feat(*): preserve background-clip text gradients`.

## Steps

### Step 1: Slice the background

At the end of `splitter`, before returning, and **after** the kerning-correction step from plan 007 (search for `marginInlineStart`; if it's absent, STOP — plan 007 hasn't landed):

```ts
const style = getComputedStyle(element);
const clip = style.backgroundClip || style.getPropertyValue("-webkit-background-clip");
if (clip === "text" && style.backgroundImage !== "none") { ... }
```

Inside:

- `const box = element.getBoundingClientRect()`.
- Targets: every char span, plus every word span with no `.${charClass}` child.
- For each target `t` with rect `r`:
  - `t.style.backgroundImage = style.backgroundImage`
  - `t.style.backgroundSize = \`${box.width}px ${box.height}px\``
  - `t.style.backgroundPosition = \`${box.left - r.left}px ${box.top - r.top}px\``
  - `t.style.backgroundRepeat = "no-repeat"`
  - `t.style.backgroundClip = "text"` and `t.style.setProperty("-webkit-background-clip", "text")`
  - `t.style.color = "transparent"`
- Save `const originalBackgroundImage = element.style.backgroundImage` and set `element.style.backgroundImage = "none"` so the parent doesn't paint a second copy.
- Extend `revert` to restore `element.style.backgroundImage = originalBackgroundImage` (char spans vanish with the revert anyway).

**Verify**: `vp check` → pass; `vp run test` → `0 fail`.

### Step 2: Tests in `tests/gradient.test.ts`

Using `stubLines` plus a stub making `getBoundingClientRect` of `.split-char` return `left = index * 10` (extend the stub or add a local one), and the container styled `background-image: linear-gradient(red, blue); background-clip: text`:

1. Each char's `style.backgroundPosition` x component equals `-(index * 10)px` relative to the container's left.
2. Container's inline `background-image` is `none` after split, original value after `revert()`.
3. Container without `background-clip: text` → chars have no inline `background-image`.

STOP if happy-dom's `getComputedStyle` does not reflect inline `background-clip: text` — report instead of mocking `getComputedStyle` wholesale.

**Verify**: `vp run test` → `0 fail`.

### Step 3: README

Short "Gradient text" note: works automatically when the element uses `background-clip: text`.

## Done criteria

- [ ] `vp check` exits 0; `vp run test` → `0 fail`, 3 new tests
- [ ] `git status` shows only in-scope files

## STOP conditions

- Plan 003 not landed; happy-dom limitation above.

## Maintenance notes

- Gradients set on an ancestor (not the split element) aren't detected; documented limitation.
- Manual check in a real browser: animate `chars` with `y` and confirm the gradient doesn't jump.
