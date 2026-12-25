import { JsonFileTrackerStore } from "@/lib/local-store";
import { PriceTrackerService } from "@/lib/tracker-service";

let store: JsonFileTrackerStore | undefined;

export function getTrackerStore(): JsonFileTrackerStore {
  store ??= new JsonFileTrackerStore();
  return store;
}

export function getTrackerService(): PriceTrackerService {
  return new PriceTrackerService(getTrackerStore());
}
