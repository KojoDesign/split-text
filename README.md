# @kojodesign/split-text

A lightweight library for splitting text into individual characters, words, and lines for animations and styling.

## Features

- Split text into characters, words, and lines
- Preserve HTML structure: links, inline elements and `<br>` stay in place
- Lines detected from real layout, including vertical writing modes
- Respects kerning: characters stay where the browser rendered them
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

### Handle resize & font loading

Pass a callback to re-split automatically when the element's width changes or web fonts finish loading. It is called after every split, and whatever it returns is cleaned up before the next split.

```js
splitText("h1", ({ words }) =>
  animate(words, { opacity: [0, 1], y: [10, 0] }, { delay: stagger(0.05) }),
);
```

Return a function to clean up anything else, such as event listeners. An object with `stop()`, `kill()` or `cancel()` (an animation) is also supported.

```js
splitText("h1", ({ words }) => {
  const onClick = () => {};
  words.forEach((word) => word.addEventListener("click", onClick));
  return () => words.forEach((word) => word.removeEventListener("click", onClick));
});
```

Options go second: `splitText("h1", { inline: true }, onSplit)`. The returned object is the same every time and its `chars`, `words` and `lines` are reassigned after each split, so read them inside the callback. `revert()` stops observing, runs the cleanup and restores the element.

#### Using with Motion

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

### Options

```javascript
splitText("#element", {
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

#### Markup

Text inside links and inline elements (`<a>`, `<em>`, `<strong>`, …) is split in place, so the elements are kept. If an element spans several lines, it is copied into each line, and `id` attributes are removed from the copies. A word split by an element boundary (`<b>Hel</b>lo`) becomes two words.

#### Display Style

By default, chars and words use `display: inline-block` and lines use `display: block`. You can change all of them to `display: inline` with the `inline` option:

```javascript
// Use inline display style
splitText("#element", {
  inline: true,
});
```

## Accessibility

Screen readers read the original copy rather than the split spans.

- Headings (and elements with an explicit `role`) get an `aria-label`, unless one is already set.
- Other elements get a visually-hidden copy of the original content, and the split lines are marked `aria-hidden`.
- Elements containing links, buttons or other interactive content are left exposed so they remain usable.

On non-heading elements, `element.textContent` includes the hidden copy.

`revert()` removes everything added.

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

### Masked reveals

```css
.split-line {
  clip-path: inset(0 -0.1em -0.15em);
}
```

```javascript
import { animate, stagger } from "motion";

const { words } = splitText("h1");

animate(words, { y: ["110%", "0%"] }, { delay: stagger(0.05) });
```

## Development

To run tests:

```bash
bun test
```

## Gradient text

Elements styled with `background-clip: text` keep their gradient continuous across split characters automatically. Gradients set on an ancestor are not detected.
