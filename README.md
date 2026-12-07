# @kojodesign/split-text

A lightweight library for splitting text into individual characters, words, and lines for animations and styling.

## Features

- Split text into characters, words, and lines
- Preserve HTML structure with recursive splitting
- Customizable CSS classes
- TypeScript support
- Zero dependencies

## Installation

```bash
pnpm install
```

## Usage

### Basic Text Splitting

```javascript
import { splitText } from "@kojodesign/split-text";

// Split a single element's text content
const result = splitText("#my-element");

// Access the split elements
result.chars.forEach((char) => {
  // Animate individual characters
});

result.words.forEach((word) => {
  // Animate individual words
});

result.lines.forEach((line) => {
  // Animate individual lines
});
```

### Reverting

```javascript
const { chars, revert } = splitText("h1");

revert();
```

`revert()` restores the element's original nodes and attributes.

### Options

```javascript
splitText("#element", {
  splitBy: ",", // Custom delimiter (default: split on whitespace)
  classNames: {
    word: "word", // CSS class for word spans (default: 'split-word')
    char: "char", // CSS class for character spans (default: 'split-char')
    line: "line", // CSS class for line spans (default: 'split-line')
  },
  inline: false, // Use 'inline' instead of 'inline-block' for display style (default: false)
});
```

#### Languages & emoji

By default, text is split on whitespace. Chinese, Japanese, Thai, Lao, Khmer and Myanmar text is split into words using `Intl.Segmenter`, and multi-part emoji (skin tones, flags, ZWJ sequences) stay in a single char. Joining scripts such as Arabic and Indic scripts are never split into chars, since splitting would break their letter shaping.

`data-index` is the position of the element in the overall `chars`, `words` or `lines` list.

#### Display Style

By default, all split elements use `display: inline-block`. You can change this to `display: inline` with the `inline` option:

```javascript
// Use inline display style
splitText("#element", {
  inline: true,
});
```

## Examples

### Animation with GSAP

```javascript
import { splitText } from "@kojodesign/split-text";
import { gsap } from "gsap";

// Split text and animate characters
const { chars } = splitText("#animated-text", {
  classNames: {
    char: "animated-char",
  },
});

gsap.from(chars, {
  opacity: 0,
  y: 20,
  duration: 0.5,
  stagger: 0.02,
});
```

## Development

To run tests:

```bash
bun test
```
