# Shiftline

Shiftline is a shared event shift board. A PM creates an event and adds jobs, the team checks them off with their initials, and a live progress bar shows how close the shift is to being wrapped.

## Local development

```bash
pnpm install
pnpm run dev
```

The app uses a Cloudflare D1 database through the logical `DB` binding declared in `.openai/hosting.json`. Database migrations live in `drizzle/`.

## Checks

```bash
pnpm run build
pnpm run test
```
