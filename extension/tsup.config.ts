import { defineConfig } from "tsup";

export default defineConfig({
  entry: {
    background: "src/background.ts",
    content: "src/content.ts",
    popup: "src/popup.ts",
  },
  format: ["iife"],
  outExtension: () => ({ js: ".js" }),
  target: "es2022",
  outDir: "dist",
  clean: true,
});
