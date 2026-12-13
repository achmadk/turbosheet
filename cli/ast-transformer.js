// The workspace TypeScript 7 build exports no compiler API (`ScriptTarget` is
// undefined), so the AST transform runs on the pinned 5.x alias instead.
const ts = require("typescript-legacy");

function applyEdits(code, edits) {
  // Sort edits by start position descending to avoid invalidating offsets
  edits.sort((a, b) => b.start - a.start);
  let res = code;
  for (const edit of edits) {
    res = res.substring(0, edit.start) + edit.text + res.substring(edit.end);
  }
  return res;
}

// Mocha-style `it` calls become `test`, with an async callback that takes
// `{ page }` when the source callback was not async. `describe` is already an
// export of this package.
function rewriteTestCalls(sourceFile) {
  const edits = [];

  function visit(node) {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
      if (node.expression.text === "it") {
        const start = node.expression.getStart(sourceFile);
        const end = node.expression.getEnd();
        edits.push({ start, end, text: "test" });

        const args = node.arguments;
        if (args.length > 1) {
          const fnNode = args[1];
          if (ts.isArrowFunction(fnNode) || ts.isFunctionExpression(fnNode)) {
            const isAsync = fnNode.modifiers?.some((m) => m.kind === ts.SyntaxKind.AsyncKeyword);
            if (!isAsync) {
              edits.push({
                start: fnNode.getStart(sourceFile),
                end: fnNode.getStart(sourceFile),
                text: "async ",
              });

              if (fnNode.parameters.length === 0) {
                const openParen = fnNode
                  .getChildren(sourceFile)
                  .find((c) => c.kind === ts.SyntaxKind.OpenParenToken);
                if (openParen) {
                  edits.push({
                    start: openParen.getEnd(),
                    end: openParen.getEnd(),
                    text: "{ page }",
                  });
                }
              }
            }
          }
        }
      }
    }

    ts.forEachChild(node, visit);
  }

  visit(sourceFile);
  return edits;
}

const API = ["test", "expect", "describe", "beforeAll", "afterAll", "beforeEach", "afterEach"];

// Emit only the names the migrated body actually uses, so a transform cannot
// produce an import that does not match the API it wrote.
function withTsheetImport(code) {
  const used = API.filter((name) => new RegExp(`\\b${name}\\s*\\(`).test(code));
  if (used.length === 0) return code;

  const line = `import { ${used.join(", ")} } from 'tsheet';`;
  if (/import\s*\{[^}]*\}\s*from\s*['"]tsheet['"];?/.test(code)) {
    return code.replace(/import\s*\{[^}]*\}\s*from\s*['"]tsheet['"];?/, line);
  }
  return `${line}\n${code}`;
}

function transformPlaywright(code, fileName) {
  const sourceFile = ts.createSourceFile(fileName, code, ts.ScriptTarget.Latest, true);
  const edits = [];

  function visit(node) {
    // 1. Rewrite imports
    // import { test, expect } from '@playwright/test';
    if (ts.isImportDeclaration(node)) {
      if (node.moduleSpecifier.text === "@playwright/test") {
        const start = node.moduleSpecifier.getStart(sourceFile);
        const end = node.moduleSpecifier.getEnd();
        edits.push({ start, end, text: "'tsheet'" });
      }
    }

    // 2. Rewrite page.$eval('selector', ...) -> page.evaluate('selector', ...)
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
      const propAccess = node.expression;
      if (propAccess.name.text === "$eval" || propAccess.name.text === "$$eval") {
        const start = propAccess.name.getStart(sourceFile);
        const end = propAccess.name.getEnd();
        edits.push({ start, end, text: "evaluate" });
      }

      // 3. page.waitForSelector('...') -> page.locator('...').waitFor()
      if (propAccess.name.text === "waitForSelector") {
        const start = node.getStart(sourceFile);
        const end = node.getEnd();

        const args = node.arguments;
        if (args.length > 0) {
          const selector = args[0].getText(sourceFile);
          const obj = propAccess.expression.getText(sourceFile); // e.g. "page"
          edits.push({
            start,
            end,
            text: `${obj}.locator(${selector}).waitFor() /* TODO: verify auto-wait */`,
          });
        }
      }
    }

    // test.describe / test.beforeEach are top-level exports here.
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      ts.isIdentifier(node.expression.expression) &&
      node.expression.expression.text === "test" &&
      /^(describe|beforeAll|afterAll|beforeEach|afterEach)$/.test(node.expression.name.text)
    ) {
      const start = node.expression.expression.getStart(sourceFile);
      const end = node.expression.name.getEnd();
      edits.push({ start, end, text: node.expression.name.text });
    }

    ts.forEachChild(node, visit);
  }

  visit(sourceFile);
  return withTsheetImport(applyEdits(code, edits));
}

