ALTER TABLE "jobs" ADD COLUMN "priority" text DEFAULT 'normal' NOT NULL;--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "assignee" text;--> statement-breakpoint
CREATE INDEX "jobs_event_priority_idx" ON "jobs" USING btree ("event_id","priority");