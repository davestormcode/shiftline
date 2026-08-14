export type DepartureCountdown = {
  state: "normal" | "warning" | "urgent" | "zero" | "overdue";
  label: string;
  value: string;
};

export function departureCountdown(departureAt: string, now = new Date()): DepartureCountdown {
  const difference = new Date(departureAt).getTime() - now.getTime();
  const absoluteMinutes = Math.floor(Math.abs(difference) / 60_000);
  const hours = Math.floor(absoluteMinutes / 60);
  const minutes = absoluteMinutes % 60;
  const value = `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;

  if (difference <= -60_000) return { state: "overdue", label: "SITE DEPARTURE OVERDUE", value };
  if (difference <= 0) return { state: "zero", label: "TIME TO LEAVE SITE", value: "" };
  if (difference < 15 * 60_000) return { state: "urgent", label: "WE LEAVE SITE IN", value };
  if (difference < 60 * 60_000) return { state: "warning", label: "WE LEAVE SITE IN", value };
  return { state: "normal", label: "WE LEAVE SITE IN", value };
}
