ALTER TABLE "events" ADD COLUMN IF NOT EXISTS "departure_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN IF NOT EXISTS "archived_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN IF NOT EXISTS "updated_at" timestamp with time zone DEFAULT now() NOT NULL;
--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN IF NOT EXISTS "status" text DEFAULT 'needs_doing' NOT NULL;
--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN IF NOT EXISTS "blocked_reason" text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN IF NOT EXISTS "archived_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN IF NOT EXISTS "updated_at" timestamp with time zone DEFAULT now() NOT NULL;
--> statement-breakpoint
UPDATE "jobs" SET "status" = 'done' WHERE "done" = true AND "status" <> 'done';
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "activity" (
  "id" uuid PRIMARY KEY NOT NULL,
  "event_id" uuid NOT NULL REFERENCES "events"("id") ON DELETE cascade,
  "job_id" uuid,
  "action" text NOT NULL,
  "actor" text NOT NULL,
  "description" text NOT NULL,
  "metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "pm_login_attempts" (
  "identifier_hash" text PRIMARY KEY NOT NULL,
  "failed_attempts" integer DEFAULT 0 NOT NULL,
  "window_started_at" timestamp with time zone DEFAULT now() NOT NULL,
  "locked_until" timestamp with time zone,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "jobs_event_status_idx" ON "jobs" ("event_id", "status", "archived_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "events_archived_at_idx" ON "events" ("archived_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "activity_event_created_idx" ON "activity" ("event_id", "created_at" DESC);
