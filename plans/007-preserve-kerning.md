# Plan 007: Split characters stay exactly where the browser rendered them (kerning preserved)

> **Executor instructions**: Follow this plan step by step. Run every
> verification command and confirm the expected result before moving to the
> next step. If anything in the "STOP conditions" section occurs, stop and
> report — do not improvise. When done, update the status row for this plan
> in `plans/README.md`.
>
> **Drift check (run first)**: `git diff --stat c31306f..HEAD -- src/ tests/ README.md`
> Plans 001–003 must have landed: `src/splitter.ts` contains `revert`,
> `extractContents` and a `TreeWalker` over text nodes; `src/tokenize.ts`
> exports `splitWords` and `splitChars`; `tests/layout-stub.ts` exists.
> If not, STOP.

## Status

- **Priority**: P2
- **Effort**: M
- **Risk**: MED (layout reads on every split; visual regressions if the math is off)
- **Depends on**: plans/003-preserve-markup-and-lines.md
- **Category**: direction (Motion parity)
- **Planned at**: commit `c31306f`, 2026-12-07

## Why this matters

Each character is wrapped in an `inline-block` span. Browsers do not kern
across `inline-block` boundaries, so pairs like "AV", "To", "Ty" drift apart
after splitting and the text visibly shifts the moment `splitText` runs.
Motion's `splitText` guarantees "each character stays exactly where the
browser rendered it". The fix: measure where the browser placed every
grapheme **before** splitting (that layout is ground truth — it includes
kerning, `letter-spacing`, `font-feature-settings`, variable-font axes), measure
the char spans **after** splitting, and apply the difference as an inline-start
margin on each char.

Why not canvas `measureText` or the `@chenglou/pretext` library: both measure
with a canvas `font` shorthand, which cannot express `font-feature-settings`,
`font-variation-settings` or `font-kerning`, and pretext's own docs say its
segment widths "are not enough to position individual characters". Both also
throw in happy-dom (no canvas), and pretext would be the package's first
runtime dependency (README advertises "Zero dependencies"). Reading the real
DOM layout is more accurate and adds no dependency.

## Current state

After plan 003, `splitter` (in `src/splitter.ts`):

1. Replaces the element's children with deep clones of `originalNodes`.
2. Collects text nodes with a `TreeWalker`, and for each one calls `splitWords(node.data)` / `splitChars(word)` and replaces the node with word spans (containing char spans) and `" "` text nodes.
3. Measures word rects, groups lines, wraps them with `Range.extractContents()`, line spans `display: block`.
4. Plan 004 adds a11y attributes; plan 006 (if landed) slices gradient backgrounds using char rects.

Words for joining scripts (Arabic, Indic) have **no** char spans — nothing to correct there.

`tests/layout-stub.ts` exports `stubLines(wordsPerLine, axis)` which patches `HTMLElement.prototype.getBoundingClientRect` and returns `restore()`.

## Commands you will need

| Purpose                   | Command        | Expected on success       |
| ------------------------- | -------------- | ------------------------- |
| Format + lint + typecheck | `vp check`     | two `pass:` lines, exit 0 |
| Tests                     | `vp run test`  | `0 fail`                  |
| Build                     | `vp run build` | exit 0                    |

## Scope

**In scope**: `src/splitter.ts`, `tests/kerning.test.ts` (create), `README.md`.

**Out of scope**:

- Adding any dependency (no pretext, no canvas measurement).
- An option to disable correction — not requested; add later only on demand.
- Vertical writing modes: skip correction when the element's `writing-mode` starts with `vertical` or `sideways` (lines are still split; only margins are skipped).
- Ligatures (e.g. "fi"): splitting necessarily breaks them; correction keeps the _positions_, which is the goal.

## Git workflow

- Branch: `advisor/007-preserve-kerning`; commit e.g. `feat(*): preserve kerning between split characters`.

## Steps

### Step 1: Record original grapheme positions before mutating

