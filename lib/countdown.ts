export type DepartureCountdown = {
  state: "normal" | "warning" | "urgent" | "zero" | "overdue";
  label: string;
  value: string;
};

export function departureCountdown(departureAt: string, now = new Date()): DepartureCountdown {
  const difference = new Date(departureAt).getTime() - now.getTime();
  const absoluteMinutes = Math.floor(Math.abs(difference) / 60_000);
  const days = Math.floor(absoluteMinutes / 1440);
  const hours = Math.floor(absoluteMinutes / 60) % 24;
  const minutes = absoluteMinutes % 60;
  const value = [days && `${days}d`, hours && `${hours}h`, minutes && `${minutes}m`].filter(Boolean).join(" ") || "under a minute";

  if (difference <= -60_000) return { state: "overdue", label: "Past ready time by", value };
  if (difference <= 0) return { state: "zero", label: "Ready time reached", value: "" };
  if (difference < 15 * 60_000) return { state: "urgent", label: "Ready in", value };
  if (difference < 60 * 60_000) return { state: "warning", label: "Ready in", value };
  return { state: "normal", label: "Ready in", value };
}

export function displayDepartureCountdown(departureAt: string | null, now: Date) {
  const departure = departureAt ? new Date(departureAt).getTime() : NaN;
  if (!Number.isFinite(departure)) return { label: "Leave site in", value: "Not set", overdue: false };
  const difference = departure - now.getTime();
  const minutes = difference > 0 ? Math.ceil(difference / 60_000) : Math.floor(-difference / 60_000);
  return {
    label: difference > 0 ? "Leave site in" : difference === 0 ? "Leave site now" : "Past departure by",
    value: `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, "0")}m`,
    overdue: difference < 0,
  };
}
