import assert from "node:assert/strict";
import test from "node:test";
import { compare, normalizePlaywright, normalizeTurbosheet } from "./compare.mjs";

const playwrightReport = {
  suites: [
    {
      title: "tests/example.spec.ts",
      file: "tests/example.spec.ts",
      suites: [
        {
          title: "boxed",
          specs: [
            {
              title: "passes",
              tests: [
                { projectName: "chromium", status: "expected", results: [{ status: "passed" }] },
              ],
            },
            {
              title: "fails only here",
              tests: [
                { projectName: "chromium", status: "unexpected", results: [{ status: "failed" }] },
              ],
            },
          ],
        },
      ],
    },
  ],
};

const turbosheetReport = {
  results: [
    {
      project: "chromium",
      file: "tests/example.spec.ts",
      suitePath: ["boxed"],
      testName: "passes",
      outcome: "passed",
      retries: 0,
    },
    {
      project: "chromium",
      file: "tests/example.spec.ts",
      suitePath: ["boxed"],
      testName: "fails only here",
      outcome: "failed",
      retries: 0,
    },
    {
      project: "chromium",
      file: "tests/example.spec.ts",
      suitePath: ["boxed"],
      testName: "extra",
      outcome: "passed",
      retries: 0,
    },
  ],
};

test("normalizes both reporters onto one key", () => {
  const left = normalizePlaywright(playwrightReport);
  const right = normalizeTurbosheet(turbosheetReport);
  assert.deepEqual(
    left.map((row) => row.key),
    [
      "chromium|tests/example.spec.ts|boxed|passes",
      "chromium|tests/example.spec.ts|boxed|fails only here",
    ],
  );
  assert.equal(right[0].key, left[0].key);
});

test("strips the checkout root from absolute TurboSheet paths", () => {
  const root = "/tmp/checkout/playwright-examples";
  const left = normalizePlaywright(playwrightReport, root);
  const right = normalizeTurbosheet(
    {
      results: [
        {
          project: "chromium",
          file: `${root}/tests/example.spec.ts`,
          suitePath: ["boxed"],
          testName: "passes",
          outcome: "passed",
          retries: 0,
        },
      ],
    },
    root,
  );
  assert.equal(right[0].key, left[0].key);
});

test("reports a differing outcome and a test missing on one side", () => {
  const left = normalizePlaywright(playwrightReport);
  const right = normalizeTurbosheet(turbosheetReport);
  right[1].outcome = "passed";
  const { diffs } = compare(left, right, []);
  assert.deepEqual(diffs.map((diff) => `${diff.kind}:${diff.key}`).sort(), [
    "missing:chromium|tests/example.spec.ts|boxed|extra",
    "outcome:chromium|tests/example.spec.ts|boxed|fails only here",
  ]);
});

test("a skipped TurboSheet result fails against a passing Playwright test", () => {
  const left = normalizePlaywright(playwrightReport);
  const right = normalizeTurbosheet(turbosheetReport);
  right[0].outcome = "skipped";
  const { diffs } = compare(left, right, []);
  assert.deepEqual(diffs.map((diff) => `${diff.kind}:${diff.key}`).sort(), [
    "missing:chromium|tests/example.spec.ts|boxed|extra",
    "outcome:chromium|tests/example.spec.ts|boxed|passes",
  ]);
});

test("an unlisted flake fails and a listed one does not hide a missing test", () => {
  const left = normalizePlaywright(playwrightReport);
  const right = normalizeTurbosheet(turbosheetReport);
  right[1].outcome = "passed";

  assert.equal(compare(left, right, []).diffs.length, 2);

  const flakes = [
    {
      key: "chromium|tests/example.spec.ts|boxed|fails only here",
      playwright: "failed",
      turbosheet: "passed",
      evidence: "https://example.test/run/1",
    },
  ];
  const { diffs } = compare(left, right, flakes);
  assert.deepEqual(
    diffs.map((diff) => diff.kind),
    ["missing"],
  );
});
