#!/usr/bin/env node
/**
 * Check that every main OpenSpec capability spec has a real Purpose section
 * and a Requirements section with at least one requirement.
 *
 * Usage:
 *   node scripts/check-spec-structure.mjs            # checks openspec/specs
 *   node scripts/check-spec-structure.mjs <path>...  # checks files or directories
 *
 * OpenSpec validates change deltas separately; this check is for the main
 * capability tree, where a missing Purpose or Requirements section silently
 * produces an invalid spec-of-record.
 */

import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";

const DEFAULT_ROOT = "openspec/specs";
const PURPOSE_PLACEHOLDER = /^(?:TBD|TODO)\b|\[brief purpose\]|Update Purpose after archive/i;

function collectSpecFiles(inputPath, out) {
  const absolute = resolve(inputPath);
  let stats;

  try {
    stats = statSync(absolute);
  } catch {
    return out;
  }

  if (stats.isDirectory()) {
    for (const entry of readdirSync(absolute, { withFileTypes: true })) {
      if (entry.name === "node_modules" || entry.name === ".git") continue;
      const child = join(absolute, entry.name);
      if (entry.isDirectory()) collectSpecFiles(child, out);
      else if (entry.isFile() && entry.name === "spec.md") out.push(child);
    }
  } else if (stats.isFile()) {
    out.push(absolute);
  }

  return out;
}

function readSection(content, heading) {
  const headingPattern = new RegExp(`^## ${heading}\\s*$`, "m");
  const match = headingPattern.exec(content);
  if (!match) return null;

  const body = content.slice(match.index + match[0].length);
  const nextHeading = body.search(/^##\s+/m);
  return (nextHeading === -1 ? body : body.slice(0, nextHeading)).trim();
}

function checkSpecContent(content) {
  const errors = [];

  const purpose = readSection(content, "Purpose");
  if (purpose === null) errors.push('missing "## Purpose" section');
  else if (purpose.length === 0) errors.push('"## Purpose" section is empty');
  else if (PURPOSE_PLACEHOLDER.test(purpose)) errors.push('"## Purpose" is still a placeholder');

  const requirements = readSection(content, "Requirements");
  if (requirements === null) errors.push('missing "## Requirements" section');
  else if (!/^### Requirement:\s+\S/m.test(requirements)) {
    errors.push('"## Requirements" has no "### Requirement:" entries');
  }

  return errors;
}

function main() {
  const inputs = process.argv.length > 2 ? process.argv.slice(2) : [DEFAULT_ROOT];
  const files = [...new Set(inputs.flatMap((input) => collectSpecFiles(input, [])))].sort((a, b) =>
    a.localeCompare(b),
  );

  if (files.length === 0) {
    console.error(`No spec.md files found in: ${inputs.join(", ")}`);
    process.exit(2);
  }

  let failures = 0;
  for (const file of files) {
    const errors = checkSpecContent(readFileSync(file, "utf8"));
    if (errors.length === 0) continue;

    failures += 1;
    console.error(`✗ ${relative(process.cwd(), file)}`);
    for (const error of errors) console.error(`  - ${error}`);
  }

  if (failures > 0) {
    console.error(`\nSpec structure check failed: ${failures}/${files.length} spec(s) invalid.`);
    process.exit(1);
  }

  console.log(`Spec structure check passed: ${files.length} spec(s) checked.`);
}

main();
