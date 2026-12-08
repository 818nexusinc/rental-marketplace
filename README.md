# Rental Marketplace (working name)

A verified rent-or-buy marketplace for Canada: vendors list items for rent, sale or both, customers
book or buy with verification that scales with risk, and protection is shown honestly per order.
The full long-term spec is in `docs/reference/master-spec-v4.md`; the phased plan is in
`docs/IMPLEMENTATION_PLAN.md`.

## Stack

Next.js 16 (App Router, TypeScript, Tailwind) · Supabase (Postgres + PostGIS, Auth, Storage, RLS) ·
Stripe Connect / Identity / Tax (MVP) · Google Maps Platform · Vercel AI SDK with Claude · Vercel hosting.

## Getting started

```bash
npm install
cp .env.example .env.local   # fill in Supabase keys; leave providers disabled
npm run dev
```

Apply migrations with the Supabase CLI (`supabase db push`) or the SQL editor, in filename order.

## Checks

```bash
npm run lint && npm run typecheck && npm test
DATABASE_URL=postgresql://postgres@127.0.0.1:5432/rm_test npm run test:db   # needs Postgres with PostGIS; drops and recreates rm_test
npm run build
```

`test:db` applies every migration to a throwaway database and checks the invariants: no double
bookings, pooled stock limits, balanced ledger, append-only audit, protection labels, trust badges and
tenant isolation under row-level security.
