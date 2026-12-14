import { defineConfig, configDefaults } from "vite-plus";

export default defineConfig({
  staged: {
    "*": "vp check --fix",
  },
  fmt: {
    // test-migration is compared byte-for-byte against `tsheet migrate` output.
    ignorePatterns: ["meta/fixtures/**", "STATUS.md", "test-migration/**"],
  },
  lint: {
    jsPlugins: [{ name: "vite-plus", specifier: "vite-plus/oxlint-plugin" }],
    rules: { "vite-plus/prefer-vite-plus-imports": "error" },
    options: { typeAware: true, typeCheck: true },
    ignorePatterns: [
      "vscode-extension/**",
      "meta/fixtures/**",
      "test-migration/**",
      "test-config/**",
    ],
  },
  test: {
    // Vitest v4 compatibility: preserve mock call history.
    // Remove after tests no longer rely on calls from setup or earlier tests.
    // https://viteplus.dev/guide/vitest-v5#remove-unneeded-compatibility-settings
    // https://vitest.dev/guide/migration/#clearmocks-is-enabled-by-default
    clearMocks: false,
    include: [...configDefaults.include, "__test__/**/*.spec.ts"],
    exclude: [
      ...configDefaults.exclude,
      "test-migration/**",
      "parity/**",
      "__test__/component.test.js",
    ],
    testTimeout: 60_000,
    hookTimeout: 60_000,
    retry: 0,
  },
  pack: {
    deps: {
      // tsdown <0.23 compatibility: resolve external dependency subpaths.
      // Remove to preserve subpath imports as written (the new default).
      // https://tsdown.dev/options/dependencies#deps-resolvedepsubpath
      resolveDepSubpath: true,
    },
    // These payloads are injected into the browser and export no types.
    dts: false,
    format: ["esm", "cjs"],
    entry: {
      core: "js/src/injected-core.ts",
      actions: "js/src/injected-actions.ts",
    },
    minify: true,
    sourcemap: false,
    outDir: "js/dist",
    platform: "browser",
  },
});