function transformCypress(code, fileName) {
  const sourceFile = ts.createSourceFile(fileName, code, ts.ScriptTarget.Latest, true);
  const edits = [];

  function visit(node) {
    // Cypress migrations: cy.visit(url) -> await page.goto(url)
    // cy.get(selector).click() -> await page.locator(selector).click()

    if (ts.isCallExpression(node)) {
      const expr = node.expression;

      // Handle cy.visit('url')
      if (ts.isPropertyAccessExpression(expr) && expr.expression.getText(sourceFile) === "cy") {
        if (expr.name.text === "visit") {
          const start = node.getStart(sourceFile);
          const end = node.getEnd();
          const args = node.arguments.map((a) => a.getText(sourceFile)).join(", ");
          edits.push({ start, end, text: `await page.goto(${args})` });
        }
      }

      // Handle chained cy.get(selector).action()
      if (ts.isPropertyAccessExpression(expr)) {
        const innerCall = expr.expression;
        if (ts.isCallExpression(innerCall) && ts.isPropertyAccessExpression(innerCall.expression)) {
          const innerPropAccess = innerCall.expression;
          if (
            innerPropAccess.expression.getText(sourceFile) === "cy" &&
            innerPropAccess.name.text === "get"
          ) {
            const selector = innerCall.arguments[0]?.getText(sourceFile) || "";
            const action = expr.name.text;
            const actionArgs = node.arguments.map((a) => a.getText(sourceFile)).join(", ");

            const start = node.getStart(sourceFile);
            const end = node.getEnd();

            edits.push({
              start,
              end,
              text: `await page.locator(${selector}).${action}(${actionArgs})`,
            });
          }
        }
      }
    }

    ts.forEachChild(node, visit);
  }

  visit(sourceFile);
  edits.push(...rewriteTestCalls(sourceFile));

  return withTsheetImport(applyEdits(code, edits));
}

function transformPuppeteer(code, fileName) {
  const sourceFile = ts.createSourceFile(fileName, code, ts.ScriptTarget.Latest, true);
  const edits = [];

  function visit(node) {
    // TurboSheet owns the page; the puppeteer package import is dead weight.
    const isPuppeteerImport =
      ts.isImportDeclaration(node) &&
      ts.isStringLiteral(node.moduleSpecifier) &&
      node.moduleSpecifier.text === "puppeteer";
    const isPuppeteerRequire =
      ts.isVariableStatement(node) && /require\(["']puppeteer["']\)/.test(node.getText(sourceFile));
    if (isPuppeteerImport || isPuppeteerRequire) {
      edits.push({ start: node.getStart(sourceFile), end: node.getEnd(), text: "" });
    }
    ts.forEachChild(node, visit);
  }

  visit(sourceFile);
  edits.push(...rewriteTestCalls(sourceFile));

  return withTsheetImport(applyEdits(code, edits));
}

module.exports = {
  transformPlaywright,
  transformCypress,
  transformPuppeteer,
};
