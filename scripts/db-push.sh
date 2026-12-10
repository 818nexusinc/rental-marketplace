#!/usr/bin/env bash
# Applies the database migrations in supabase/migrations to your Supabase project.
#
# Run from the project folder:   bash scripts/db-push.sh
# Optional: SUPABASE_PROJECT_REF=abcd1234 bash scripts/db-push.sh   (skips the question)
#
# What it does:
#   1. Checks Node/npx and that you're in the project folder.
#   2. Signs you in to Supabase if needed (a browser window opens).
#   3. Links this folder to your project if it isn't yet (asks for the project ref and DB password).
#   4. Shows which migrations would be applied (dry run) and asks you to confirm.
#   5. Applies them and lists local vs remote migrations so you can see they match.
# Nothing is saved in this script: your password is typed into the Supabase CLI only.
set -euo pipefail

say()  { printf '\n\033[1m%s\033[0m\n' "$*"; }
fail() { printf '\n\033[31mStopped: %s\033[0m\n' "$*" >&2; exit 1; }

# 1. Checks -------------------------------------------------------------------------------------
command -v npx >/dev/null 2>&1 || fail "Node.js isn't installed. Install it from https://nodejs.org, then run this again."
[ -d supabase/migrations ] || fail "Run this from the rental-marketplace folder (the one that contains supabase/migrations)."
SB="npx --yes supabase"
say "Supabase CLI: $($SB --version)"

# 2. Sign in ------------------------------------------------------------------------------------
if ! $SB projects list >/dev/null 2>&1; then
  say "Signing in to Supabase (a browser window will open)..."
  $SB login
fi

# 3. Link the project ---------------------------------------------------------------------------
if [ ! -f supabase/.temp/project-ref ]; then
  REF="${SUPABASE_PROJECT_REF:-}"
  if [ -z "$REF" ]; then
    say "Your projects:"
    $SB projects list
    printf '\nProject ref (the code in supabase.com/dashboard/project/<ref>): '
    read -r REF
  fi
  [ -n "$REF" ] || fail "No project ref given."
  say "Linking to $REF (you'll be asked for the database password)..."
  $SB link --project-ref "$REF"
else
  say "Already linked to $(cat supabase/.temp/project-ref)."
fi

# 4. Preview ------------------------------------------------------------------------------------
say "Migrations that would be applied:"
$SB db push --dry-run

printf '\nApply these to the LIVE database now? Type yes to continue: '
read -r ANSWER
[ "$ANSWER" = "yes" ] || fail "Nothing was applied."

# 5. Apply and check ----------------------------------------------------------------------------
say "Applying migrations..."
$SB db push

say "Local vs remote migrations (both columns should match):"
$SB migration list

say "Done. Open the seller Calendar page: the 'database is behind' banner should be gone."
