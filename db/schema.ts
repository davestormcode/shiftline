import { sql } from "drizzle-orm";
import { boolean, doublePrecision, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

export const events = pgTable("events", {
  id: uuid("id").primaryKey(),
  name: text("name").notNull(),
  pmName: text("pm_name").notNull().default(""),
  shiftDays: jsonb("shift_days").$type<{id:string;label:string}[]>().notNull().default([{id:"day-1",label:"Day 1"}]),
  activeShift: text("active_shift").notNull().default("day-1"),
  shiftRevision: integer("shift_revision").notNull().default(0),
  departureAt: timestamp("departure_at", { withTimezone: true }),
  archivedAt: timestamp("archived_at", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const departments = pgTable("departments", {
  key: text("key").primaryKey(),
  name: text("name").notNull(),
});

export const jobs = pgTable(
  "jobs",
  {
    id: uuid("id").primaryKey(),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    details: text("details").notNull().default(""),
    departmentKey: text("department_key").notNull().default("anyone"),
    shiftDay: text("shift_day").notNull().default("day-1"),
    location: text("location").notNull().default(""),
    people: integer("people").notNull().default(1),
    hours: doublePrecision("hours").notNull().default(1),
    priority: text("priority").notNull().default("normal"),
    sortOrder: integer("sort_order").notNull().default(0),
    assignee: text("assignee"),
    done: boolean("done").notNull().default(false),
    status: text("status").notNull().default("needs_doing"),
    blockedReason: text("blocked_reason").notNull().default(""),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    completedBy: text("completed_by"),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("jobs_event_id_idx").on(table.eventId),
    index("jobs_event_sort_order_idx").on(table.eventId, table.sortOrder),
    index("jobs_event_priority_idx").on(table.eventId, table.priority),
  ]
);

export const activity = pgTable(
  "activity",
  {
    id: uuid("id").primaryKey(),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    jobId: uuid("job_id"),
    action: text("action").notNull(),
    actor: text("actor").notNull(),
    description: text("description").notNull(),
    metadata: jsonb("metadata").notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("activity_event_created_idx").on(table.eventId, table.createdAt),
  ]
);

export const pmLoginAttempts = pgTable("pm_login_attempts", {
  identifierHash: text("identifier_hash").primaryKey(),
  failedAttempts: integer("failed_attempts").notNull().default(0),
  windowStartedAt: timestamp("window_started_at", { withTimezone: true }).notNull().defaultNow(),
  lockedUntil: timestamp("locked_until", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const stormPmJobLinks = pgTable("storm_pm_job_links", {
  issuer: text("issuer").notNull(),
  jobKey: text("job_key").notNull(),
  eventId: uuid("event_id").notNull().references(() => events.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, table => [
  primaryKey({ columns: [table.issuer, table.jobKey] }),
  uniqueIndex("storm_pm_one_key_per_source").on(table.eventId, table.issuer, sql`split_part(${table.jobKey}, ':', 1)`),
]);

export const stormPmLaunchReceipts = pgTable("storm_pm_launch_receipts", {
  issuer: text("issuer").notNull(),
  jti: uuid("jti").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
}, table => [
  primaryKey({ columns: [table.issuer, table.jti] }),
  index("storm_pm_receipt_expiry").on(table.expiresAt),
]);
