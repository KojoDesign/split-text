# Plan 003: Split inside existing markup (links, `<em>`, `<br>`) and build lines from real layout, including vertical writing modes

> **Executor instructions**: Follow this plan step by step. Run every
> verification command and confirm the expected result before moving to the
> next step. If anything in the "STOP conditions" section occurs, stop and
> report — do not improvise. When done, update the status row for this plan
> in `plans/README.md`.
>
> **Drift check (run first)**: `git diff --stat c31306f..HEAD -- src/ tests/ README.md`
> Plans 001 and 002 are expected to have changed `src/splitter.ts` and added
> `src/tokenize.ts`. Confirm `revert` exists in `src/splitter.ts` and
> `splitWords`/`splitChars` are exported from `src/tokenize.ts`; if not, STOP.

## Status

- **Priority**: P1
- **Effort**: L
- **Risk**: HIGH (rewrites the core algorithm)
- **Depends on**: plans/001-add-revert.md, plans/002-intl-segmenter-tokenization.md
- **Category**: direction (Motion parity) + bug (README claims a feature that doesn't exist)
- **Planned at**: commit `c31306f`, 2026-12-07

## Why this matters

`README.md` advertises "Preserve HTML structure with recursive splitting", but
`src/splitter.ts` reads `element.textContent` and replaces everything:
`<a href>` links, `<strong>`, `<br>` are destroyed (see the e2e test
"should work with nested elements in container", which only asserts the word
count). Motion's `splitText` keeps links, `<br>` and inline elements in place.
Lines are also currently grouped by `offsetTop`, which is meaningless in
vertical writing modes (`writing-mode: vertical-rl`), and line wrappers are
`inline-block`, so two short lines separated by a `<br>` would flow back onto
one line. Finally, happy-dom does no layout, so every existing line test
asserts `lines.length >= 1` — line grouping is effectively untested.

## Current state

After plans 001/002, `src/splitter.ts`:

1. Captures `originalNodes` and `originalAriaLabel` (for `revert`).
2. Reads `const text = element.textContent`, sets `aria-label`.
3. Builds word spans (via `splitWords`) separated by `" "` text nodes, char spans (via `splitChars`) inside them, with global `data-index` counters.
4. Appends to the element, measures each word's `offsetTop`, groups by increasing top, wraps each group in a line span (`createSpan(lineClass, lineIndex, inline)`), replaces content.

`src/utils.ts:39-45`:

```ts
export function createSpan(className: string, index?: number, inline?: boolean) {
  const span = document.createElement("span");
  if (className) span.className = className;
  if (index !== undefined) span.dataset.index = index.toString();
  span.style.display = inline ? "inline" : "inline-block";
  return span;
}
```

Verified in happy-dom (this repo's test DOM): `Range.extractContents()` splits
partially-selected ancestors per spec — extracting from the start of
`<a href=x><span>a</span> <span>b</span></a>` to after the first span yields
`<a href="x"><span>a</span></a>` in the fragment and leaves
`<a href="x"> <span>b</span></a>` in place. This is the primitive used below.

## Commands you will need

| Purpose                   | Command        | Expected on success       |
| ------------------------- | -------------- | ------------------------- |
| Format + lint + typecheck | `vp check`     | two `pass:` lines, exit 0 |
| Tests                     | `vp run test`  | `0 fail`                  |
| Build                     | `vp run build` | exit 0                    |

## Scope

**In scope**:

- `src/splitter.ts`, `src/utils.ts` (only `createSpan` signature if needed)
- `tests/layout-stub.ts` (create), `tests/markup.test.ts` (create)
- existing test files: only to replace vacuous line assertions as described
- `README.md`

**Out of scope**:

- `src/tokenize.ts` — reuse it unchanged.
- Accessibility attributes beyond keeping today's behaviour (plan 004 owns a11y).
- Resize handling (plan 005), gradient text (plan 006).
- The custom `splitBy` delimiter path may keep operating per text node; do not redesign it.

## Git workflow

- Branch: `advisor/003-preserve-markup`
- Commit e.g. `feat(*): preserve inline markup and detect lines from layout`. Line wrappers changing from `inline-block` to `block` is a visible change — include a `BREAKING CHANGE:` footer unless `plans/README.md` says otherwise.

## Steps

### Step 1: Layout stub for tests

Create `tests/layout-stub.ts` exporting `stubLines(wordsPerLine: number, axis: "horizontal" | "vertical" = "horizontal")` that replaces `HTMLElement.prototype.getBoundingClientRect` with a function that, for elements whose `classList` contains `split-word`, reads `Number(this.dataset.index)` (global since plan 002), computes `line = Math.floor(index / wordsPerLine)`, and returns a `DOMRect`-like object with `top = line * 20, bottom = top + 16` (horizontal) or `right = 1000 - line * 20, left = right - 16` (vertical), other fields 0; for any other element returns the original implementation's result. Return a `restore()` function. Tests call `restore()` in `afterEach`.

**Verify**: `vp check` → pass.

### Step 2: Split text nodes in place (no more `textContent`)

Rewrite the word/char phase of `splitter`:

1. Replace the element's children with deep clones: `element.replaceChildren(...originalNodes.map((n) => n.cloneNode(true)))`. Splitting operates on the clones; `revert` keeps restoring `originalNodes`.
2. Collect text nodes with `document.createTreeWalker(element, NodeFilter.SHOW_TEXT)` into an array first (don't mutate while walking). Skip text nodes whose parent is `script`, `style`, `svg`, or anything inside an `svg`.
3. For each text node: `splitWords(node.data)`; build a fragment of word spans + `" "` text nodes, _preserving a leading and trailing single space_ if `node.data` starts/ends with whitespace (so `"<b>Bold</b> and"` keeps the gap between elements). Replace the text node with the fragment (`node.replaceWith(fragment)`). Whitespace-only text nodes become a single `" "` text node (or are left as-is).
4. Char spans and global index counters as in plan 002, in document order.
5. `<br>`, `<img>` and other elements are left untouched; inline elements (`a`, `em`, `strong`, `span`, `code`…) simply end up containing word spans.

A word split across element boundaries (`<b>Hel</b>lo`) becomes two word spans. Accept this; document it in the README.

**Verify**: `vp run test` → `0 fail` (existing tests only count words/chars).

### Step 3: Detect lines on the block axis

- `const vertical = getComputedStyle(element).writingMode.startsWith("vertical")` (also treat `sideways-*` as vertical).
- For each word span (document order) take `getBoundingClientRect()`. Horizontal: block position is `top`. Vertical: `vertical-rl` / `sideways-rl` lines advance right-to-left, so use `-right`; `vertical-lr` / `sideways-lr` use `left`.
- Start a new line when the word's block position exceeds the current line's by more than half the word's block size (`height` horizontally, `width` vertically). This tolerates sub-pixel and mixed-font-size baselines better than `top > currentTop`.
- Result: an array of lines, each `{ first: HTMLElement; last: HTMLElement }` (first and last word span).

### Step 4: Wrap lines with `Range.extractContents`

```ts
const range = document.createRange();
const lineSpans = lines.map(({ last }, i) => {
  range.setStart(element, 0);
  range.setEndAfter(endOfLine(last, isLastLine));
  const lineSpan = createLineSpan(lineClass, i, inline);
  lineSpan.append(range.extractContents());
  return lineSpan;
});
element.prepend(...lineSpans);
```

- Extracting from the element's start each time works because the previous line's content has already been removed.
- `endOfLine(last)`: the last word span, extended to include an immediately following whitespace text node and an immediately following `<br>` (siblings, or the next node after climbing out of `last`'s inline ancestors). For the final line, set the end to `element.childNodes.length` instead (`range.setEnd(element, element.childNodes.length)`), so trailing nodes are kept.
- `extractContents` clones partially-selected ancestors (e.g. an `<a>` spanning two lines becomes two `<a>` elements, one per line). Remove the `id` attribute from every clone after the first occurrence of each id in the element (query `[id]` within each line span and track seen ids) to avoid duplicate ids.
- Line spans: `display: block` unless `inline: true` (then `inline`). Add a `createSpan` display parameter or set `style.display` after creation — do not change word/char display.
- Lines still carry `data-index` and the line class.

**Verify**: `vp run test` → `0 fail`.

### Step 5: Tests in `tests/markup.test.ts`

Use `stubLines` and the container pattern from `tests/split-text.test.ts:5-20`.

1. `"<a href=\"/x\">Hello there</a> friend"` → 3 words; `container.querySelectorAll("a").length === 1` with `stubLines(10)`; the `a` contains 2 `.split-word`.
2. Same markup with `stubLines(1)` → 3 lines; 2 `a` elements, each inside a different `.split-line`, both with `href="/x"`.
3. `"One<br>Two"` with `stubLines(1)` → 2 lines; the `<br>` is in line 0; `lines[0].style.display === "block"`.
4. `<em id="k">a b c</em>` with `stubLines(1)` → exactly one element with `id="k"` in the container.
5. `stubLines(2)` on `"a b c d e"` → lines contain `[2,2,1]` words.
6. Vertical: container `style.writingMode = "vertical-rl"`, `stubLines(2, "vertical")`, `"a b c d"` → 2 lines.
7. `revert()` after a markup split restores `container.innerHTML` exactly.
8. `container.textContent` (whitespace-normalised with `.replace(/\s+/g, " ").trim()`) is identical before and after splitting for `"<strong>Bold</strong> and <em>italic</em> text"`.

If happy-dom's `getComputedStyle(...).writingMode` returns empty for test 6, STOP and report (don't fake it with a different API).

Replace the vacuous `expect(result.lines.length).toBeGreaterThanOrEqual(1)` assertion in `tests/split-text.test.ts` "should detect multiple lines when text wraps" with a `stubLines(2)` assertion of the exact count.

**Verify**: `vp run test` → `0 fail`, ≥ 8 new tests; `vp check` → pass.

### Step 6: README

- Keep "Preserve HTML structure" (it's now true); add: links and inline elements spanning several lines are duplicated per line; duplicate `id`s are removed from the copies; words split by element boundaries become separate words.
- Add a "Masked reveals" example: `.split-line { clip-path: inset(0 -0.1em -0.15em); }` + animating words `y: ["110%", "0%"]`.

## Done criteria

- [ ] `vp check` exits 0; `vp run test` → `0 fail`
- [ ] `grep -n "textContent = \"\"" src/splitter.ts` → no matches
- [ ] `grep -n "offsetTop" src/` → no matches
- [ ] `tests/markup.test.ts` and `tests/layout-stub.ts` exist
- [ ] `vp run build` exits 0
- [ ] `git status` shows only in-scope files

## STOP conditions

- Plans 001/002 not landed (see drift check).
- `extractContents` in happy-dom behaves differently from the behaviour described in "Current state".
- Preserving whitespace between elements (Step 2.3) cannot be done without changing `src/tokenize.ts`.
- More than the one named existing test needs a changed expectation.

## Maintenance notes

- Event listeners on original inline children do not survive (the split works on clones); they come back on `revert()`. Document if users ask.
- Real-browser line detection is only covered by the stub; a reviewer should open a quick manual page (`vp dev` with an `index.html`) and eyeball a wrapped paragraph with a link before release.
- Plan 004 decides how assistive tech sees the split output; plan 006 reads the char rects produced here.
