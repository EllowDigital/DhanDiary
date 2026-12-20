const { ApiError } = require('./finance-validation');

const PAGE_SIZE = 200;
const categories = {
  kind: 'categories',
  table: 'public.finance_categories_v2',
  columns: {
    id: 'text',
    type: 'text',
    name: 'text',
    name_key: 'text',
    icon: 'text',
    color: 'text',
    archived_at: 'timestamptz',
  },
};
const transactions = {
  kind: 'transactions',
  table: 'public.finance_transactions_v2',
  columns: {
    id: 'uuid',
    type: 'text',
    amount_minor: 'numeric',
    amount_scale: 'smallint',
    currency: 'text',
    category_id: 'text',
    category: 'text',
    note: 'text',
    date: 'timestamptz',
    deleted_at: 'timestamptz',
  },
};

function conflict(kind, id) {
  throw new ApiError(409, 'conflict', { kind, id });
}

// All financial integers must enter and leave JSON as text. Select only
// protocol columns, excluding database owner, lookup keys and internal cursors.
function projection({ columns }) {
  const pairs = Object.keys(columns)
    .filter((key) => key !== 'name_key')
    .map((key) => `'${key}', ${key}${key === 'amount_minor' ? '::text' : ''}`);
  return `jsonb_build_object(${pairs.join(', ')}, 'created_at', created_at,
    'updated_at', floor(extract(epoch FROM updated_at) * 1000)::bigint,
    'server_version', server_version)`;
}

function wireRow(row) {
  for (const key of ['created_at', 'date', 'archived_at', 'deleted_at']) {
    if (row[key]) row[key] = new Date(row[key]).toISOString();
  }
  return row;
}

async function pull(db, owner, cursor) {
  const query = [categories, transactions]
    .map(
      (spec) => `
    (SELECT revision, '${spec.kind}' AS kind, ${projection(spec)} AS row
       FROM ${spec.table}
      WHERE user_id = $1 AND revision > $2::bigint
      ORDER BY revision LIMIT $3)`
    )
    .join(' UNION ALL ');
  const { rows } = await db.query(
    `SELECT changes.revision::text AS revision, kind, row
       FROM (${query}) AS changes ORDER BY changes.revision LIMIT $3`,
    [owner, cursor, PAGE_SIZE + 1]
  );
  const result = { categories: [], transactions: [], hasMore: rows.length > PAGE_SIZE, cursor };
  for (const { kind, row, revision } of rows.slice(0, PAGE_SIZE)) {
    result[kind].push(wireRow(row));
    result.cursor = String(revision);
  }
  return result;
}

function acknowledgement(row) {
  return {
    id: row.id,
    updated_at: Number(row.updated_at),
    server_version: Number(row.server_version),
  };
}

function unmodifiedSeed(row) {
  return (
    row.server_version === 0 &&
    row.updated_at === Date.parse(row.created_at) &&
    row.id === 'legacy:' + row.type + ':' + row.name_key &&
    !row.icon &&
    !row.color &&
    !row.archived_at
  );
}

