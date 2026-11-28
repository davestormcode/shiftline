# STORM GIFF

STORM GIFF is a shared on-site job list. The PM prepares the work by shift, sets the running order and estimates the number of people and hours per job. Crew can tick off any available job on the live shift. The progress bar measures completed planned crew-hours and the job count shows how many tasks are left.

Each GIFF lives at `/events/<event-id>`. The root page never lists GIFFs and the API only returns the GIFF identified by that unguessable link. Anyone with the full link can access that board, so treat the URL as the sharing credential.

PMs sign in at `/pm` to create and manage GIFFs. Each event has its own planning page at `/events/<event-id>/pm` with drag ordering, shifts, estimates and links for crew and screens. The event directory also holds departure times, activity and archive controls. Successful sign-in is stored in a secure HTTP-only cookie for 12 hours. Failed logins are rate-limited persistently in PostgreSQL.

Crew can open `/events/<event-id>` from the crew pack or the QR on either screen. The presentation screen uses `/events/<event-id>/presentation` (16:9) and the portrait display uses `/events/<event-id>/display` (9:16). Both show the remaining jobs in PM order, paging when needed. Held jobs and other shifts are read-only for crew. Archived events remain available as read-only records.

Vercel Preview deployments use an isolated `shiftline_preview` PostgreSQL database when `STORM_GIFF_DB_SCHEMA=storm_giff_preview` is scoped to the Preview environment. The flag is intentionally strict and creates/selects that fixed preview database without exposing credentials. Preview testing therefore cannot alter production GIFF records, even when both environments share the same Neon project. Never set this variable for Production.

## Local development

```bash
cp .env.example .env.local
# Replace DATABASE_URL and PM_ACCESS_CODE with private values.
pnpm install
pnpm run dev
```

The app is a standard Next.js project and uses Neon PostgreSQL through `DATABASE_URL`. On first use it creates the `events` and `jobs` tables automatically; the matching Drizzle migration also lives in `drizzle/`.

## Deploy to Vercel

1. Import `davestormcode/shiftline` into Vercel.
2. Connect Neon through the Vercel Marketplace.
3. Make sure the integration adds `DATABASE_URL` to Production, Preview and Development.
4. Add a long, private `PM_ACCESS_CODE` to the same environments.
5. Run `pnpm db:migrate` against the intended environment.
6. Deploy. Vercel will run `pnpm run build` and serve the Next.js app.

After changing environment variables, redeploy so the new values are available to the app.

## Checks

```bash
pnpm lint
pnpm exec tsc --noEmit
pnpm run build
pnpm run test
```

## Database migration, backup and recovery

Migration `drizzle/0005_live_shifts.sql` adds day selection, order revision, location and crew-hour estimates. Existing jobs start on Day 1 with one planned crew-hour each. Their event and job IDs, completion history and previous task metadata are retained.

Migration `drizzle/0004_operational_recovery.sql` is additive. It keeps every existing event UUID, private link, task, priority, assignee, completion record and completion timestamp. Existing incomplete tasks become `needs_doing`; existing completed tasks become `done`. New departure, archive, blocked-state, activity and login-rate-limit fields are added without dropping or renaming existing data.

Before a production migration, make a PostgreSQL custom-format export from a secure terminal:

```bash
export DATABASE_URL='the Neon connection string from the secure environment'
pnpm db:export -- /absolute/safe/path/storm-giff-before-migration.backup
pnpm db:migrate
```

Restore into a separate recovery database first, never directly over production:

```bash
pg_restore --clean --if-exists --no-owner --no-acl --dbname="$RECOVERY_DATABASE_URL" /absolute/safe/path/storm-giff-before-migration.backup
```

Neon point-in-time restore availability and retention depend on the project’s current plan and configured restore window. Confirm the restore window in the Neon console before each production migration; keep the independent `pg_dump` export above even when point-in-time restore is enabled. Database URLs must stay in environment variables and must never be pasted into logs or committed.
