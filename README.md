# STORM GIFF

STORM GIFF is a shared task board: site tasks, clear owners, nothing forgotten. An authenticated PM creates a private GIFF with the responsible PM’s name, adds priority-ranked tasks, optional details and an assignee, and the team checks them off with their initials. A live progress bar shows how close the GIFF is to being wrapped.

Each GIFF lives at `/events/<event-id>`. The root page never lists GIFFs and the API only returns the GIFF identified by that unguessable link. Anyone with the full link can access that board, so treat the URL as the sharing credential.

The protected PM control room lives at `/pm`. It is the only place where new GIFFs can be created, records the PM responsible for each one, lists every live GIFF and its tasks, links back to each board, and lets the PM permanently delete individual tasks or an entire GIFF. Set a private `PM_ACCESS_CODE` to enable it; successful sign-in is stored in a secure HTTP-only cookie for 12 hours.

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
5. Deploy. Vercel will run `pnpm run build` and serve the Next.js app.

After changing environment variables, redeploy so the new values are available to the app.

## Checks

```bash
pnpm run build
pnpm run test
```
