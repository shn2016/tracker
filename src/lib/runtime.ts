import { getPool } from "@/lib/db/pool";
import { PostgresTrackerRepository } from "@/lib/repository/postgres";
import type { TrackerRepository } from "@/lib/repository/types";
import { PriceTrackerService } from "@/lib/tracker-service";

let repository: TrackerRepository | undefined;

/**
 * The process-wide repository. It must be a singleton: the service shares in-flight
 * refreshes per repository instance.
 */
export function getTrackerRepository(): TrackerRepository {
  repository ??= new PostgresTrackerRepository(getPool());
  return repository;
}

export function getTrackerService(): PriceTrackerService {
  return new PriceTrackerService(getTrackerRepository());
}