async function pushRows(db, owner, spec, incoming) {
  if (!incoming.length) return [];
  const { kind, table, columns } = spec;
  const ids = incoming.map(({ id }) => id);
  const { rows } = await db.query(
    `SELECT ${projection(spec)} AS row FROM ${table}
      WHERE user_id = $1 AND id = ANY($2::${columns.id}[])`,
    [owner, ids]
  );
  const current = new Map(rows.map(({ row }) => [row.id, wireRow(row)]));
  const changes = [];
  const results = [];
  const keys = Object.keys(columns);
  for (const row of incoming) {
    const old = current.get(row.id);
    if (old) {
      // A lost response must be safe to retry, including first-run category seeds
      // from another device after the user has already edited the server copy.
      if (row.server_version > old.server_version) conflict(kind, row.id);
      if (
        keys.every((key) => key === 'name_key' || old[key] === row[key]) ||
        (spec === categories && unmodifiedSeed(row))
      ) {
        results.push(acknowledgement(old));
        continue;
      }
      if (
        row.server_version !== old.server_version ||
        (spec === categories && row.type !== old.type) ||
        (spec === transactions && old.deleted_at !== null) ||
        old.server_version === Number.MAX_SAFE_INTEGER
      )
        conflict(kind, row.id);
    } else if (row.server_version !== 0) {
      conflict(kind, row.id);
    }
    changes.push({ ...row, server_version: row.server_version + 1 });
  }
  if (!changes.length) return results;

  if (spec === categories) {
    const { rows: names } = await db.query(
      `SELECT id, type, name_key FROM public.finance_categories_v2
        WHERE user_id = $1 AND name_key = ANY($2::text[])`,
      [owner, changes.map(({ name_key }) => name_key)]
    );
    for (const row of changes) {
      if (
        names.some(
          (other) =>
            other.type === row.type && other.name_key === row.name_key && other.id !== row.id
        )
      )
        conflict(kind, row.id);
      names.push(row);
    }
  } else {
    const references = changes.filter((row) => row.category_id);
    if (references.length) {
      const { rows: owned } = await db.query(
        `SELECT id, type FROM public.finance_categories_v2
          WHERE user_id = $1 AND id = ANY($2::text[])`,
        [owner, references.map(({ category_id }) => category_id)]
      );
      for (const row of references) {
        if (!owned.some(({ id, type }) => id === row.category_id && type === row.type))
          conflict(kind, row.id);
      }
    }
  }

  // Templates are built only from the fixed server descriptors above. Both
  // inserts and updates re-check the version in SQL. Never update ownership,
  // category type, creation time or primary keys on conflict.
  const defs = keys.map((key) => key + ' ' + columns[key]).join(', ');
  const updates = keys
    .filter((key) => key !== 'id' && !(spec === categories && key === 'type'))
    // Mobile dates have millisecond precision. Preserve sub-millisecond legacy
    // timestamps when editing a note or another unrelated field.
    .map((key) =>
      key === 'date'
        ? "date = CASE WHEN date_trunc('milliseconds', existing.date) = EXCLUDED.date THEN existing.date ELSE EXCLUDED.date END"
        : key + ' = EXCLUDED.' + key
    )
    .join(', ');
  const { rows: written } = await db.query(
    `INSERT INTO ${table} AS existing (user_id, ${keys.join(', ')}, created_at, server_version)
      SELECT $1::uuid, incoming.* FROM jsonb_to_recordset($2::jsonb) AS incoming(
        ${defs}, created_at timestamptz, server_version bigint)
      ON CONFLICT (user_id, id) DO UPDATE SET ${updates},
        server_version = EXCLUDED.server_version,
        updated_at = clock_timestamp(), revision = EXCLUDED.revision
      WHERE existing.server_version + 1 = EXCLUDED.server_version
      RETURNING id, floor(extract(epoch FROM updated_at) * 1000)::bigint AS updated_at,
        server_version`,
    [owner, JSON.stringify(changes)]
  );
  if (written.length !== changes.length) {
    const missing = changes.find((row) => !written.some(({ id }) => id === row.id));
    conflict(kind, missing.id);
  }
  return results.concat(written.map(acknowledgement));
}

async function userFor(db, clerkId, provision) {
  const lookup = 'SELECT id, status FROM public.users WHERE clerk_id = $1';
  let { rows } = await db.query(lookup, [clerkId]);
  if (!rows.length && provision) {
    // Only a verified primary address from Clerk can provision a NEW account.
    // An email match must never grant control of an existing ledger.
    const email = await provision(clerkId);
    if (!email) throw new ApiError(403, 'verified_email_required');
    await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 1))', [email]);
    await db.query(
      `INSERT INTO public.users (clerk_id, email)
        SELECT $1, $2 WHERE NOT EXISTS (SELECT 1 FROM public.users WHERE lower(btrim(email)) = $2)
        ON CONFLICT DO NOTHING`,
      [clerkId, email]
    );
    rows = (await db.query(lookup, [clerkId])).rows;
    if (!rows.length) throw new ApiError(409, 'account_link_required');
  }
  if (rows.length !== 1 || rows[0].status !== 'active')
    throw new ApiError(403, 'account_unavailable');
  return rows[0].id;
}

async function financeRequest(db, clerkId, action, input, provision) {
  await db.query('BEGIN');
  try {
    await db.query("SET LOCAL statement_timeout = '15s'");
    await db.query("SET LOCAL lock_timeout = '5s'");
    await db.query('SET LOCAL search_path = pg_catalog, pg_temp');
    await db.query("SET LOCAL TIME ZONE 'UTC'");
    const owner = await userFor(db, clerkId, action === 'session' ? provision : null);
    let result;
    if (action === 'session') {
      result = { id: owner, clerk_id: clerkId };
    } else {
      await db.query("SELECT set_config('finance.owner', $1, true)", [owner]);
      if (action === 'pull') {
        result = await pull(db, owner, input.cursor);
      } else {
        // Serialize before reading any current versions or allocating revisions.
        await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [owner]);
        result = {
          categories: await pushRows(db, owner, categories, input.categories),
          transactions: await pushRows(db, owner, transactions, input.transactions),
        };
      }
    }
    await db.query('COMMIT');
    return result;
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  }
}

module.exports = { financeRequest };
