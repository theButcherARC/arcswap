# Database backup and restore

Database: Neon Postgres, connection via DATABASE_URL (server env only).

Audit 2026-12-23 found no backup runbook in the repo. This file is the
runbook. It does not prove a backup exists; proof is a restore test.

## What must be verified in the Neon console (Haroon or operator)

1. Project plan and point-in-time restore window (history retention).
2. That branching or PITR is enabled for the production branch.
3. Last successful restore drill date, written below after each drill.

## Restore drill (do not run against production)

1. In Neon, create a branch from a point in time 1 hour ago.
2. Point a local .env.local DATABASE_URL at the branch (never commit it).
3. Run the app locally, sign in, check profile, security state, and
   scheduled batches read correctly.
4. Delete the branch. Record the date and result here.

## Manual dump before risky migrations

pg_dump "$DATABASE_URL" --no-owner --format=custom --file=vibeflow-backup.dump

Store the dump outside the repo. Never commit dumps or connection
strings. Restore with pg_restore into a fresh database first, verify,
then decide.

## Drill log

- No drill recorded yet as of 2026-12-23. First drill pending.
