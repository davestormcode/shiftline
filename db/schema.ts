import { boolean, index, integer, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

export const events = pgTable("events", {
  id: uuid("id").primaryKey(),
  name: text("name").notNull(),
  pmName: text("pm_name").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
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
    priority: text("priority").notNull().default("normal"),
    sortOrder: integer("sort_order").notNull().default(0),
    assignee: text("assignee"),
    done: boolean("done").notNull().default(false),
    completedBy: text("completed_by"),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("jobs_event_id_idx").on(table.eventId),
    index("jobs_event_sort_order_idx").on(table.eventId, table.sortOrder),
    index("jobs_event_priority_idx").on(table.eventId, table.priority),
  ]
);
