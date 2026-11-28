CREATE TABLE IF NOT EXISTS departments (key TEXT PRIMARY KEY, name TEXT NOT NULL);
--> statement-breakpoint
INSERT INTO departments (key, name) VALUES ('anyone', 'Anyone') ON CONFLICT (key) DO NOTHING;
--> statement-breakpoint
ALTER TABLE jobs ADD COLUMN IF NOT EXISTS department_key TEXT NOT NULL DEFAULT 'anyone';
