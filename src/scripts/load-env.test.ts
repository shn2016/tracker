import { mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { findProjectRoot, loadProjectEnv } from "@/scripts/load-env";

describe("load-env", () => {
  let root: string;
  const keys = ["TRACKER_TEST_LOCAL", "TRACKER_TEST_SHARED", "TRACKER_TEST_PRESET"];

  beforeEach(async () => {
    root = await mkdtemp(path.join(await realpath(tmpdir()), "tracker-env-"));
    await mkdir(path.join(root, "nested", "deeper"), { recursive: true });
    await Promise.all([
      writeFile(path.join(root, "package.json"), "{}"),
      writeFile(
        path.join(root, ".env.local"),
        "TRACKER_TEST_LOCAL=local\nTRACKER_TEST_SHARED=from-local\nTRACKER_TEST_PRESET=file\n",
      ),
      writeFile(path.join(root, ".env"), "TRACKER_TEST_SHARED=from-env\n"),
    ]);
  });

  afterEach(async () => {
    for (const key of keys) {
      delete process.env[key];
    }
    await rm(root, { force: true, recursive: true });
  });

  it("finds the project root from a nested directory", () => {
    expect(findProjectRoot(path.join(root, "nested", "deeper"))).toBe(root);
    expect(findProjectRoot(root)).toBe(root);
  });

  it("loads .env.local over .env, without overriding the environment", () => {
    process.env.TRACKER_TEST_PRESET = "environment";

    loadProjectEnv(path.join(root, "nested"));

    expect(process.env.TRACKER_TEST_LOCAL).toBe("local");
    expect(process.env.TRACKER_TEST_SHARED).toBe("from-local");
    expect(process.env.TRACKER_TEST_PRESET).toBe("environment");
  });
});
