import { JsonFileTrackerStore } from "@/lib/local-store";
import { PriceTrackerService } from "@/lib/tracker-service";

let store: JsonFileTrackerStore | undefined;

export function getTrackerStore(): JsonFileTrackerStore {
  if (!store) {
    store = new JsonFileTrackerStore();
    // Logged once per process, so it's easy to confirm the web app and the
    // check-prices script use the same file.
    console.info(`[tracker] Data file: ${store.path}`);
  }

  return store;
}

export function getTrackerService(): PriceTrackerService {
  return new PriceTrackerService(getTrackerStore());
}
