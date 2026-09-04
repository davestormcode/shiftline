export type RefreshFreshness = {
  state: "live" | "stale";
  label: string;
};

export function refreshFreshness(lastUpdatedAt: number | null, now = Date.now()): RefreshFreshness {
  if (lastUpdatedAt === null) return { state: "stale", label: "Waiting for first update" };

  const elapsedSeconds = Math.max(0, Math.floor((now - lastUpdatedAt) / 1_000));
  if (elapsedSeconds < 15) return { state: "live", label: "Updated just now" };
  if (elapsedSeconds < 60) return { state: "live", label: `Updated ${elapsedSeconds}s ago` };

  const elapsedMinutes = Math.floor(elapsedSeconds / 60);
  if (elapsedMinutes < 2) return { state: "live", label: "Updated 1 min ago" };
  return { state: "stale", label: `Stale · updated ${elapsedMinutes} min ago` };
}
