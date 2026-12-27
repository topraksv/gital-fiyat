// Flat config: ESLint's and typescript-eslint's recommended rules over the code that ships and the tools.
import js from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["dist/", "coverage/", "reports/", "reference/", "bench/", "node_modules/", ".stryker-tmp/", "src/domain/dictionaries/*-data.ts"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: {
      globals: {
        // Browser and extension code; Node scripts are plain ES modules read by Node 22.
        window: "readonly", document: "readonly", chrome: "readonly", console: "readonly", fetch: "readonly",
        URL: "readonly", setTimeout: "readonly", clearTimeout: "readonly", setInterval: "readonly", clearInterval: "readonly",
        process: "readonly", performance: "readonly", Intl: "readonly", TextDecoder: "readonly", crypto: "readonly",
      },
    },
  },
  // The kit's page drawings, plain JavaScript: nothing else names the browser to the linter.
  {
    files: ["src/kit/**/*.js"],
    languageOptions: {
      globals: Object.fromEntries(
        ["IntersectionObserver", "ResizeObserver", "URLSearchParams", "cancelAnimationFrame", "getComputedStyle", "location", "matchMedia", "requestAnimationFrame"].map((name) => [name, "readonly"]),
      ),
    },
  },
  // A signal, as in the apps: the lint ratchet stops the count growing.
  { files: ["src/**/*.ts"], rules: { complexity: ["warn", 15] } },
);
