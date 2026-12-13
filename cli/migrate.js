#!/usr/bin/env node
const { statSync, readFileSync, writeFileSync } = require("fs");
const { join } = require("path");

const { transformPlaywright, transformCypress, transformPuppeteer } = require("./ast-transformer");

// One entry per framework the command accepts: discovery pattern and help line.
const FRAMEWORKS = {
  playwright: {
    pattern: /\.spec\.(ts|js)$/,
    help: "Migrate Playwright tests (.spec.ts)",
    transform: transformPlaywright,
  },
  cypress: {
    pattern: /\.cy\.(ts|js)$/,
    help: "Migrate Cypress tests (.cy.js/.cy.ts)",
    transform: transformCypress,
  },
  puppeteer: {
    pattern: /\.(spec|test)\.(ts|js)$/,
    help: "Migrate Puppeteer tests that import puppeteer",
    transform: transformPuppeteer,
  },
};

// Source APIs with no TurboSheet equivalent yet. Reported per file so a
// migration cannot look complete while quietly leaving a step unrunnable.
const BLOCKERS = {
  playwright: ["page.route(", "page.waitForResponse(", "page.frameLocator("],
  cypress: ["cy.intercept(", "cy.session("],
  puppeteer: ["page.setRequestInterception(", "page.exposeFunction("],
};

function usage() {
  console.log("Usage: tsheet migrate <framework> [options]");
  console.log("");
  console.log("Migrate existing tests to TurboSheet format.");
  console.log("");
  console.log("Frameworks:");
  for (const [name, { help }] of Object.entries(FRAMEWORKS)) {
    console.log(`  ${name.padEnd(12)} ${help}`);
  }
  console.log("");
  console.log("Options:");
  console.log("  --dry-run    Run migration without modifying files and print changes to stdout");
  console.log("  --dir <dir>  Directory to search for tests (default: .)");
}

function findFiles(dir, matchPattern) {
  let results = [];
  const files = require("fs").readdirSync(dir);

  for (const file of files) {
    if (file === "node_modules" || file === "dist" || file.startsWith(".")) continue;

    const fullPath = join(dir, file);
    if (statSync(fullPath).isDirectory()) {
      results = results.concat(findFiles(fullPath, matchPattern));
    } else if (matchPattern.test(file)) {
      results.push(fullPath);
    }
  }

  return results;
}

async function runMigrate(args) {
  const framework = args[0];
  if (!framework || framework.startsWith("--")) {
    usage();
    process.exit(1);
  }

  const spec = FRAMEWORKS[framework];
  if (!spec) {
    console.error(
      `Error: Unsupported framework '${framework}'. Only 'playwright', 'cypress', and 'puppeteer' are supported.`,
    );
    process.exit(1);
  }

  let isDryRun = false;
  let targetDir = ".";

  for (let i = 1; i < args.length; i++) {
    if (args[i] === "--dry-run") {
      isDryRun = true;
    } else if (args[i] === "--dir" && i + 1 < args.length) {
      targetDir = args[++i];
    }
  }

  const pattern = spec.pattern;
  console.log(`🔍 Searching for ${framework} tests in ${targetDir}...`);
  let files = findFiles(targetDir, pattern);
  if (framework === "puppeteer") {
    // Playwright specs share the extension, so keep only files that import puppeteer.
    files = files.filter((file) => readFileSync(file, "utf8").includes("puppeteer"));
  }

  if (files.length === 0) {
    console.log(`No files found matching ${pattern}.`);
    return;
  }

  console.log(`Found ${files.length} file(s) to migrate.`);

  let successCount = 0;
  let skipCount = 0;
  let errorCount = 0;
  const blockers = [];

  for (const file of files) {
    console.log(`\n📄 Processing: ${file}`);
    try {
      const code = readFileSync(file, "utf8");

      for (const api of BLOCKERS[framework]) {
        if (code.includes(api)) {
          const name = api.slice(0, -1);
          console.log(`   ⚠️ Blocker: ${name} has no TurboSheet equivalent yet.`);
          blockers.push(`${file}: ${name}`);
        }
      }

      const newCode = spec.transform(code, file);

      if (code === newCode) {
        console.log("   ⏭️ No changes needed.");
        skipCount++;
        continue;
      }

      if (isDryRun) {
        console.log("   👀 [DRY RUN] Would write:");
        console.log("--- BEGIN ---");
        console.log(newCode);
        console.log("--- END ---");
      } else {
        writeFileSync(file, newCode, "utf8");
        console.log("   ✅ Migrated successfully.");
      }
      successCount++;
    } catch (e) {
      console.error(`   ❌ Error migrating ${file}:`, e.message);
      errorCount++;
    }
  }

  console.log("\n📊 Migration Summary:");
  console.log(`  Processed: ${files.length}`);
  console.log(`  Migrated:  ${successCount}`);
  console.log(`  Skipped:   ${skipCount}`);
  console.log(`  Errors:    ${errorCount}`);
  console.log(`  Blockers:  ${blockers.length}`);

  if (isDryRun) {
    console.log("\n⚠️ This was a dry run. No files were modified.");
  } else {
    console.log(
      "\n✨ Migration complete! Please review the changes manually and fix any // TODO: migration warnings.",
    );
  }
}

module.exports = { runMigrate };
