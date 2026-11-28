"use client";
import { useEffect, useState } from "react";
import { departureCountdown } from "@/lib/countdown";
import { londonLeaveTime } from "@/lib/london-time";

type Props = { archived?: boolean; pmName?: string; departureAt?: string | null };
export default function EventInfo({ archived, pmName, departureAt }: Props) {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    if (!departureAt) return;
    const first = window.setTimeout(() => setNow(new Date()), 0);
    const interval = window.setInterval(() => setNow(new Date()), 30_000);
    return () => { window.clearTimeout(first); window.clearInterval(interval); };
  }, [departureAt]);
  const time = now && departureAt && !archived ? departureCountdown(departureAt, now) : null;
  const details = [
    archived && "Archived · Read only",
    pmName && `PM: ${pmName}`,
    departureAt && `Leave site at ${londonLeaveTime(departureAt)}`,
    time && `${time.label.toLowerCase()} ${time.value}`.trim(),
  ].filter(Boolean);
  return details.length ? <p className="event-board-info">{details.join(" · ")}</p> : null;
}
