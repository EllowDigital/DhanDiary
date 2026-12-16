# Global finance upgrade: phase 1 and release gate

Version 2.5.4, build 254. Develop on dev; do not merge or apply production SQL until approved.

## Findings from the checked-in schema and source

- PostgreSQL transactions use numeric(18,2); local SQLite uses REAL. Neither is an exact,
  universal currency model. Legacy daily/monthly summaries omit currency from their keys.
- The transaction schema already has a currency column; useEntries currently substitutes INR on
  local reads. AddEntry and legacy reports also assume INR. Do not enable non-INR writes while
  these paths or older clients can relabel data or combine balances.
- Category selection uses a fixed list. ensureCategory maps unrecognized labels to Other.
  Keep historical category labels and design stable category IDs before enabling custom writes.
- Legacy direct-Neon query paths remain. The checked-in server is a legacy account-deletion
  example, not an authenticated general transaction API. Do not restore mobile DB credentials.
- The old Neon runner executes statements individually over HTTP and includes legacy backfill
  behavior. Do not use it for this change or assume its BEGIN/COMMIT statements are atomic.

## Phase 1 included

Searchable responsive default-category picker; exact string-to-minor-unit helpers and
currency-grouped balance primitives; mixed-currency PDF/Excel export rejection instead of
misleading totals, and single-currency report labels. CSV/JSON retain individual records.
The new helpers are not yet a replacement for every legacy total or write path.

The two SQL drafts are additive and deliberately not connected to an automatic migration runner.
They do not backfill or touch existing transaction rows. Do not execute them against production.
Country/currency code shape checks are not an authoritative ISO dataset or full validation.

## Migration safety checklist

1. Inspect the live schema read-only using information_schema, pg_catalog, indexes, constraints,
   triggers, roles, and grants. Confirm actual user IDs, currency metadata, precision and table names.
2. Verify Neon point-in-time recovery, create a restricted isolated branch and a protected backup.
   Record the restore point. Never put connection URLs, dumps or actual financial data into GitHub.
3. Capture a consistent baseline on the isolated branch: row counts, primary/foreign keys,
   duplicate IDs, per-user per-currency exact totals, timestamps, deleted rows and sync metadata.
   Compare full old/new row sets within the secure environment, not just aggregate counts.
4. Review the drafts for live schema differences and run them twice on the isolated branch.
   Verify existing table definitions and rows are unchanged; test failure and rollback.
5. Add authenticated API endpoints; derive user ownership from verified Clerk tokens, never
   request-supplied identity. Restrict roles, grant only required access and test cross-user denial.
6. Integrate non-destructive SQLite migrations with logout/account deletion, owner isolation,
   pending writes, tombstones, retry, conflict resolution and old app upgrade tests.
7. Introduce a vetted ISO 3166/4217 and country-to-currency dataset. Define decimal precision
   per currency; persist exact amounts in a new representation with explicit scale.
   Backfill only after auditing existing currency values. Never relabel a known currency.
8. Add transaction category references without changing historical labels or existing identifiers.
   Handle category rename/archive and old-client writes; verify sync dependencies.
9. Introduce currency-keyed summaries, dashboards, analytics and exports. Do not publish mixed
   totals, guess conversion rates or silently round historical amounts. Optional FX needs a
   trusted source, timestamp and persisted conversion rate.
10. Gate new writes on server/client compatibility. Test old clients against the expanded schema
    and verify they cannot overwrite new currency/category metadata.
11. Run full CI, migration and device tests. Obtain explicit approval before production SQL or
    merging to master. Document actual recovery/rollback rehearsal results before release.

## Synthetic SQLite verification

Run `node scripts/test-finance-migration.js` on Node 22.13+ or 24. The fixture uses an
in-memory database only. It verifies replay, complete existing row preservation including
pending and deleted rows, duplicate-name rejection within one owner, the same name across
owners, category archival without transaction changes, and rollback on an injected SQL error.
This test is part of GitHub quality checks; it does not prove live Neon or device migration safety.

## Recovery

Before any new-feature writes, a failed transactional draft should roll back without changing
old rows. If a deployment succeeds but the app is rolled back, keep the additive tables and
disable new writes; do not drop data. If corruption occurs, stop writes and sync, preserve the
affected branch for investigation, and use the verified Neon recovery point to reconcile
post-backup transactions. Do not blindly restore over a live database.

No live Neon schema inspection, backup, migration, production-data reconciliation, or
end-to-end device testing has been performed by the phase 1 commit. The full feature set is
not release-ready.

## Transaction UI follow-up

Custom labels can now be entered in the transaction category picker and are saved as existing
transaction category text, not as independent catalog records. Previously used categories are
suggested on Add Entry when the local owner matches the session. This does not implement catalog
rename, archival or cloud synchronization. New writes remain INR-only; the currency panel explains
that limitation, and editing an existing transaction does not overwrite its currency. Cloud sync
fails closed in the mobile client instead of reading a database URL. An authenticated API is still
required; do not enable direct Neon access. No database migration is needed for custom labels.

## Settings-based local ledger

Category choices are now account-scoped local preferences. Removing or renaming a choice does
not rewrite any transaction. Existing labels remain available when editing historical records.
The default currency selects ledger totals in Home, income, expenses, History, Analytics and
PDF/Excel exports. History still lists every currency; CSV/JSON exports retain all currencies.
Switch currency in Settings to view other ledger totals; no conversion occurs.
Only the listed two-decimal currencies are enabled for new local writes. Existing REAL storage
and number-based aggregation are unchanged; exact decimal migration, other currencies,
country selection, secure cloud sync and cross-device preferences remain pending.

## Release preparation

Run `npm run finance:prepare` after setting the isolated test branch URL and expected host in
process environment variables NEON_TEST_DATABASE_URL and NEON_TEST_EXPECTED_HOST. PostgreSQL
psql 17 or newer must be on PATH. It runs locked dependency installation, quality checks,
unit tests, Expo compatibility checks and the synthetic SQLite test before executing the
additive Neon draft twice in one repeatable-read transaction. Existing user and transaction
rows are compared via temporary JSONB snapshots. By default the transaction rolls back.
Use `npm run finance:prepare -- --apply-test` to commit the draft on the isolated test branch.
Manually verify the endpoint and branch in Neon Console first; hostname matching cannot prove
which branch is production. The runner does not deploy a backend, merge branches, run legacy
migrations or enable production cloud sync. Do not use a production connection string.
