"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { COMPLETED_EXIT_MS, COMPLETED_HOLD_MS, COMPLETED_PAINT_MS, completionPhase, completionTime, newCompletions } from "@/lib/display-completion";
import type { TrialBoard, TrialTask } from "./model";

export type DisplayJob = {
  task: TrialTask;
  number: number;
  phase: "pending" | "done" | "leaving";
  paintStartedAt?: number;
  paintDelay: number;
  exitDelay: number;
};

export default function useDisplayJobs(board: TrialBoard): DisplayJob[] {
  const tasks = useMemo(() => board.tasks.filter(task => task.day === board.activeDay), [board.tasks, board.activeDay]);
  const previous = useRef<{ day: string; tasks: TrialTask[] } | null>(null);
  const painting = useRef(new Map<string, number>());
  const [frame, setFrame] = useState({ now: 0, painting: new Map<string, number>() });

  useEffect(() => {
    const now = Date.now();
    if (previous.current?.day !== board.activeDay) painting.current.clear();
    const before = previous.current?.day === board.activeDay ? previous.current.tasks : null;
    for (const task of newCompletions(before, tasks, now)) painting.current.set(task.id, now);
    previous.current = { day: board.activeDay, tasks };
    const doneIds = new Set(tasks.filter(task => task.done).map(task => task.id));
    for (const id of painting.current.keys()) if (!doneIds.has(id)) painting.current.delete(id);

    let timer: number;
    const update = () => {
      window.clearTimeout(timer);
      const current = Date.now();
      for (const [id, started] of painting.current) {
        if (current >= started + COMPLETED_PAINT_MS) painting.current.delete(id);
      }
      setFrame({ now: current, painting: new Map(painting.current) });
      const boundaries = tasks.flatMap(task => {
        const end = completionTime(task) + COMPLETED_HOLD_MS;
        return Number.isFinite(end) ? [end, end + COMPLETED_EXIT_MS] : [];
      });
      for (const started of painting.current.values()) boundaries.push(started + COMPLETED_PAINT_MS);
      const next = Math.min(...boundaries.filter(boundary => boundary > current));
      if (Number.isFinite(next)) timer = window.setTimeout(update, Math.min(next - current + 10, 2_147_483_647));
    };
    timer = window.setTimeout(update, 0);
    document.addEventListener("visibilitychange", update);
    return () => { window.clearTimeout(timer); document.removeEventListener("visibilitychange", update); };
  }, [tasks, board.activeDay]);

  return useMemo(() => tasks.flatMap((task, index) => {
    const phase = completionPhase(task, frame.now);
    if (phase === "hidden") return [];
    return [{ task, number: index + 1, phase, paintStartedAt: frame.painting.get(task.id),
      paintDelay: Math.min(0, (frame.painting.get(task.id) ?? frame.now) - frame.now),
      exitDelay: phase === "leaving" ? Math.min(0, completionTime(task) + COMPLETED_HOLD_MS - frame.now) : 0 }];
  }), [tasks, frame]);
}
