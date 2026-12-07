const callbacks = new Set<ResizeObserverCallback>();

// Motion's resize() creates one ResizeObserver for the whole process, so it is stubbed once here.
globalThis.ResizeObserver = class {
  constructor(cb: ResizeObserverCallback) {
    callbacks.add(cb);
  }
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

export function fireResize(target: Element, inlineSize: number) {
  const entry = { target, borderBoxSize: [{ inlineSize, blockSize: 0 }] };
  for (const cb of callbacks) {
    cb([entry as unknown as ResizeObserverEntry], null!);
  }
}
