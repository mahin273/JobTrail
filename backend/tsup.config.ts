import { defineConfig } from "tsup";

export default defineConfig({
  entry: {
    server: "src/server.ts",
    cli: "src/cli.ts",
  },
  format: ["esm"],
  target: "node22",
  platform: "node",
  outDir: "dist",
  clean: true,
  sourcemap: true,
  noExternal: ["@jobtrail/contracts"],
  banner: {
    js: 'import { createRequire as __tsupCreateRequire } from "node:module"; const require = __tsupCreateRequire(import.meta.url);',
  },
});
