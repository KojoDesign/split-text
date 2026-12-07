import { GlobalRegistrator } from "@happy-dom/global-registrator";

GlobalRegistrator.register();

// The registrator leaves Bun's native EventTarget global, so happy-dom nodes fail
// `instanceof EventTarget`, which Motion's resolveElements() relies on.
globalThis.EventTarget = Object.getPrototypeOf(Node.prototype).constructor;
