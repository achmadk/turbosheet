#!/usr/bin/env node
/**
 * Fail when a public claim has no evidence, or when a stale performance or
 * maturity claim reappears in README, PROGRESS, or package.json.
 *
 * Usage:
 *   node scripts/check-claims.mjs
 */

import { readFileSync, readdirSync } from "node:fs";

const failures = [];
const claims = readFileSync("CLAIMS.md", "utf8");

const rows = claims.split("\n").filter((line) => /^\|\s*C-[A-Z0-9-]+\s*\|/.test(line));
if (rows.length === 0) failures.push("CLAIMS.md has no claim rows");

const ids = new Set();
for (const row of rows) {
  const cells = row
    .split("|")
    .slice(1, -1)
    .map((cell) => cell.trim());
  const [id, claim, evidence, verified] = cells;
  if (ids.has(id)) failures.push(`duplicate claim id: ${id}`);
  ids.add(id);
  if (!evidence || /TBD|TODO|unverified/i.test(evidence)) {
    failures.push(`${id} has no evidence`);
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(verified ?? "")) {
    failures.push(`${id} has no verification date`);
  }
  if (claim && /3x faster|50% less memory|zero-copy|no JSON-RPC/i.test(claim)) {
    failures.push(`${id} repeats an unmeasured performance claim`);
  }
}

const readme = readFileSync("README.md", "utf8");
const progress = readFileSync("PROGRESS.md", "utf8");
const landing = readFileSync("landing-page/index.html", "utf8");
const pkg = JSON.parse(readFileSync("package.json", "utf8"));

for (const [name, text] of [
  ["README.md", readme],
  ["PROGRESS.md", progress],
  ["landing-page/index.html", landing],
  ["package.json description", pkg.description ?? ""],
]) {
  if (
    /\b3x faster\b|\b50% less memory\b|\bzero-copy\b|no JSON-RPC|eliminates? (the )?traditional JSON-RPC|\bMature\b|~?\d+% complete/i.test(
      text,
    )
  ) {
    failures.push(`${name} contains an unbacked performance, maturity, or completion claim`);
  }
}

// Documents that describe migration carry the same rule as README: no speed or
// memory advantage unless a CLAIMS.md row points at a recorded run.
for (const name of readdirSync("docs")) {
  if (!name.endsWith(".md") || !/migration/i.test(name)) continue;
  const text = readFileSync(`docs/${name}`, "utf8");
  if (
    /high-performance|blazing|lightning|\bx faster\b|\d+ ?x faster|faster than|speed advantage|less memory/i.test(
      text,
    )
  ) {
    failures.push(`docs/${name} states an unbacked performance advantage`);
  }
}

if (!readme.includes("CLAIMS.md") || !readme.includes("STATUS.md")) {
  failures.push("README.md must link to CLAIMS.md and STATUS.md");
}
if (!progress.includes("CLAIMS.md") || !progress.includes("STATUS.md")) {
  failures.push("PROGRESS.md must link to CLAIMS.md and STATUS.md");
}

if (failures.length > 0) {
  console.error(failures.join("\n"));
  process.exit(1);
}
console.log(`CLAIMS_OK (${rows.length} claims)`);
