/**
 * A glob so a new domain file is mutated the day it lands. The generated data and the five word tables are left
 * out: their mutants are static lists every test rereads, and their floor would fall with each word added. The
 * runner is `scripts/stryker-vitest-files.mjs`, which says why.
 */
export default {
  mutate: ["src/domain/**/*.ts", "!src/domain/dictionaries/{*-data,brands,categories,colors,materials,phrases}.ts"],
  // reference/ holds 839 MB of captures that a sandbox copy would carry.
  ignorePatterns: ["/reference/**", "/bench/**", "/dist/**", "/.private.git/**", "/.claude/**", "/docs/**", "/coverage/**", "/reports/**"],
  plugins: ["@stryker-mutator/vitest-runner", "./scripts/stryker-vitest-files.mjs"],
  testRunner: "vitest-files",
  coverageAnalysis: "perTest",
  reporters: ["progress-append-only", "clear-text", "json"],
  jsonReporter: { fileName: "reports/mutation/mutation.json" },
  concurrency: 4,
  timeoutMS: 15_000,
  cleanTempDir: "always",
  vitest: { configFile: "vitest.mutation.config.mts", related: false },
};
