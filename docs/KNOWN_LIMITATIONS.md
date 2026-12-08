# Known limitations

- No live integrations yet: every provider is disabled until its activation dependency is met.
- Insurance is never offered or implied; protection status shows "not insured" until Phase 3.
- Damage waivers are blocked by a database check until legal review.
- Agreement templates are drafts and cannot be marked legal-approved without a lawyer's sign-off.
- French translations are not written yet; Quebec launch waits for them.
- `app.reserve_pool` checks peak usage at reservation start points; it serializes on the pool row, which is fine for pilot volumes but should be load-tested before scale.
- The local database tests stub Supabase's `auth` schema; RLS is also to be verified on a real Supabase project.
