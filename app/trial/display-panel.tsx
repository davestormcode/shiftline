"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { QRCodeSVG } from "qrcode.react";
import StormBrand from "../storm-brand";
import DisplayTiming from "./display-timing";
import StormPainter from "./storm-painter";
import useDisplayJobs, { type DisplayJob } from "./use-display-jobs";
import { progress, type TrialBoard } from "./model";
import "./display-panel.css";

type DisplayProps = {
  board: TrialBoard;
  orientation: "landscape" | "portrait";
  crewUrl: string;
  departureAt: string | null;
};

type ListedJob = DisplayJob;
type Measurements = { available: number; heights: number[] };

function JobRow({ job, measuring = false }: { job: ListedJob; measuring?: boolean }) {
  const { task, number } = job;
  return (
    <div className="giff-screen-row" data-completion={job.phase}
      data-painting={!measuring && job.paintStartedAt !== undefined || undefined}
      style={!measuring ? { animationDelay: `${job.exitDelay}ms`, "--paint-delay": `${job.paintDelay}ms` } as CSSProperties : undefined}>
      {task.done && <span className="giff-screen-green-paint" aria-hidden="true" />}
      <span className="giff-screen-number">{String(number).padStart(2, "0")}</span>
      <span className="giff-screen-job-name">{task.title}
        {task.location && <span className="giff-screen-location"> · {task.location}</span>}
      </span>
      {task.done ? <span className="giff-screen-done">✓ Done</span> : task.waiting && <span className="giff-screen-wait">Waiting</span>}
      {!measuring && job.paintStartedAt !== undefined && <StormPainter key={job.paintStartedAt} />}
    </div>
  );
}

// Fill each page in PM order. Measure wrapped rows at the actual display width,
// then balance the two landscape columns without splitting a job between them.
function paginate(jobs: ListedJob[], columns: number, size: Measurements | null) {
  const available = size?.available ?? (columns === 2 ? 11 : 18);
  const heights = jobs.map((_, index) => size?.heights[index] ?? 1);
  const pages: ListedJob[][][] = [];
  let start = 0;
  while (start < jobs.length) {
    let end = start;
    let split = start;
    for (let column = 0; column < columns && end < jobs.length; column++) {
      const first = end;
      let height = 0;
      while (end < jobs.length && (end === first || height + heights[end] <= available)) {
        height += heights[end++];
      }
      if (column === 0) split = end;
    }
    if (columns === 1) {
      pages.push([jobs.slice(start, end)]);
    } else {
      const pageHeight = heights.slice(start, end).reduce((sum, height) => sum + height, 0);
      let bestDifference = Infinity;
      let left = 0;
      for (let i = start; i < end; i++) {
        left += heights[i];
        const right = pageHeight - left;
        const difference = Math.abs(left - right);
        if (left <= available && right <= available && difference < bestDifference) {
          split = i + 1;
          bestDifference = difference;
        }
      }
      pages.push([jobs.slice(start, split), jobs.slice(split, end)]);
    }
    start = end;
  }
  return pages;
}

