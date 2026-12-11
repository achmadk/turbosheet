/**
 * `test.step` recording. Steps nest in call order, carry their duration, and
 * rethrow a failure so the test still fails.
 */

import type { TestStep } from "./protocol.ts";

interface PendingStep {
  title: string;
  category: string;
  durationMs: number;
  error?: { message: string; stack?: string | null } | null;
  steps: PendingStep[];
}

let roots: PendingStep[] = [];
let open: PendingStep[] = [];

export function resetStepStack(): void {
  roots = [];
  open = [];
}

export function collectSteps(): TestStep[] {
  return roots;
}

function toTestError(error: unknown): { message: string; stack?: string | null } {
  if (error instanceof Error) return { message: error.message, stack: error.stack ?? null };
  return { message: String(error) };
}

export async function runStep<T>(title: string, body: () => T | Promise<T>): Promise<T> {
  const siblings = open.length > 0 ? open[open.length - 1].steps : roots;
  const step: PendingStep = { title, category: "test.step", durationMs: 0, steps: [] };
  siblings.push(step);
  open.push(step);

  const started = performance.now();
  try {
    return await body();
  } catch (error) {
    step.error = toTestError(error);
    throw error;
  } finally {
    step.durationMs = Math.round(performance.now() - started);
    open.pop();
  }
}
