# Plan 002: Tokenize with `Intl.Segmenter` so emoji, CJK/Thai and joining scripts split correctly, and use global `data-index`

> **Executor instructions**: Follow this plan step by step. Run every
> verification command and confirm the expected result before moving to the
> next step. If anything in the "STOP conditions" section occurs, stop and
> report — do not improvise. When done, update the status row for this plan
> in `plans/README.md`.
>
> **Drift check (run first)**: `git diff --stat c31306f..HEAD -- src/ tests/ README.md`
> Plan 001 is expected to have changed `src/splitter.ts` (adds `revert`). Any
> other change to the excerpts below is a STOP condition.

## Status

- **Priority**: P1
- **Effort**: M
- **Risk**: MED (changes observable output; two existing test expectations change on purpose)
- **Depends on**: plans/001-add-revert.md
- **Category**: direction (Motion `splitText` parity) + bug
- **Planned at**: commit `c31306f`, 2026-12-07

## Why this matters

Motion's `splitText` keeps multi-part emoji (skin tones, flags, ZWJ families)
whole, finds words in languages without spaces (Chinese, Japanese, Thai, Lao,
Khmer, Myanmar) via `Intl.Segmenter`, and does not split letters of joining
scripts (Arabic, Indic) because splitting breaks their shaping. This library
splits characters with `Array.from(word)` (code points), so `👨‍👩‍👧` becomes 5
spans and Arabic letters lose their joined forms; it splits words only on a
literal `" "`, so `"one\nLine"` is one word and `世界你好` is one word.
Separately, `data-index` on chars resets per word, whereas Motion's (and what
CSS like `.split-char[data-index=3]` expects) is the position in the overall
list. The package is 0.0.x, so this is the moment to change it.

## Current state

`src/splitter.ts:30-72` (line numbers before plan 001; locate by content):

```ts
  // Split text into words
  const words = text.split(splitBy);
  ...
  for (let wordIndex = 0; wordIndex < words.length; wordIndex++) {
    const word = words[wordIndex];
    if (!word) {
      continue;
    }
    const wordSpan = createSpan(wordClass, wordIndex, inline);
    ...
    for (const [charIndex, char] of Array.from(word).entries()) {
      const charSpan = createSpan(charClass, charIndex, inline);
      ...
    }
    ...
    if (wordIndex < words.length - 1) {
      if (splitBy === " ") {
        const spaceNode = document.createTextNode(" ");
        ...
      } else {
        const delimiterSpan = createSpan(`${charClass}-delimiter`, undefined, inline);
        delimiterSpan.textContent = splitBy;
        wordSpan.appendChild(delimiterSpan);
        splitElements.chars.push(delimiterSpan);
      }
    }
  }
```

Note: `wordIndex` counts empty strings from repeated delimiters, so word
indexes have gaps (`"a  b"` → indexes 0 and 2). Line indexes are already global.

`src/types.ts:21-25`:

```ts
export interface SplitTextOptions {
  splitBy?: string;
  classNames?: ClassNames;
  inline?: boolean;
}
```

Existing tests whose expectations this plan intentionally changes:

- `tests/split-text.test.ts` "should handle newlines in text" expects 3 words for `"Line one\nLine two"` — becomes 4.
- `tests/split-text.e2e.test.ts` "should provide correct indexing for all elements" asserts char indexes reset per word — becomes global (second char of first word is still `"1"`; add an assertion that the first char of the second word is `"5"` for `"First second third"`).

Conventions: see plan 001's notes — `bun:test`, happy-dom, `vp check` formatting, no narrating comments. Bun's runtime supports `Intl.Segmenter` (verified: `new Intl.Segmenter(undefined,{granularity:"grapheme"})` segments `"👨‍👩‍👧🇯🇵a"` into 3).

## Commands you will need

| Purpose                   | Command        | Expected on success       |
| ------------------------- | -------------- | ------------------------- |
| Format + lint + typecheck | `vp check`     | two `pass:` lines, exit 0 |
| Tests                     | `vp run test`  | `0 fail`                  |
| Build                     | `vp run build` | exit 0                    |

## Scope

**In scope**:

- `src/tokenize.ts` (create)
- `src/splitter.ts`
- `tests/tokenize.test.ts` (create)
- `tests/split-text.test.ts`, `tests/split-text.e2e.test.ts` (only the two expectations named above, plus new tests)
- `README.md`

**Out of scope**:

- Line detection logic and markup handling (plan 003).
- Removing the `splitBy` option — keep it working for custom delimiters.
- Polyfilling `Intl.Segmenter` — it is Baseline (all evergreen browsers since 2024).

## Git workflow

- Branch: `advisor/002-intl-segmenter`
- Commit e.g. `feat(*)!: segment graphemes and words with Intl.Segmenter` with a `BREAKING CHANGE:` footer describing the `data-index` change (semantic-release reads it).

## Steps

### Step 1: Create `src/tokenize.ts`

Pure functions, no DOM:

```ts
export function splitWords(text: string): string[];
export function splitChars(word: string): string[] | null;
```

`splitWords`:

