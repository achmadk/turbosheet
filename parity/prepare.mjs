import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ensureDir, isMain, readJson, root, run, sha256, suiteByName, workRoot } from "./lib.mjs";

export function installBase(_suite, dir) {
  const lock = join(dir, "package-lock.json");
  run("npm", [existsSync(lock) ? "ci" : "install", "--no-audit", "--no-fund"], { cwd: dir });
  run("npx", ["--no-install", "playwright", "install", "chromium"], { cwd: dir, timeout: 900_000 });
}

/** Rewrite only package.json so the pinned sources keep importing `@playwright/test`. */
export function applySeam(suite, dir) {
  const packDir = ensureDir(join(workRoot, "pack"));
  const packed = run("npm", ["pack", join(root, "parity", "shim"), "--pack-destination", packDir], {
    cwd: dir,
  })
    .stdout.trim()
    .split("\n")
    .at(-1);
  const tarball = join(packDir, packed);

  const packagePath = join(dir, "package.json");
  const lockPath = join(dir, "package-lock.json");
  const lockBefore = existsSync(lockPath) ? sha256(lockPath) : null;
  const pkg = readJson(packagePath);
  const section = pkg.devDependencies?.["@playwright/test"] ? "devDependencies" : "dependencies";
  if (!pkg[section]?.["@playwright/test"]) {
    throw new Error("suite does not depend on @playwright/test; the seam would be a no-op");
  }
  pkg[section]["@playwright/test"] = `file:${tarball}`;
  pkg["tsheet-config"] = suite.tsheetConfig;
  writeFileSync(packagePath, `${JSON.stringify(pkg, null, 2)}\n`);

  run("npm", ["install", "--no-package-lock", "--no-audit", "--no-fund"], { cwd: dir });
  if (lockBefore && sha256(lockPath) !== lockBefore) {
    throw new Error("package-lock.json changed while applying the seam");
  }
  return { tarball, packagePath };
}

if (isMain(import.meta.url)) {
  const suites = readJson(join(root, "parity", "suites.json"));
  const name = process.argv[2] ?? suites.suites[0].name;
  const suite = suiteByName(suites, name);
  const dir = join(workRoot, suite.name);
  const action = process.argv[3] ?? "install";
  if (action === "install") installBase(suite, dir);
  else if (action === "seam") applySeam(suite, dir);
  else throw new Error(`unknown action '${action}'; use install or seam`);
  console.log(`${action} complete for ${name}`);
}
