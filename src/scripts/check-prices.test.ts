import { execFile } from "node:child_process";
import { mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import { describe, expect, it } from "vitest";

const exec = promisify(execFile);
const projectRoot = fileURLToPath(new URL("../../", import.meta.url));

describe("check-prices CLI", () => {
  it("uses the project data file configured in .env.local from a nested directory", async () => {
    const root = await mkdtemp(path.join(await realpath(tmpdir()), "tracker-cli-"));
    const nested = path.join(root, "scripts");
    const dataFile = path.join(root, "prices.json");
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      TSX_TSCONFIG_PATH: path.join(projectRoot, "tsconfig.json"),
    };
    delete env.TRACKER_DATA_FILE;

    try {
      await mkdir(nested);
      await Promise.all([
        writeFile(path.join(root, "package.json"), '{"type":"module"}'),
        writeFile(path.join(root, ".env.local"), "TRACKER_DATA_FILE=prices.json\n"),
        writeFile(path.join(root, ".env"), "TRACKER_DATA_FILE=fallback.json\n"),
        writeFile(dataFile, JSON.stringify({
          version: 1,
          products: [],
          priceHistory: [],
          notifications: [],
        })),
      ]);

      const { stdout, stderr } = await exec(process.execPath, [
        "--import",
        import.meta.resolve("tsx"),
        path.join(projectRoot, "src/scripts/check-prices.ts"),
      ], { cwd: nested, env, timeout: 5_000 });

      const [dataFileLog, ...report] = stdout.trim().split("\n");
      expect(dataFileLog).toBe(`[tracker] Data file: ${dataFile}`);
      expect(JSON.parse(report.join("\n"))).toEqual({
        dataFile,
        checked: 0,
        failed: [],
        succeeded: [],
      });
      expect(stderr).toBe("");
    } finally {
      await rm(root, { force: true, recursive: true });
    }
  });
});
