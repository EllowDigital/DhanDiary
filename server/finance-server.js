const { Buffer } = require('node:buffer');
const { createServer } = require('node:http');
const { URL } = require('node:url');
const { TextDecoder } = require('node:util');
const { createClerkClient, verifyToken } = require('@clerk/backend');
const { Pool } = require('@neondatabase/serverless');
const { ApiError, validate } = require('./finance-validation');
const { financeRequest } = require('./finance-store');

function clerkAuth(clerk, { issuer, authorizedParties = [], secretKey, jwtKey }) {
  return {
    async authenticate(header) {
      const match = /^Bearer ([A-Za-z0-9._-]{1,12000})$/i.exec(header || '');
      if (!match) throw new ApiError(401, 'unauthorized');
      let claims;
      try {
        claims = await verifyToken(match[1], { secretKey, jwtKey, authorizedParties });
      } catch {
        throw new ApiError(401, 'unauthorized');
      }
      if (
        claims.iss !== issuer ||
        typeof claims.sub !== 'string' ||
        typeof claims.sid !== 'string' ||
        !/^user_[a-zA-Z0-9]+$/.test(claims.sub) ||
        !/^sess_[a-zA-Z0-9]+$/.test(claims.sid) ||
        !Number.isFinite(claims.exp) ||
        claims.exp <= Date.now() / 1000 ||
        (claims.azp !== undefined && !authorizedParties.includes(claims.azp)) ||
        claims.act ||
        claims.sts === 'pending'
      )
        throw new ApiError(401, 'unauthorized');
      // Validate revocations too. Fail closed if Clerk cannot confirm this session.
      const session = await clerk.sessions.getSession(claims.sid).catch((error) => {
        if (error.status === 404) throw new ApiError(401, 'unauthorized');
        throw error;
      });
      if (session.status !== 'active' || session.userId !== claims.sub || session.id !== claims.sid)
        throw new ApiError(401, 'unauthorized');
      return claims.sub;
    },
    async provision(clerkId) {
      const user = await clerk.users.getUser(clerkId);
      if (user.id !== clerkId || user.banned || user.locked) return null;
      const primary = user.emailAddresses.find((item) => item.id === user.primaryEmailAddressId);
      if (primary?.verification?.status !== 'verified') return null;
      const email = primary.emailAddress.trim().toLowerCase();
      if (!email || email.length > 320 || email.includes('\0')) return null;
      return email;
    },
  };
}

async function readBody(req) {
  if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json')
    throw new ApiError(415, 'json_required');
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 1024 * 1024) throw new ApiError(413, 'too_large');
    chunks.push(chunk);
  }
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)));
  } catch {
    throw new ApiError(400, 'invalid_request');
  }
}

function createFinanceServer(pool, auth) {
  const requests = new Map();
  let minute = 0;
  return createServer({ requestTimeout: 20000, headersTimeout: 10000 }, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    try {
      const route = /^\/v1\/finance\/(session|push|pull)$/.exec(req.url);
      if (req.method !== 'POST' || !route) throw new ApiError(404, 'not_found');
      const clerkId = await auth.authenticate(req.headers.authorization);
      // A token may have refreshed for a different account while a device was
      // preparing a batch. The extra header can only restrict the session.
      if (req.headers['x-finance-clerk-id'] !== clerkId)
        throw new ApiError(403, 'account_mismatch');
      const now = Math.floor(Date.now() / 60000);
      if (minute !== now) {
        minute = now;
        requests.clear();
      }
      const count = (requests.get(clerkId) || 0) + 1;
      if (count > 240) throw new ApiError(429, 'rate_limited');
      requests.set(clerkId, count);
      const input = validate(route[1], await readBody(req));
      const client = await pool.connect();
      let discard = false;
      try {
        const response = await financeRequest(client, clerkId, route[1], input, auth.provision);
        res.end(JSON.stringify(response));
      } catch (error) {
        discard = !(error instanceof ApiError);
        throw error;
      } finally {
        client.release(discard);
      }
    } catch (error) {
      // Do not log or return Clerk errors, database errors, URLs, identities or payloads.
      const safe = error instanceof ApiError ? error : new ApiError(503, 'unavailable');
      res.statusCode = safe.status;
      res.end(JSON.stringify(safe.body));
    }
  });
}

async function assertRestrictedRole(db) {
  const { rows } = await db.query(`SELECT
    row_security_active('public.finance_categories_v2') AND
    row_security_active('public.finance_transactions_v2') AND
    NOT has_schema_privilege('public', 'CREATE') AND
    NOT has_table_privilege('public.finance_transactions_v2', 'DELETE, TRUNCATE') AND
    NOT has_table_privilege('public.finance_categories_v2', 'DELETE, TRUNCATE') AND
    NOT has_table_privilege('public.users', 'DELETE, TRUNCATE') AND
    NOT has_any_column_privilege('public.users', 'UPDATE') AND
    NOT has_any_column_privilege('public.transactions', 'SELECT, INSERT, UPDATE') AND
    NOT has_table_privilege('public.transactions', 'DELETE, TRUNCATE') AND
    EXISTS (SELECT 1 FROM public.finance_migrations WHERE version = 2) AS restricted`);
  if (!rows[0]?.restricted) throw new Error('Database isolation required');
}

async function start() {
  const secretKey = process.env.CLERK_SECRET_KEY;
  const issuer = process.env.CLERK_ISSUER;
  const authorizedParties = (process.env.CLERK_AUTHORIZED_PARTIES || '')
    .split(',')
    .map((party) => party.trim())
    .filter(Boolean);
  const connectionString = process.env.FINANCE_DATABASE_URL;
  if (
    !secretKey ||
    !issuer?.startsWith('https://') ||
    new URL(issuer).origin !== issuer ||
    !connectionString
  )
    throw new Error('Missing server configuration');
  const endpoint = new URL(connectionString);
  if (
    !['postgres:', 'postgresql:'].includes(endpoint.protocol) ||
    !endpoint.hostname.endsWith('.neon.tech') ||
    !endpoint.username ||
    !endpoint.password ||
    !endpoint.pathname.slice(1)
  )
    throw new Error('Invalid Neon URL');
  const clerk = createClerkClient({ secretKey });
  const pool = new Pool({ connectionString, max: 8, connectionTimeoutMillis: 10000 });
  pool.on('error', () => console.error('Database connection interrupted.'));
  await assertRestrictedRole(pool);
  const auth = clerkAuth(clerk, { secretKey, issuer, authorizedParties });
  createFinanceServer(pool, auth).listen(Number(process.env.PORT || 4001), '127.0.0.1');
}

if (require.main === module) {
  start().catch(() => {
    console.error(
      'Finance server startup failed. Check configuration, migration and database role.'
    );
    process.exitCode = 1;
  });
}

module.exports = { createFinanceServer, clerkAuth, assertRestrictedRole };
