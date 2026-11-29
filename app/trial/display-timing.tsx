"use client";

import { useEffect, useState } from "react";
import { displayDepartureCountdown } from "@/lib/countdown";
import { londonLeaveTime } from "@/lib/london-time";

export default function DisplayTiming({ departureAt }: { departureAt: string | null }) {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const update = () => setNow(new Date());
    const first = window.setTimeout(update, 0);
    const interval = window.setInterval(update, 1000);
    document.addEventListener("visibilitychange", update);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", update);
    };
  }, []);

  const countdown = now ? displayDepartureCountdown(departureAt, now) : null;
  return <div className="giff-screen-timing">
    <div className="giff-screen-time-card">
      <p>Time</p>
      <time dateTime={now?.toISOString()}>{now ? londonLeaveTime(now.toISOString()) : "--:--"}</time>
    </div>
    <div className="giff-screen-time-card" data-overdue={countdown?.overdue || undefined}>
      <p>{countdown?.label ?? "Leave site in"}</p>
      <strong>{countdown?.value ?? (departureAt ? "--h --m" : "Not set")}</strong>
    </div>
  </div>;
}
