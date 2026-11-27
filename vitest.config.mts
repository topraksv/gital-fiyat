import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    environment: "node",
    coverage: {
      provider: "v8",
      // The layers that decide what a listing means and what is shown: the engine, the store readers and
      // the records kept for tracking. A glob, so a new file is gated the day it lands.
      include: ["src/domain/**/*.ts", "src/sources/**/*.ts", "src/data/**/*.ts"],
      reportsDirectory: "coverage",
      reporter: ["text", "json-summary"],
      // The measured whole as a floor, until each file meets the family's per-file floors (docs/BACKLOG.md
      // "Measured debt").
      thresholds: {
        statements: 89,
        branches: 81,
        functions: 90,
        lines: 91,
      },
    },
  },
});
