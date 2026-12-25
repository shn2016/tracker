import { mkdir, open, readFile, rename, stat, unlink } from "node:fs/promises";
import path from "node:path";

import { EMPTY_TRACKER_DATA, type TrackerData } from "@/lib/domain";

export type TrackerStore = {
  read(): Promise<TrackerData>;
  update<T>(mutator: (data: TrackerData) => T | Promise<T>): Promise<T>;
};

export class JsonFileTrackerStore implements TrackerStore {
  private writeQueue: Promise<unknown> = Promise.resolve();
  private readonly lockPath: string;

  constructor(private readonly filePath = getDefaultDataPath()) {
    this.lockPath = `${filePath}.lock`;
  }

  async read(): Promise<TrackerData> {
    await this.ensureFile();
    const raw = await readFile(this.filePath, "utf8");
    return normalizeData(JSON.parse(raw));
  }

  async update<T>(mutator: (data: TrackerData) => T | Promise<T>): Promise<T> {
    const run = this.writeQueue.then(async () => {
      return this.withFileLock(async () => {
        await this.ensureFileUnlocked();
        const data = await this.readExisting();
        const result = await mutator(data);
        await this.write(data);
        return result;
      });
    });

    this.writeQueue = run.catch(() => undefined);
    return run;
  }

  private async write(data: TrackerData): Promise<void> {
    await mkdir(path.dirname(this.filePath), { recursive: true });
    const tempPath = `${this.filePath}.${process.pid}.${crypto.randomUUID()}.tmp`;
    const handle = await open(tempPath, "w");
    try {
      await handle.writeFile(`${JSON.stringify(data, null, 2)}\n`, "utf8");
      await handle.sync();
    } finally {
      await handle.close();
    }

    await rename(tempPath, this.filePath);
    await syncDirectory(path.dirname(this.filePath));
  }

  private async ensureFile(): Promise<void> {
    try {
      await readFile(this.filePath, "utf8");
    } catch (error) {
      if (!isMissingFileError(error)) {
        throw error;
      }

      await this.withFileLock(() => this.ensureFileUnlocked());
    }
  }

  private async ensureFileUnlocked(): Promise<void> {
    try {
      await readFile(this.filePath, "utf8");
    } catch (error) {
      if (!isMissingFileError(error)) {
        throw error;
      }

      await this.write(structuredClone(EMPTY_TRACKER_DATA));
    }
  }

  private async readExisting(): Promise<TrackerData> {
    const raw = await readFile(this.filePath, "utf8");
    return normalizeData(JSON.parse(raw));
  }

  private async withFileLock<T>(operation: () => Promise<T>): Promise<T> {
    await mkdir(path.dirname(this.filePath), { recursive: true });
    const lockHandle = await acquireFileLock(this.lockPath);

    try {
      return await operation();
    } finally {
      await lockHandle.close();
      await unlink(this.lockPath).catch((error: unknown) => {
        if (!isMissingFileError(error)) {
          throw error;
        }
      });
    }
  }
}

const LOCK_RETRY_MS = 20;
const LOCK_TIMEOUT_MS = 5_000;
const LOCK_STALE_MS = 30_000;

async function acquireFileLock(lockPath: string): Promise<Awaited<ReturnType<typeof open>>> {
  const startedAt = Date.now();

  while (true) {
    try {
      const handle = await open(lockPath, "wx");
      await handle.writeFile(
        JSON.stringify({
          pid: process.pid,
          createdAt: new Date().toISOString(),
        }),
        "utf8",
      );
      return handle;
    } catch (error) {
      if (!isFileExistsError(error)) {
        throw error;
      }

      await removeStaleLock(lockPath);
      if (Date.now() - startedAt > LOCK_TIMEOUT_MS) {
        throw new Error(`Timed out waiting for tracker data lock: ${lockPath}`);
      }

      await sleep(LOCK_RETRY_MS);
    }
  }
}

async function removeStaleLock(lockPath: string): Promise<void> {
  try {
    const stats = await stat(lockPath);
    if (Date.now() - stats.mtimeMs > LOCK_STALE_MS) {
      await unlink(lockPath);
    }
  } catch (error) {
    if (!isMissingFileError(error)) {
      throw error;
    }
  }
}

async function syncDirectory(directoryPath: string): Promise<void> {
  const handle = await open(directoryPath, "r");
  try {
    await handle.sync();
  } finally {
    await handle.close();
  }
}

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

export function getDefaultDataPath(): string {
  const configuredPath = process.env.TRACKER_DATA_FILE;

  if (configuredPath) {
    return path.isAbsolute(configuredPath)
      ? configuredPath
      : path.join(/* turbopackIgnore: true */ process.cwd(), configuredPath);
  }

  return path.join(process.cwd(), "data", "tracker.local.json");
}

function normalizeData(data: unknown): TrackerData {
  if (!isRecord(data)) {
    return structuredClone(EMPTY_TRACKER_DATA);
  }

  return {
    version: 1,
    products: Array.isArray(data.products) ? data.products : [],
    priceHistory: Array.isArray(data.priceHistory) ? data.priceHistory : [],
    notifications: Array.isArray(data.notifications) ? data.notifications : [],
  };
}

function isMissingFileError(error: unknown): boolean {
  return isRecord(error) && error.code === "ENOENT";
}

function isFileExistsError(error: unknown): boolean {
  return isRecord(error) && error.code === "EEXIST";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
