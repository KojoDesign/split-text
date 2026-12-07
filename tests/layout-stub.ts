export function stubLines(wordsPerLine: number, axis: "horizontal" | "vertical" = "horizontal") {
  const original = HTMLElement.prototype.getBoundingClientRect;

  HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
    if (!this.classList.contains("split-word")) {
      return original.call(this);
    }

    const line = Math.floor(Number(this.dataset.index) / wordsPerLine);
    const rect = { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0, x: 0, y: 0 };

    if (axis === "horizontal") {
      rect.top = line * 20;
      rect.bottom = rect.top + 16;
      rect.height = 16;
    } else {
      rect.right = 1000 - line * 20;
      rect.left = rect.right - 16;
      rect.width = 16;
    }

    return { ...rect, toJSON: () => rect } as DOMRect;
  };

  return () => {
    HTMLElement.prototype.getBoundingClientRect = original;
  };
}
