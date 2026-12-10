/**
 * Real ES-module loading for worker fixtures.
 *
 * The loader imports the file through Node's native module loader. It never
 * rewrites source and never evaluates a string. Unsupported syntax fails the
 * file with an actionable collection error instead of silently skipping it.
 */

import { pathToFileURL } from "node:url";
import { isAbsolute, resolve } from "node:path";
import type { CollectedDefinitions } from "./registry.ts";
import { collectedDefinitions, resetRegistry } from "./registry.ts";

export type CollectionFailureKind =
  | "read"
  | "parse"
  | "transform"
  | "import"
  | "topLevelThrow"
  | "noTests";

export class CollectionFailure extends Error {
  readonly kind: CollectionFailureKind;
  readonly file: string;

  constructor(kind: CollectionFailureKind, file: string, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "CollectionFailure";
    this.kind = kind;
    this.file = file;
  }
}

export interface LoadedFile extends CollectedDefinitions {
  file: string;
}

export async function loadFile(file: string): Promise<LoadedFile> {
  const absolute = isAbsolute(file) ? file : resolve(file);
  resetRegistry();

  try {
    const url = `${pathToFileURL(absolute).href}?turbosheet=${Date.now()}-${Math.random()}`;
    await import(/* @vite-ignore */ url);
  } catch (error) {
    throw collectionFailure(absolute, error);
  }

  const definitions = collectedDefinitions();
  if (definitions.tests.length === 0) {
    throw new CollectionFailure(
      "noTests",
      absolute,
      `no tests were collected from ${absolute}; a test file must register at least one test`,
    );
  }

  return { file: absolute, ...definitions };
}

function collectionFailure(file: string, error: unknown): CollectionFailure {
  const code =
    typeof error === "object" && error !== null && "code" in error ? String(error.code) : "";
  const message = error instanceof Error ? error.message : String(error);
  const stack = error instanceof Error ? (error.stack ?? "") : "";
  const detail = stack ? `${message}\n${stack}` : message;

  if (isUnsupportedSyntax(code, message, stack)) {
    return new CollectionFailure(
      "transform",
      file,
      `Unsupported syntax in ${file}: ${message}. Phase 0 supports erasable TypeScript only; ` +
        `precompile JSX, decorators, or other non-erasable syntax before loading this file.`,
      { cause: error },
    );
  }

  if (
    error instanceof SyntaxError ||
    code === "ERR_PARSE_ERROR" ||
    code === "ERR_INVALID_TYPESCRIPT_SYNTAX" ||
    /unexpected token|expected .* but found|parse error/i.test(message)
  ) {
    return new CollectionFailure("parse", file, `cannot parse ${file}: ${detail}`, {
      cause: error,
    });
  }

  if (
    code === "ERR_MODULE_NOT_FOUND" ||
    code === "ERR_UNSUPPORTED_DIR_IMPORT" ||
    code === "ERR_UNKNOWN_FILE_EXTENSION"
  ) {
    return new CollectionFailure("import", file, `cannot import ${file}: ${detail}`, {
      cause: error,
    });
  }

  return new CollectionFailure(
    "topLevelThrow",
    file,
    `top-level code threw while importing ${file}: ${detail}`,
    { cause: error },
  );
}

function isUnsupportedSyntax(code: string, message: string, stack: string): boolean {
  return (
    code === "ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX" ||
    code === "ERR_UNKNOWN_FILE_EXTENSION" ||
    /jsx|decorator|typescript syntax|erasableSyntaxOnly/i.test(message) ||
    (message === "Invalid or unexpected token" && /^\s*@/m.test(stack))
  );
}