function JobQueue({ jobs, orientation }: { jobs: ListedJob[]; orientation: DisplayProps["orientation"] }) {
  const columnCount = orientation === "portrait" ? 1 : 2;
  const queueRef = useRef<HTMLElement>(null);
  const areaRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<Measurements | null>(null);
  const [position, setPosition] = useState(0);

  useEffect(() => {
    const area = areaRef.current;
    const measure = measureRef.current;
    const queue = queueRef.current;
    if (!area || !measure || !queue) return;
    const rows = Array.from(measure.children);
    const observer = new ResizeObserver(() => {
      const available = area.getBoundingClientRect().height;
      if (!available) return;
      const atScale = (scale: number) => {
        measure.style.setProperty("--job-scale", String(scale));
        return { available, heights: rows.map((row) => row.getBoundingClientRect().height) };
      };
      let scale = 1;
      let measured = atScale(scale);
      if (measured.heights.some((height) => !height)) return;
      if (paginate(jobs, columnCount, measured).length > 1) {
        // CSS clamps every job label at 10px. Find the largest layout that fits;
        // only paginate if the entire list cannot fit at that minimum size.
        scale = 0;
        measured = atScale(scale);
        if (paginate(jobs, columnCount, measured).length <= 1) {
          let upper = 1;
          for (let pass = 0; pass < 9; pass++) {
            const candidate = (scale + upper) / 2;
            const candidateSize = atScale(candidate);
            if (paginate(jobs, columnCount, candidateSize).length <= 1) {
              scale = candidate;
              measured = candidateSize;
            } else upper = candidate;
          }
        }
      }
      queue.style.setProperty("--job-scale", String(scale));
      measure.style.removeProperty("--job-scale");
      setSize((old) => old?.available === available && measured.heights.length === old.heights.length &&
        measured.heights.every((height, index) => height === old.heights[index]) ? old : measured);
    });
    observer.observe(area);
    return () => observer.disconnect();
  }, [jobs, columnCount]);

  const pages = useMemo(() => paginate(jobs, columnCount, size), [jobs, columnCount, size]);
  const count = pages.length;
  const page = count ? position % count : 0;
  useEffect(() => {
    if (count < 2) return;
    const timer = window.setInterval(() => setPosition((old) => (old + 1) % count), 15000);
    return () => window.clearInterval(timer);
  }, [count]);

  return (
    <section ref={queueRef} className="giff-screen-queue" aria-label="Job list">
      {count > 1 && <div className="giff-screen-queue-bar">
        <span className="giff-screen-pagination">Page {page + 1} of {count}</span>
      </div>}
      <div className="giff-screen-queue-area" ref={areaRef}>
        <div className="giff-screen-columns">
          {pages[page]?.map((column, index) => (
            <div key={index}>{column.map((job) => <JobRow key={job.task.id} job={job} />)}</div>
          ))}
        </div>
        <div ref={measureRef} className="giff-screen-measure" aria-hidden="true">
          {jobs.map((job) => <JobRow key={job.task.id} job={job} measuring />)}
        </div>
      </div>
    </section>
  );
}

export default function DisplayPanel({ board, orientation, crewUrl, departureAt }: DisplayProps) {
  const jobs = useMemo(() => board.tasks.filter((task) => task.day === board.activeDay)
    .map((task, index) => ({ task, number: index + 1 })), [board.tasks, board.activeDay]);
  const outstanding = useMemo(() => jobs.filter(({ task }) => !task.done), [jobs]);
  const displayJobs = useDisplayJobs(board);
  const waiting = outstanding.filter(({ task }) => task.waiting).length;
  const { done, total, percent } = progress(board, board.activeDay);
  const ready = total - done - waiting;
  const hoursLeft = jobs.reduce((sum, { task }) => sum + (task.done ? 0 : task.people * task.hours), 0);

  return (
    <main className="giff-screen" aria-label={orientation + " event display"}>
      <div className="giff-screen-frame" data-orientation={orientation}>
        <div className="giff-screen-content">
          <header className="giff-screen-header">
            <div className="giff-screen-event">
              <StormBrand />
              <h1>{board.name}</h1>
            </div>
            <DisplayTiming departureAt={departureAt} />
            {crewUrl && <a className="giff-screen-qr" href={crewUrl} aria-label="Open the crew job list">
              <QRCodeSVG value={crewUrl} level="M" size={160} marginSize={4} title="Crew job list QR code" />
              <span>Crew link</span>
            </a>}
          </header>
          <section className="giff-screen-progress" aria-label="Shift progress">
            <div className="giff-screen-progress-line">
              <div><h2>Shift progress</h2><p>{done} of {total} jobs complete</p></div>
              <strong>{percent}<small>%</small></strong>
            </div>
            <progress max={100} value={percent} aria-label="Estimated work completed">{percent}%</progress>
            <div className="giff-screen-stats">
              <span>{ready} ready <b>·</b> {waiting} waiting</span>
              <span>{Number(hoursLeft.toFixed(2))} crew-hours left</span>
            </div>
          </section>
          {displayJobs.length ? <JobQueue key={board.activeDay + orientation} jobs={displayJobs} orientation={orientation} /> : <section className="giff-screen-idle">
            <h2>{total ? "Shift complete" : "No jobs planned for this shift"}</h2>
            {total > 0 && <p>All {total} jobs are complete.</p>}
          </section>}
        </div>
      </div>
    </main>
  );
}
