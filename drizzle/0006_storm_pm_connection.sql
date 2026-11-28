CREATE TABLE IF NOT EXISTS storm_pm_job_links (
  issuer TEXT NOT NULL,
  job_key TEXT NOT NULL,
  event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (issuer, job_key)
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS storm_pm_one_key_per_source ON storm_pm_job_links (event_id, issuer, split_part(job_key, ':', 1));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS storm_pm_launch_receipts (
  issuer TEXT NOT NULL,
  jti UUID NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (issuer, jti)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS storm_pm_receipt_expiry ON storm_pm_launch_receipts (expires_at);
