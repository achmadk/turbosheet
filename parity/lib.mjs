import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const root = dirname(dirname(fileURLToPath(import.meta.url)));
export const workRoot = join(root, "parity", ".work");

export function suiteByName(suites, name) {
  const suite = suites.suites.find((candidate) => candidate.name === name);
  if (!suite) {
    throw new Error(
      `unknown suite '${name}'; available: ${suites.suites.map((s) => s.name).join(", ")}`,
    );
  }
  return suite;
}

export function checkoutDir(suite) {
  return join(workRoot, suite.name);
}

export function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: options.cwd,
    env: { ...process.env, ...options.env },
    encoding: "utf8",
    timeout: options.timeout ?? 600_000,
    maxBuffer: 64 * 1024 * 1024,
  });
  if (result.error) {
    throw new Error(`${command} ${args.join(" ")} failed: ${result.error.message}`);
  }
  if (options.allowFailure !== true && result.status !== 0) {
    throw new Error(
      `${command} ${args.join(" ")} exited ${result.status}\n${result.stdout ?? ""}\n${result.stderr ?? ""}`.trim(),
    );
  }
  return result;
}

export function git(args, cwd) {
  return run("git", args, { cwd }).stdout.trim();
}

export function readJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

export function writeJson(path, value) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
}

export function sha256(path) {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

export function ensureDir(path) {
  mkdirSync(path, { recursive: true });
  return path;
}

export function isMain(metaUrl) {
  return process.argv[1] !== undefined && pathToFileURL(resolve(process.argv[1])).href === metaUrl;
}

export function relativeTo(base, path) {
  return relative(base, path).split("\\").join("/");
}

export function assertExists(path, label) {
  if (!existsSync(path)) throw new Error(`${label} does not exist: ${path}`);
}
