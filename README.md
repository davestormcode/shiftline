# STORM GIFF

STORM GIFF is a shared on-site job list. The PM prepares the work by shift, sets the running order and estimates the number of people and hours per job. The PM can add a description when creating or editing a job. On the crew page, **More info** reveals that description. Crew tap **Done**, enter their name and confirm. The PM can use **Undo completion** on the job to put it back on the list. The progress bar measures completed planned crew-hours and the job count shows how many tasks are left.

Each GIFF lives at `/events/<event-id>`. The root page never lists GIFFs and the API only returns the GIFF identified by that unguessable link. Anyone with the full link can access that board, so treat the URL as the sharing credential.

PMs sign in at `/pm` to create and manage GIFFs. Each event has its own planning page at `/events/<event-id>/pm` with drag ordering, shifts, estimates and links for crew and screens. The PM can set or clear an event-wide **Ready by** date and time in London time. The crew page and both screens show the target and its countdown. The event directory also holds activity and archive controls. Successful sign-in is stored in a secure HTTP-only cookie for 12 hours. Failed logins are rate-limited persistently in PostgreSQL.

Crew can open `/events/<event-id>` from the crew pack or the QR on either screen. The presentation screen uses `/events/<event-id>/presentation` (16:9) and the portrait display uses `/events/<event-id>/display` (9:16). Both follow the event’s live day and automatically page through its remaining jobs in PM order. In PM control, choose a day under **Plan day** to edit it. Press **Make [day name] live** when the crew and both screens should switch. Held jobs and other shifts are read-only for crew. Archived events remain available as read-only records.

Vercel Preview deployments use an isolated `shiftline_preview` PostgreSQL database when `STORM_GIFF_DB_SCHEMA=storm_giff_preview` is scoped to the Preview environment. The flag is intentionally strict and creates/selects that fixed preview database without exposing credentials. Preview testing therefore cannot alter production GIFF records, even when both environments share the same Neon project. Never set this variable for Production.

## Opening a GIFF from STORM PM

The optional connection lets an authorised PM open the selected job's GIFF inside the PM tab. An initial signed launch creates a GIFF or finds its existing link. Reopening uses permanent PM and On Rent job identities. Job names, ready-by times and planning data already saved in GIFF stay with the same event. To connect a manually created GIFF before its first PM launch, sign in to that event's standalone GIFF PM page and use the STORM PM link control with its exact saved job key.

GIFF accepts the PM handover's v1 signed assertions at `POST /integrations/storm-pm/launch`. It records each assertion once, resolves all supplied aliases in a transaction, and reads back the event. The embedded planner receives an HttpOnly event-specific session lasting 30 minutes. Renewals require PM to reauthorise the same event and actor and are bounded to eight hours from the initial launch. An expired save requires a fresh user action. GIFF only uses the signed job snapshot. Initial display names use up to 80 characters and the creation activity stores the full source snapshot.

GIFF is disabled by default. Its server settings are `STORM_GIFF_PM_ENABLED=true` and a dedicated `STORM_PM_GIFF_SECRET` of 64 hex characters. PM has its own independent `STORM_GIFF_ENABLED` switch. Production accepts launches from `https://pm.storm-tools.com` on `https://giff.storm-tools.com`. For local development, set separate loopback HTTP origins via `STORM_GIFF_PM_DEV_ORIGIN` and `STORM_GIFF_DEV_ORIGIN`. A hosted receiver preview requires the isolated preview database, its own secret and a pinned `STORM_GIFF_PM_PREVIEW_ORIGIN`. A protected single-origin fixture additionally requires `STORM_GIFF_PM_PREVIEW_ORIGIN=self` and `STORM_GIFF_PM_PREVIEW_FIXTURE=true`.

Migration `drizzle/0006_storm_pm_connection.sql` adds the mapping and assertion-receipt tables. Apply the backup procedure below before a production rollout. A signed launch never mints the standalone GIFF administrator cookie.

## Department tags

Every job has a department tag, defaulting to the permanent **Anyone** option. PMs can choose a saved department or type a new name when adding or editing jobs. Saving it makes it available in every GIFF, including the planner embedded in STORM PM. Names are matched without regard to capitalisation or extra spaces. Departments remain available after their jobs are removed.

The crew mobile view shows each job’s tag and offers a **Department** filter. Selecting a department includes **Anyone** jobs by default; crew can untick **Include Anyone jobs** for an exact match, select **Anyone** alone, or clear the filter. The filter applies to ready, waiting and completed jobs while the shift progress remains the total for the whole shift.

Migration `drizzle/0007_shared_departments.sql` adds the shared department catalogue and a job department key. Existing jobs default to Anyone; their completion history and other fields are retained. Trial boards use a separate shared catalogue from live events.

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

The optional department storage test runs the live SQL against a local PGlite engine. Set `GIFF_TEST_POSTGRES_MODULE` to the absolute path of an installed `@electric-sql/pglite` module, then run `node --test tests/departments-storage.test.mjs`. It does not use the hosted database; leave the hosted preview environment settings unset.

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
