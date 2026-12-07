const NO_SPACE_SCRIPT =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;

const JOINING_SCRIPT =
  /[\p{Script=Arabic}\p{Script=Syriac}\p{Script=Nko}\p{Script=Mongolian}\p{Script=Devanagari}\p{Script=Bengali}\p{Script=Gurmukhi}\p{Script=Gujarati}\p{Script=Oriya}\p{Script=Tamil}\p{Script=Telugu}\p{Script=Kannada}\p{Script=Malayalam}\p{Script=Sinhala}\p{Script=Tibetan}]/u;

const wordSegmenter = new Intl.Segmenter(undefined, { granularity: "word" });
const graphemeSegmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });

export function splitWords(text: string): string[] {
  const words: string[] = [];

  for (const chunk of text.split(/\s+/).filter(Boolean)) {
    if (!NO_SPACE_SCRIPT.test(chunk)) {
      words.push(chunk);
      continue;
    }

    const start = words.length;

    let pending = "";

    for (const { segment, isWordLike } of wordSegmenter.segment(chunk)) {
      if (isWordLike) {
        words.push(pending + segment);
        pending = "";
      } else if (words.length > start) {
        words[words.length - 1] += segment;
      } else {
        pending += segment;
      }
    }

    if (pending) {
      words.push(pending);
    }
  }

  return words;
}

export function splitChars(word: string): string[] | null {
  if (JOINING_SCRIPT.test(word)) {
    return null;
  }

  return Array.from(graphemeSegmenter.segment(word), ({ segment }) => segment);
}
