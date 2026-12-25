import { EMPTY_TRACKER_DATA, type TrackerData } from "@/lib/domain";
import type { TrackerStore } from "@/lib/local-store";

export class MemoryTrackerStore implements TrackerStore {
  private data: TrackerData;

  constructor(seed: TrackerData = structuredClone(EMPTY_TRACKER_DATA)) {
    this.data = structuredClone(seed);
  }

  async read(): Promise<TrackerData> {
    return structuredClone(this.data);
  }

  async update<T>(mutator: (data: TrackerData) => T | Promise<T>): Promise<T> {
    const draft = structuredClone(this.data);
    const result = await mutator(draft);
    this.data = draft;
    return result;
  }
}
