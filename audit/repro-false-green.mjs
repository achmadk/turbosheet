// Reproduction of the false-green execution model in src/runtime/worker-entry.ts.
//
// buildRunPlanScript() takes `fn.toString()` output (which still contains the
// `async ({ page }) => { ... }` wrapper) and pastes it *inside* a new wrapper:
//
//   const __testFn = async ({ page }) => { async ({ page }) => { throw ... } };
//
// The inner function is an expression statement, never invoked. The test body
// therefore never runs and the result is reported as "passed". Hooks have the
// same defect. The afterAll loop is also emitted twice (try block + finally).
//
// Run: node audit/repro-false-green.mjs

function buildRunPlanScript(plan) {
  const beforeAllFns = (plan.before_all_hooks || []).map((body) => `async () => { ${body} }`);
  const beforeEachFns = (plan.before_each_hooks || []).map((body) => `async () => { ${body} }`);
  const afterEachFns = (plan.after_each_hooks || []).map((body) => `async () => { ${body} }`);
  const afterAllFns = (plan.after_all_hooks || []).map((body) => `async () => { ${body} }`);

  const isFail = !!plan.is_fail;
  const isFixme = !!plan.is_fixme;
  const runBeforeAll = !!plan.run_before_all;
  const runAfterAll = !!plan.run_after_all;
  const testFnBody = plan.test_fn_body || "";

  return `
    (async function() {
      const __fixtures = { page: typeof page !== "undefined" ? page : {} };

      const __beforeAll = [${beforeAllFns.join(",\n")}];
      const __beforeEach = [${beforeEachFns.join(",\n")}];
      const __afterEach = [${afterEachFns.join(",\n")}];
      const __afterAll = [${afterAllFns.join(",\n")}];

      const __testFn = async ({ page }) => { ${testFnBody} };

      const __start = Date.now();

      try {
        if (${runBeforeAll}) {
          for (const fn of __beforeAll) { try { await fn(); } catch(e) { return { status: "skipped", duration_ms: Date.now() - __start, error: "beforeAll hook failed: " + (e.message || String(e)) }; } }
        }

        for (const fn of __beforeEach) { await fn(); }

        let __testError = null;
        try {
          await __testFn(__fixtures);
        } catch(e) {
          __testError = e.message || String(e);
        }

        const duration = Date.now() - __start;

        for (const fn of __afterEach) { try { await fn(); } catch {} }

        if (${runAfterAll}) {
          for (const fn of __afterAll) { try { await fn(); } catch {} }
        }

        if (__testError) {
          if (${isFail}) {
            return { status: "passed", duration_ms: duration, error: null };
          }
          if (${isFixme}) {
            return { status: "fixme", duration_ms: duration, error: __testError };
          }
          return { status: "failed", duration_ms: duration, error: __testError };
        } else {
          if (${isFail}) {
            return { status: "failed", duration_ms: duration, error: "Expected to fail, but passed" };
          }
          return { status: "passed", duration_ms: duration, error: null };
        }
      } finally {
        if (${runAfterAll}) {
          for (const fn of __afterAll) { try { await fn(); } catch {} }
        }
      }
    })()
  `;
}

globalThis.__hookCalls = 0;
globalThis.__afterAllProbeCalls = 0;

const realHookPlan = {
  before_all_hooks: ["async () => { globalThis.__hookCalls += 1; }"],
  before_each_hooks: [],
  after_each_hooks: [],
  after_all_hooks: ["async () => { globalThis.__hookCalls += 1; }"],
  // Exactly what the collector serializes for `test("x", async ({ page }) => { throw ... })`.
  test_fn_body: `async ({ page }) => { throw new Error("boom"); }`,
  is_fail: false,
  is_fixme: false,
  run_before_all: true,
  run_after_all: true,
};

// eslint-disable-next-line no-eval -- this file reproduces the old string-eval path on purpose
const result = await (0, eval)(buildRunPlanScript(realHookPlan));

// Probe: a bare body stands in for the wrapper invocation so the double loop is visible.
// Real hook bodies are nested arrows and never execute, as `hookCalls: 0` shows.
// eslint-disable-next-line no-eval -- this file reproduces the old string-eval path on purpose
await (0, eval)(
  buildRunPlanScript({
    before_all_hooks: [],
    before_each_hooks: [],
    after_each_hooks: [],
    after_all_hooks: ["globalThis.__afterAllProbeCalls += 1;"],
    test_fn_body: "",
    run_after_all: true,
  }),
);

console.log(
  JSON.stringify(
    {
      testWithThrowingBody: result,
      userHookCalls: globalThis.__hookCalls,
      afterAllLoopInvocations: globalThis.__afterAllProbeCalls,
      resultKeys: Object.keys(result),
      planResponseRequiresName: true,
    },
    null,
    2,
  ),
);
