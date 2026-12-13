# Applies the database migrations in supabase/migrations to your Supabase project (Windows).
#
# Run from the project folder in PowerShell:   powershell -ExecutionPolicy Bypass -File scripts\db-push.ps1
# Optional: $env:SUPABASE_PROJECT_REF = "abcd1234" before running (skips the question)
#
# Same steps as scripts/db-push.sh: sign in, link, dry run, confirm, apply, compare.
$ErrorActionPreference = "Stop"

function Say($text)  { Write-Host "`n$text" -ForegroundColor Cyan }
function Fail($text) { Write-Host "`nStopped: $text" -ForegroundColor Red; exit 1 }
function Sb { & npx --yes supabase @args; if ($LASTEXITCODE -ne 0) { Fail "supabase $($args -join ' ') failed." } }

# 1. Checks
if (-not (Get-Command npx -ErrorAction SilentlyContinue)) { Fail "Node.js isn't installed. Install it from https://nodejs.org, then run this again." }
if (-not (Test-Path "supabase\migrations")) { Fail "Run this from the rental-marketplace folder (the one that contains supabase\migrations)." }
Say "Supabase CLI: $(& npx --yes supabase --version)"

# 2. Sign in
& npx --yes supabase projects list *> $null
if ($LASTEXITCODE -ne 0) {
  Say "Signing in to Supabase (a browser window will open)..."
  Sb login
}

# 3. Link the project
if (-not (Test-Path "supabase\.temp\project-ref")) {
  $ref = $env:SUPABASE_PROJECT_REF
  if (-not $ref) {
    Say "Your projects:"
    Sb projects list
    $ref = Read-Host "`nProject ref (the code in supabase.com/dashboard/project/<ref>)"
  }
  if (-not $ref) { Fail "No project ref given." }
  Say "Linking to $ref (you'll be asked for the database password)..."
  Sb link --project-ref $ref
} else {
  Say "Already linked to $(Get-Content supabase\.temp\project-ref)."
}

# 4. Preview
Say "Migrations that would be applied:"
Sb db push --dry-run
$answer = Read-Host "`nApply these to the LIVE database now? Type yes to continue"
if ($answer -ne "yes") { Fail "Nothing was applied." }

# 5. Apply and check
Say "Applying migrations..."
Sb db push
Say "Local vs remote migrations (both columns should match):"
Sb migration list
Say "Done. Open the seller Calendar page: the 'database is behind' banner should be gone."