In `splitter`, after cloning children into the element (step 1 of plan 003's flow) and **before** any text node is replaced:

- For every text node collected by the TreeWalker, walk its words/graphemes **with offsets**. Since `splitWords`/`splitChars` return strings, track a cursor into `node.data`: for each word, `start = node.data.indexOf(word, cursor)`; for each grapheme inside it, its offset is `start + sum of previous grapheme lengths` (UTF-16 `.length`). Do not change `src/tokenize.ts`.
- For each grapheme of a word that will get char spans (`splitChars(word) !== null`), create one `Range` (`range.setStart(node, o); range.setEnd(node, o + g.length)`) and read `range.getBoundingClientRect()`. Store the inline-start edge: `rect.left` when `getComputedStyle(element).direction === "ltr"`, otherwise `-rect.right`.
- Keep the results in an array aligned with the global char order (the same order chars are pushed to `splitElements.chars`), plus a parallel array flagging "first grapheme of its word".

Do **all** of these reads before the first DOM write, so the browser lays out once.

### Step 2: Apply corrections after lines are wrapped

After line wrapping (and before plan 004's a11y step and plan 006's gradient step, if present — gradient slicing must see corrected positions):

1. Read every char span's `getBoundingClientRect()` into an array first (no writes in between). Use the same inline-start edge rule as Step 1.
2. Then write: for each char `i` that is **not** the first grapheme of its word:

   ```ts
   const correction = orig[i] - orig[i - 1] - (now[i] - now[i - 1]);
   if (Math.abs(correction) > 0.01) chars[i].style.marginInlineStart = `${correction}px`;
   ```

   Pairwise deltas are correct because each margin shifts every following char in the word by the same amount; the accumulated result places char `i` at `now[first] + (orig[i] - orig[first])`.

3. Skip entirely when the writing mode is vertical/sideways (see Scope).

Char spans are recreated on every split, so `revert()` and plan 005's re-split need no extra work. Confirm this by reading `revert` — it must not need changes.

**Verify**: `vp check` → pass; `vp run test` → `0 fail`.

### Step 3: Tests in `tests/kerning.test.ts`

happy-dom does no layout, so stub both measurements:

- Stub `Range.prototype.getBoundingClientRect` to return `{ left: ORIG[this.startOffset], right: ORIG[this.startOffset] + 8, top: 0, bottom: 16, width: 8, height: 16 }` with `ORIG = [0, 8, 18]` (the browser kerned "AV" by −2px).
- Stub `HTMLElement.prototype.getBoundingClientRect` so `.split-char` returns `left = Number(this.dataset.index) * 10` (unkerned inline-block placement), and `.split-word` returns `top: 0` (one line). Restore both stubs in `afterEach`.

Cases:

1. `"AVA"` → `chars[0].style.marginInlineStart === ""`, `chars[1]` is `"-2px"`, `chars[2]` is `""`.
2. `"AV AV"` → the first char of the second word has no margin (no correction across word boundaries); its second char is `"-2px"` (adjust the `ORIG` stub to key off offsets within each text node: `[0, 8, 18, 20, 28]`, and char lefts `[0,10, 30,40]` via a lookup table instead of `index * 10`).
3. Element with `style.writingMode = "vertical-rl"` → no char has an inline `margin-inline-start`.
4. Element with `direction: rtl` and mirrored stubs (use `right` edges) → correction has the same magnitude and sign convention (`"-2px"`).
5. Arabic word `"مرحبا"` → no chars, no errors.

If happy-dom's `Range` lacks `getBoundingClientRect` entirely (stub can't attach to the prototype), STOP and report.

**Verify**: `vp run test` → `0 fail`, 5 new tests.

### Step 4: README

Add one bullet to Features: "Respects kerning: characters stay where the browser rendered them". No API change to document.

## Done criteria

- [ ] `vp check` exits 0; `vp run test` → `0 fail`, `tests/kerning.test.ts` has 5 passing tests
- [ ] `grep -n "marginInlineStart" src/splitter.ts` non-empty
- [ ] `grep -rn "measureText\|pretext" src/` → no matches
- [ ] `package.json` `dependencies` unchanged (still none)
- [ ] `git status` shows only in-scope files

## STOP conditions

- Plans 001–003 not landed.
- Interleaving reads and writes appears unavoidable (would cause layout thrash on long text) — report the conflicting code instead.
- Grapheme offsets can't be recovered from `node.data` because the tokenizer normalises characters (e.g. `indexOf` returns −1).

## Maintenance notes

- Manual check before release, in Chrome, Safari and Firefox: split a heading set in a kerned display font ("AVATAR Today") and compare screenshots before/after `splitText` — glyphs should not move. Also try `letter-spacing: 0.1em` and `text-align: justify` (justification stretches spaces, not chars; word starts are uncorrected so this should hold).
- Cost: one Range rect per grapheme plus one rect per char per split, all batched — two layouts total. On plan 005's resize re-split this runs again; fine for headings/paragraphs, measure before using on very long documents.
- If animations set `margin` on chars, they'll override the correction — document if users hit it; `transform` animations are unaffected.