1. `text.split(/\s+/).filter(Boolean)` → whitespace chunks.
2. For each chunk, if it matches `NO_SPACE_SCRIPT = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u`, segment it with a module-level `new Intl.Segmenter(undefined, { granularity: "word" })`; start a new word at each segment with `isWordLike === true`, and append non-word-like segments (punctuation) to the previous word (or to the next word if there is no previous). Otherwise keep the chunk as one word (so `"foo-bar"`, `"don't"`, `"Hello,"` stay whole, as today).

`splitChars`:

- Return `null` if the word matches `JOINING_SCRIPT = /[\p{Script=Arabic}\p{Script=Syriac}\p{Script=Nko}\p{Script=Mongolian}\p{Script=Devanagari}\p{Script=Bengali}\p{Script=Gurmukhi}\p{Script=Gujarati}\p{Script=Oriya}\p{Script=Tamil}\p{Script=Telugu}\p{Script=Kannada}\p{Script=Malayalam}\p{Script=Sinhala}\p{Script=Tibetan}]/u` (meaning: do not split into chars).
- Otherwise return the grapheme segments from a module-level `new Intl.Segmenter(undefined, { granularity: "grapheme" })`.

**Verify**: `vp check` → pass.

### Step 2: Unit-test the tokenizer

`tests/tokenize.test.ts`:

- `splitWords("Line one\nLine two")` → `["Line","one","Line","two"]`
- `splitWords("  a\t\tb  ")` → `["a","b"]`
- `splitWords("Hello, world!")` → `["Hello,","world!"]`
- `splitWords("foo-bar")` → `["foo-bar"]`
- `splitWords("我喜欢猫")` → length > 1, and `.join("") === "我喜欢猫"`
- `splitWords("สวัสดีครับ")` → length > 1, joins back to the input
- `splitChars("👨‍👩‍👧")` → length 1; `splitChars("🇯🇵👍🏽")` → length 2; `splitChars("abc")` → `["a","b","c"]`
- `splitChars("مرحبا")` → `null`; `splitChars("नमस्ते")` → `null`

**Verify**: `vp run test` → `0 fail`.

STOP if the CJK/Thai cases return length 1 — that means Bun's ICU lacks the dictionary segmenter; report rather than weakening the test.

### Step 3: Use the tokenizer in `splitter`

- Default `splitBy` becomes `undefined`. When `splitBy` is `undefined`, words come from `splitWords(text)` and are joined by a single `" "` text node (exactly as the current `splitBy === " "` branch does). When `splitBy` is a string (including an explicit `" "`), keep the existing `text.split(splitBy)` + delimiter-span behaviour unchanged.
- Remove `splitBy = " "` defaults in both `src/index.ts:20` and `src/splitter.ts:9`; pass `splitBy` through as-is.
- Chars: `const chars = splitChars(word)`. If `null`, set `wordSpan.textContent = word` and create no char spans. Otherwise one char span per grapheme.
- Indexes: keep running counters `wordCount` and `charCount` across the whole element; `createSpan(wordClass, wordCount++, inline)` and `createSpan(charClass, charCount++, inline)`. Delimiter spans keep `undefined` index.
- Update the JSDoc in `src/index.ts` for `splitBy` ("Custom delimiter. Default: split on whitespace, with dictionary-based word detection for CJK/Thai.").

**Verify**: `vp run test` → only the two intentionally-changed tests fail. Update them as described in "Current state", then `vp run test` → `0 fail`.

### Step 4: Integration tests

In `tests/split-text.test.ts`, new `describe("unicode segmentation")`:

- `"Hi 👨‍👩‍👧"` → 2 words, 3 chars.
- `"مرحبا بالعالم"` → 2 words, 0 chars, `container.textContent` unchanged.
- `"Hello world"` → char `data-index` values are `"0".."9"` in order; word indexes `"0","1"`.
- `"a  b"` → word indexes `"0","1"` (no gap).

**Verify**: `vp run test` → `0 fail`; `vp check` → pass.

### Step 5: README

Replace `splitBy: " ", // Character to split words by (default: ' ')` with the new default description; add a short "Languages & emoji" note; state `data-index` is the position in the overall chars/words/lines list.

## Done criteria

- [ ] `vp check` exits 0; `vp run test` → `0 fail`
- [ ] `tests/tokenize.test.ts` exists with ≥ 10 assertions above
- [ ] `grep -n "Array.from(word)" src/` → no matches
- [ ] `git status` shows only in-scope files modified

## STOP conditions

- `Intl.Segmenter` word segmentation returns the whole CJK string as one segment in Bun (see Step 2).
- Any existing test other than the two named ones needs its expectation changed.
- Plan 001 has not landed (`grep -n revert src/splitter.ts` empty).

## Maintenance notes

- Plan 003 calls `splitWords`/`splitChars` per text node; keep them pure and DOM-free.
- `white-space: pre` content is collapsed to single spaces (same as today for spaces). If someone needs pre-formatted splitting, that's a new option, not a bug in this plan.
- The `data-index` change is breaking. Under semantic-release a `BREAKING CHANGE:` footer on 0.0.x bumps to **1.0.0**. If `plans/README.md` records that the maintainer does not want 1.0.0 yet, use a plain `feat(*):` commit and note the change in the release notes instead.
