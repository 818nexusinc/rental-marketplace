# Trust and verification

Levels (spec §12), computed in `src/modules/trust/levels.ts` from current badges only:

| Level | Requires |
| --- | --- |
| 0 Guest | Nothing; can browse |
| 1 Registered | Verified email + accepted terms |
| 2 Contact-verified | Level 1 + phone + address (home address the customer gives at /account/address, kept private; or read from an ID check) |
| 3 Identity-verified | Level 2 + ID document check |
| 4 Business-verified vendor | Level 3 + business + payout account |
| 5 Category-approved | Level 4 + category approval |

Required level per transaction (defaults, configurable):

- Buying: level 1; above $2,000, level 3.
- Renting: level 2; items worth more than $500, level 3.
- Category minimum always applies; high-risk categories need level 3 and go to manual review when unmet.

Badges come from `public.trust_badges`: the latest non-sandbox record per kind, verified and unexpired.
A later revoked, rejected or expired record removes the badge. Raw ID images are never stored;
only provider references and minimal facts (document country, age over 18).
