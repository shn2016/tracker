const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

export function formatBriefRelativeTime(
  isoDate: string,
  now: Date = new Date(),
): string {
  const diffMs = new Date(isoDate).getTime() - now.getTime();

  if (!Number.isFinite(diffMs) || diffMs <= 0) {
    return "Due";
  }

  if (diffMs < MINUTE_MS) {
    return "<1m";
  }

  if (diffMs < HOUR_MS) {
    return `${Math.ceil(diffMs / MINUTE_MS)}m`;
  }

  if (diffMs < DAY_MS) {
    return `${Math.ceil(diffMs / HOUR_MS)}h`;
  }

  return `${Math.ceil(diffMs / DAY_MS)}d`;
}
