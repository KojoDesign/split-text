import { defineConfig } from "vite-plus";

export default defineConfig({
  fmt: {
    ignorePatterns: [],
    sortImports: true,
  },
  lint: {
    jsPlugins: [{ name: "vite-plus", specifier: "vite-plus/oxlint-plugin" }],
    plugins: ["import"],
    rules: { "vite-plus/prefer-vite-plus-imports": "error", curly: ["error", "all"] },
    options: { typeAware: true, typeCheck: true },
  },
  staged: {
    "*": "vp check --fix",
  },
  pack: [
    {
      entry: ["src/index.ts"],
      format: ["esm", "cjs"],
      dts: true,
      fixedExtension: false,
    },
    {
      entry: ["src/index.ts"],
      format: ["iife"],
      outputOptions: {
        name: "SplitText",
        globals: { motion: "Motion" },
      },
      fixedExtension: false,
    },
  ],
});
