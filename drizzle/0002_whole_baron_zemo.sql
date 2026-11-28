ALTER TABLE "jobs" ADD COLUMN "sort_order" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE INDEX "jobs_event_sort_order_idx" ON "jobs" USING btree ("event_id","sort_order");