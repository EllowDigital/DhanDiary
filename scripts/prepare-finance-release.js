const { spawnSync } = require('node:child_process');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { URL } = require('node:url');

const root = join(__dirname, '..');
const args = process.argv.slice(2);
const apply = args.includes('--apply-test');
const fail = (message) => {
  console.error(message);
  process.exit(1);
};

if (args.some((arg) => arg !== '--apply-test')) fail('Unknown argument.');
const raw = process.env.NEON_TEST_DATABASE_URL;
const expected = process.env.NEON_TEST_EXPECTED_HOST?.trim().toLowerCase();
if (!raw || !expected) {
  fail('Set NEON_TEST_DATABASE_URL and NEON_TEST_EXPECTED_HOST for an isolated Neon branch.');
}

let url;
try {
  url = new URL(raw);
} catch {
  fail('Invalid test connection URL.');
}
if (
  !['postgres:', 'postgresql:'].includes(url.protocol) ||
  !url.hostname.endsWith('.neon.tech') ||
  url.hostname !== expected ||
  !url.username ||
  !url.password ||
  !url.pathname.slice(1)
) {
  fail('Test endpoint does not match the expected Neon host or has missing connection fields.');
}

// Do not pass the test credentials into package-manager lifecycle scripts.
const env = Object.fromEntries(
  Object.entries(process.env).filter(
    ([key]) => !/^PG/i.test(key) && !/^(NEON_TEST_.*|NEON_URL|DATABASE_URL)$/i.test(key)
  )
);
const run = (command, parameters, options = {}) => {
  const result = spawnSync(command, parameters, {
    cwd: root,
    stdio: 'inherit',
    env,
    ...options,
  });
  if (result.error || result.status !== 0) {
    fail('Preparation failed; no further steps were run.');
  }
};

const version = spawnSync('psql', ['--version'], { encoding: 'utf8', env });
const major = Number(version.stdout?.match(/PostgreSQL\) (\d+)/)?.[1]);
if (version.status !== 0 || !Number.isInteger(major) || major < 17) {
  fail('Install PostgreSQL psql 17 or newer and add it to PATH.');
}
if (!process.env.npm_execpath) fail('Run this script using npm run finance:prepare.');
const npm = (...parameters) => run(process.execPath, [process.env.npm_execpath, ...parameters]);
npm('ci');
npm('run', 'check');
npm('test', '--', '--runInBand');
run(process.execPath, ['scripts/test-finance-migration.js']);
npm('exec', '--', 'expo', 'install', '--check');
npm('exec', '--yes', '--package=expo-doctor', '--', 'expo-doctor');

const draft = readFileSync(join(root, 'docs/global-finance/neon-expand-draft.sql'), 'utf8');
const body = draft.replace(/^BEGIN;$/m, '').replace(/^COMMIT;$/m, '');
if (/^\s*(BEGIN|COMMIT|ROLLBACK);/im.test(body)) fail('Unexpected migration transaction control.');
const sql = `
BEGIN ISOLATION LEVEL REPEATABLE READ;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '120s';
CREATE TEMP TABLE users_before ON COMMIT DROP AS
  SELECT to_jsonb(u) AS record FROM public.users u;
CREATE TEMP TABLE transactions_before ON COMMIT DROP AS
  SELECT to_jsonb(t) AS record FROM public.transactions t;
${body}
${body}
DO $check$
BEGIN
  IF EXISTS (
    (SELECT record FROM users_before EXCEPT ALL SELECT to_jsonb(u) FROM public.users u)
    UNION ALL
    (SELECT to_jsonb(u) FROM public.users u EXCEPT ALL SELECT record FROM users_before)
  ) OR EXISTS (
    (SELECT record FROM transactions_before EXCEPT ALL SELECT to_jsonb(t) FROM public.transactions t)
    UNION ALL
    (SELECT to_jsonb(t) FROM public.transactions t EXCEPT ALL SELECT record FROM transactions_before)
  ) THEN
    RAISE EXCEPTION 'Existing user or transaction rows changed';
  END IF;
  IF (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relrowsecurity
        AND c.relname IN ('finance_preferences_v1', 'category_catalog_v1')) <> 2 THEN
    RAISE EXCEPTION 'Expected finance tables with row level security';
  END IF;
END;
$check$;
SELECT count(*) AS verified_users FROM users_before;
SELECT count(*) AS verified_transactions FROM transactions_before;
${apply ? 'COMMIT;' : 'ROLLBACK;'}
`;

const pgEnv = {
  ...env,
  PGHOST: url.hostname,
  PGPORT: url.port || '5432',
  PGUSER: decodeURIComponent(url.username),
  PGPASSWORD: decodeURIComponent(url.password),
  PGDATABASE: decodeURIComponent(url.pathname.slice(1)),
  PGSSLMODE: 'verify-full',
  PGSSLROOTCERT: 'system',
  PGCHANNELBINDING: 'require',
  PGCONNECT_TIMEOUT: '15',
};
console.log(apply ? 'Applying isolated test draft.' : 'Testing draft with automatic rollback.');
run('psql', ['-X', '-w', '-v', 'ON_ERROR_STOP=1', '-q'], {
  env: pgEnv,
  input: sql,
  stdio: ['pipe', 'inherit', 'inherit'],
});
console.log(apply ? 'Test draft committed.' : 'Test draft verified and rolled back.');
console.log('No production deployment was performed.');
