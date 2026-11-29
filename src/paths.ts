import { join } from "node:path";

/**
 * Directory holding the bundled binaries.
 *
 * It is resolved from the built entry point (`dist/index.mjs` → `../bin`), so
 * this module must stay bundled into a file that lives directly in `dist`;
 * `tsdown` rewrites `import.meta.dirname` to `__dirname` for the CJS build.
 */
export function getBinDir(): string {
  return join(import.meta.dirname, "..", "bin");
}

export function getPath(): string {
  if (process.env.USE_SYSTEM_7Z === "true") {
    return "7z";
  }

  const bin = getBinDir();

  if (process.platform === "win32") {
    return join(bin, "win", process.arch, "7z.exe");
  } else if (process.platform === "darwin") {
    return join(bin, "mac", process.arch, "7zz");
  } else {
    return join(bin, "linux", process.arch, "7zzs");
  }
}

export const path7z = getPath();
export const path7x = join(import.meta.dirname, "7x.sh");
