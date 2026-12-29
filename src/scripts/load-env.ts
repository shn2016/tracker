import { existsSync } from "node:fs";
import path from "node:path";

/** The nearest directory at or above `start` that has a package.json. */
export function findProjectRoot(start: string): string | undefined {
  let directory = path.resolve(start);
  while (true) {
    if (existsSync(path.join(directory, "package.json"))) {
      return directory;
    }

    const parent = path.dirname(directory);
    if (parent === directory) {
      return undefined;
    }

    directory = parent;
  }
}

/**
 * Loads the same env files Next.js loads for the web app (from the project root, so a
 * script started from another directory still finds them), so DATABASE_URL and the rest
 * of the config match. Variables already set in the environment win.
 */
export function loadProjectEnv(cwd: string = process.cwd()): void {
  const projectRoot = findProjectRoot(cwd) ?? cwd;
  for (const file of [".env.local", ".env"]) {
    const envPath = path.join(projectRoot, file);
    if (existsSync(envPath)) {
      process.loadEnvFile(envPath);
    }
  }
}
