// Mutation baseline for the TypeScript half of the runner: assertions,
// step/info scope, registry and per-test execution. Floors start at the
// measured baseline in MUTATION.md and only move with a new measurement.
export default {
  plugins: ["@stryker-mutator/vitest-runner"],
  testRunner: "vitest",
  mutate: [
    "packages/test/src/expect/index.ts",
    "packages/test/src/expect/value.ts",
    "packages/test/src/runner.ts",
    "packages/test/src/registry.ts",
  ],
  coverageAnalysis: "perTest",
  // Stryker's sandbox preprocessor calls ts.parseConfigFileTextToJson, which
  // the TypeScript 7 native compiler does not export. In-place mode skips that
  // preprocessor; Stryker restores every mutated file when the run ends.
  inPlace: true,
  ignoreStatic: true,
  timeoutMS: 60_000,
  reporters: ["clear-text", "json"],
  jsonReporter: { fileName: "reports/mutation/mutation.json" },
  thresholds: { high: 80, low: 67, break: 57 },
};
