export function createSpan(className: string, index: number, display: string) {
  const span = document.createElement("span");
  if (className) {
    span.className = className;
  }
  span.dataset.index = index.toString();
  span.style.display = display;
  return span;
}
