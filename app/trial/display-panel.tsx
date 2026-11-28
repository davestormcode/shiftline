"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import StormBrand from "../storm-brand";
import { progress, type TrialBoard } from "./model";
import "./display-panel.css";

type DisplayProps = {
  board: TrialBoard;
  orientation: "landscape" | "portrait";
  crewUrl: string;
};

type ListedJob = { task: TrialBoard["tasks"][number]; number: number };
type Measurements = { available: number; heights: number[] };

function JobRow({ job }: { job: ListedJob }) {
  const { task, number } = job;
  return (
    <div className="giff-screen-row">
      <span className="giff-screen-number">{String(number).padStart(2, "0")}</span>
      <span className="giff-screen-job-name">{task.title}
        {task.location && <span className="giff-screen-location"> · {task.location}</span>}
      </span>
      {task.waiting && <span className="giff-screen-wait">Waiting</span>}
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
  const areaRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<Measurements | null>(null);
  const [position, setPosition] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    const area = areaRef.current;
    const measure = measureRef.current;
    if (!area || !measure) return;
    const rows = Array.from(measure.children);
    const observer = new ResizeObserver(() => {
      const available = area.getBoundingClientRect().height;
      const heights = rows.map((row) => row.getBoundingClientRect().height);
      if (!available || heights.some((h) => !h)) return;
      setSize((old) => old?.available === available && heights.length === old.heights.length &&
        heights.every((height, index) => height === old.heights[index]) ? old : { available, heights });
    });
    observer.observe(area);
    rows.forEach((row) => observer.observe(row));
    return () => observer.disconnect();
  }, [jobs, columnCount]);

  const pages = useMemo(() => paginate(jobs, columnCount, size), [jobs, columnCount, size]);
  const count = pages.length;
  const page = count ? position % count : 0;
  useEffect(() => {
    if (paused || count < 2) return;
    const timer = window.setTimeout(() => setPosition((old) => (old + 1) % count), 15000);
    return () => window.clearTimeout(timer);
  }, [count, paused, position]);

  return (
    <section className="giff-screen-queue" aria-label="Job list">
      <div className="giff-screen-queue-bar">
        <h2>Running order</h2>
        {count > 1 && <div className="giff-screen-pagination">
          <button type="button" aria-label="Previous page" onClick={() => setPosition((page + count - 1) % count)}>‹</button>
          <span>Page {page + 1} of {count}</span>
          <button type="button" aria-label="Next page" onClick={() => setPosition((page + 1) % count)}>›</button>
          <button type="button" aria-label={paused ? "Resume page rotation" : "Pause page rotation"} aria-pressed={paused} onClick={() => setPaused(!paused)}>{paused ? "Play" : "Pause"}</button>
        </div>}
      </div>
      <div className="giff-screen-queue-area" ref={areaRef}>
        <div className="giff-screen-columns">
          {pages[page]?.map((column, index) => (
            <div key={index}>{column.map((job) => <JobRow key={job.task.id} job={job} />)}</div>
          ))}
        </div>
        <div ref={measureRef} className="giff-screen-measure" aria-hidden="true">
          {jobs.map((job) => <JobRow key={job.task.id} job={job} />)}
        </div>
      </div>
    </section>
  );
}

export default function DisplayPanel({ board, orientation, crewUrl }: DisplayProps) {
  const jobs = useMemo(() => board.tasks.filter((task) => task.day === board.activeDay)
    .map((task, index) => ({ task, number: index + 1 })), [board.tasks, board.activeDay]);
  const first = jobs.find(({ task }) => !task.done && !task.waiting);
  const others = useMemo(() => jobs.filter(({ task }) => !task.done && task.id !== first?.task.id), [jobs, first]);
  const waiting = jobs.filter(({ task }) => !task.done && task.waiting).length;
  const day = board.days.find((d) => d.id === board.activeDay);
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
              {day && <p>{day.label}</p>}
            </div>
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
          {first ? <section className="giff-screen-next">
            <h2>Up next</h2>
            <div><span className="giff-screen-number">{String(first.number).padStart(2, "0")}</span>
              <h3>{first.task.title}</h3></div>
            {first.task.location && <p>{first.task.location}</p>}
          </section> : <section className="giff-screen-next giff-screen-idle">
            <h2>{!total ? "No jobs planned for this shift" : waiting ? "Waiting for jobs to be released" : "Shift complete"}</h2>
            {total > 0 && !waiting && <p>All {total} jobs are complete.</p>}
          </section>}
          {others.length > 0 && <JobQueue key={board.activeDay + orientation} jobs={others} orientation={orientation} />}
        </div>
      </div>
    </main>
  );
}
