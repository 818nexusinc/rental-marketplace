# Decisions

| Date | Decision | Why |
| --- | --- | --- |
| 2026-12-08 | Start with the MVP slice and Phase 0 in a new private repo `818nexusinc/rental-marketplace` | Founder chose it on the plan's decision card |
| 2026-12-08 | Supabase (Postgres + PostGIS, Auth, Storage, RLS) instead of Neon + Better Auth | Matches the founder's existing nexus-marketplace stack |
| 2026-12-08 | Next.js 16.5.1 | 16.4.x had published security advisories (npm audit) |
| 2026-12-08 | Double-booking prevention in Postgres (exclusion constraint + locked pool function) | Concurrency safety cannot depend on app code |
| 2026-12-08 | Individual vendors get an `individual` organization with no legal name | Never label an individual as a registered business (spec §14) |
| 2026-12-08 | Default verification thresholds: rentals over $500 and purchases over $2,000 need ID | Placeholder defaults, configurable; founder to confirm |
