import { createSevenZipError } from "./errors";
import type { SevenZipCommonOptions, SevenZipResult } from "./types";

let callbackFailureReported = false;

/**
 * Runs a user callback without letting a throwing callback break the child
 * process plumbing. The first failure is surfaced as a process warning so it
 * does not go unnoticed, later ones are dropped to avoid a warning flood.
 */
export function invokeSafely(callback: () => void): void {
  try {
    callback();
  } catch (cause) {
    if (callbackFailureReported) return;
    callbackFailureReported = true;
    process.emitWarning(cause as Error, "SevenZipCallbackWarning");
  }
}

/**
 * Handles exit code 1. Uses `onWarning` when the caller provided one,
 * otherwise emits a process warning; in both cases the call still resolves.
 */
export function reportSevenZipWarning(
  result: SevenZipResult,
  options: SevenZipCommonOptions = {},
): void {
  if (options.onWarning) {
    invokeSafely(() => options.onWarning!(result));
    return;
  }

  const { message } = createSevenZipError(result);
  process.emitWarning(
    `7-Zip exited with code ${result.exitCode}: ${message}`,
    "SevenZipWarning",
  );
}
