# Plan 004: Screen readers read split text as the original copy, on any element

> **Executor instructions**: Follow this plan step by step. Run every
> verification command and confirm the expected result before moving to the
> next step. If anything in the "STOP conditions" section occurs, stop and
> report — do not improvise. When done, update the status row for this plan
> in `plans/README.md`.
>
> **Drift check (run first)**: `git diff --stat c31306f..HEAD -- src/ tests/ README.md`
> Plans 001–003 are expected to have landed. Confirm `src/splitter.ts` contains
> `revert`, `extractContents`, and still sets `aria-label` from `textContent`;
> if any is missing, STOP.

## Status

- **Priority**: P2
- **Effort**: S
- **Risk**: MED (accessibility regressions are silent)
- **Depends on**: plans/003-preserve-markup-and-lines.md
- **Category**: direction (Motion parity) + bug
- **Planned at**: commit `c31306f`, 2026-12-07

## Why this matters

Motion guarantees "screen readers read whole words, and copied text stays the
same". This library sets `aria-label` on the split element and nothing else.
Two problems: (1) ARIA 1.2 prohibits naming `generic` and `paragraph` roles,
so on a `<div>` or `<p>` the label is ignored and screen readers walk the
spans — `inline-block` char spans are announced letter by letter in some
readers (notably VoiceOver); (2) it overwrites an author-provided
`aria-label` (the e2e test "should handle elements with existing aria-label"
currently _asserts_ the overwrite).

## Current state

`src/splitter.ts` (after plans 001–003) does, near the top:

```ts
element.setAttribute("aria-label", text);
```

and `revert()` restores `originalAriaLabel`. Line spans (`.split-line`) are the
direct children of the element after a split; the original nodes are kept in
`originalNodes`.

## Commands you will need

| Purpose                   | Command       | Expected on success       |
| ------------------------- | ------------- | ------------------------- |
| Format + lint + typecheck | `vp check`    | two `pass:` lines, exit 0 |
| Tests                     | `vp run test` | `0 fail`                  |

## Scope

**In scope**: `src/splitter.ts`, `tests/a11y.test.ts` (create), `tests/split-text.e2e.test.ts` and `tests/split-text.test.ts` (only aria-label expectations), `README.md`.

**Out of scope**: adding an option to choose a11y strategy (not needed now); `role="text"` (non-standard, WebKit-only).

## Git workflow

- Branch: `advisor/004-accessible-output`; commit e.g. `fix(*): make split text accessible on any element`.

## Steps

### Step 1: Choose a strategy per element

After the split completes (after line wrapping), in `splitter`:

```ts
const INTERACTIVE = "a[href], button, input, select, textarea, [tabindex], [contenteditable]";
const NAMEABLE = /^H[1-6]$/;
```

- **Interactive content** (`element.querySelector(INTERACTIVE)` is non-null): do nothing. Hiding it would hide focusable elements (a WCAG failure). Do not set `aria-label`.
- **Nameable element** (`NAMEABLE.test(element.tagName)` or the element has an explicit `role` attribute): if it has no `aria-label` already, set `aria-label` to the whitespace-normalised `textContent` captured before splitting; set `aria-hidden="true"` on every line span.
- **Otherwise**: set `aria-hidden="true"` on every line span and append one visually-hidden span containing `originalNodes.map((n) => n.cloneNode(true))`. Its inline style: `position:absolute;width:1px;height:1px;margin:-1px;padding:0;border:0;overflow:hidden;clip-path:inset(50%);white-space:nowrap;user-select:none`. Give it the class `split-sr-only` so users and tests can find it. Do not set `aria-label`.

Remove the unconditional `element.setAttribute("aria-label", text)`. `revert()` already restores children (removing the sr-only span) and the original `aria-label`; confirm that path still holds.

Line spans and the sr-only span must not be counted in `chars`/`words`/`lines`.

**Verify**: `vp check` → pass.

### Step 2: Tests in `tests/a11y.test.ts`

1. `<h1>` with `"Hello world"` → `aria-label="Hello world"`; every `.split-line` has `aria-hidden="true"`; no `.split-sr-only`.
2. `<h1 aria-label="Custom">` → label stays `"Custom"`.
3. `<p>` with `"Hello world"` → no `aria-label`; lines `aria-hidden`; exactly one `.split-sr-only` whose `textContent` is `"Hello world"`.
4. `<p>` with `'Go <a href="/x">home</a>'` → no `aria-hidden` anywhere, no `.split-sr-only`, no `aria-label`.
5. `<p>` → `revert()` → no `.split-sr-only`, no `aria-hidden`, no `aria-label`.

Update the e2e test "should handle elements with existing aria-label" and `tests/split-text.test.ts` "should preserve original text as aria-label" / e2e "accessibility features" tests to match the new behaviour (use an `<h1>` container where a label is expected). These are the only existing tests you may change.

**Verify**: `vp run test` → `0 fail`.

### Step 3: README

Add an "Accessibility" section: headings get an `aria-label`; other elements get a visually-hidden copy; elements containing links/buttons are left exposed so they remain usable.

## Done criteria

- [ ] `vp check` exits 0; `vp run test` → `0 fail`
- [ ] `tests/a11y.test.ts` exists with the 5 cases
- [ ] `grep -n 'setAttribute("aria-label", text)' src/splitter.ts` → no matches
- [ ] `git status` shows only in-scope files

## STOP conditions

- Plan 003 not landed.
- Changing tests other than the aria-label ones listed becomes necessary.

## Maintenance notes

- Manual check before release: VoiceOver (Safari) on a split `<p>` and `<h1>` should read the sentence once, not letter by letter or twice.
- Interactive content stays fully exposed; char-by-char announcement there is an accepted limitation — revisit only if users report it.
- Plan 005 re-splits by calling `revert()` then splitting, so the sr-only span is never duplicated; keep it that way.
