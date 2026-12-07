/**
 * Creates a span element with specified class and optional index attribute
 * @param className - The class name to apply to the span
 * @param index - Optional index to set as a data attribute
 * @param inline - Whether to use 'inline' instead of 'inline-block' for display style
 * @returns The created span element
 */
export function createSpan(className: string, index?: number, inline?: boolean) {
  const span = document.createElement("span");
  if (className) span.className = className;
  if (index !== undefined) span.dataset.index = index.toString();
  span.style.display = inline ? "inline" : "inline-block";
  return span;
}
