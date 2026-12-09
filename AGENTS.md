<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Working agreement

This repo builds the platform in `docs/reference/master-spec-v4.md` (the founder's master spec, v4.0).
The agreed delivery plan, MVP scope and phase gates are in `docs/IMPLEMENTATION_PLAN.md`; current
status is in `docs/IMPLEMENTATION_STATUS.md`; decisions are logged in `docs/DECISIONS.md`.

## Hard limits (always ask the founder first)

- Creating or connecting live payment, identity, shipping or insurance accounts, or entering real credentials.
- Anything chargeable: paid plans, live shipments, live payments, SMS/email to real people.
- Marking any legal document or agreement template `legal_approved`.
- Production deploys, public launch, or switching any provider mode to `production`.
- Anything that needs a licence the project doesn't have (insurance distribution, legal, tax advice):
  produce drafts and label them as needing professional review.

## Working principles

- Never fake an integration result. Disabled providers throw `IntegrationUnavailableError` with their
  activation dependency; sandbox results are labelled and stored with `is_sandbox = true`.
- Never call an order "insured" unless coverage for that order is confirmed (see `src/modules/protection`).
  Deposits, vendor insurance, transaction insurance and waivers are different mechanisms.
- Transaction integrity lives in the database: exclusion constraints for bookings, append-only audit,
  status history and ledger tables, balanced-ledger check at commit. Don't work around them in app code.
- AI suggests and drafts; deterministic services decide prices, availability, eligibility and money.
- Strict TypeScript modular monolith: `src/modules/<domain>` owns its logic; other modules call its
  exported functions, never its tables directly.
- Keep `npm run lint`, `npm run typecheck`, `npm test`, `npm run test:db` and `npm run build` green.

## Layout

- `src/app`: Next.js App Router routes.
- `src/modules/<domain>`: pricing, inventory, trust, ledger, protection, integrations, ...
- `src/lib`: env validation and Supabase clients (`server.ts` for user-scoped, `admin.ts` for service role).
- `supabase/migrations`: schema source of truth. `supabase/tests`: database invariant tests.
- `docs/`: plan, status, decisions, dependencies, limitations.


<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
