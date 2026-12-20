const { currencies } = require('../src/constants/iso.json');

const scales = new Map(
  currencies.filter(({ scale }) => Number.isInteger(scale)).map(({ code, scale }) => [code, scale])
);
const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/;
const isoDate =
  /^\d{4}-\d{2}-\d{2}(?:T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,6})?(?:Z|[+-]\d\d:\d\d))?$/;

class ApiError extends Error {
  constructor(status, error, fields = {}) {
    super(error);
    this.status = status;
    this.body = { error, ...fields };
  }
}

function check(value) {
  if (!value) throw new ApiError(400, 'invalid_request');
}

function fields(item, allowed) {
  check(item && typeof item === 'object' && !Array.isArray(item));
  check(Object.keys(item).every((key) => allowed.includes(key)));
}

function text(value, max) {
  return (
    typeof value === 'string' &&
    value.length <= max &&
    !value.includes('\0') &&
    value.isWellFormed()
  );
}

function timestamp(input) {
  check(typeof input === 'string' && isoDate.test(input));
  const day = input.slice(0, 10);
  const time = new Date(input);
  check(Number.isFinite(time.getTime()) && day.slice(0, 4) !== '0000');
  check(time.getUTCFullYear() > 0 && time.getUTCFullYear() <= 9999);
  check(new Date(day).toISOString().startsWith(day));
  return time.toISOString();
}

// Keep this normalization identical to the SQLite catalog, including seeded IDs.
// SQL lower() depends on the database collation and differs for some scripts.
function label(value) {
  if (!text(value, 512)) return null;
  const name = value.trim().normalize('NFC');
  if (!name || name.length > 80 || /\p{Cc}/u.test(name)) return null;
  return { name, name_key: name.toLowerCase() };
}

function categoryId(id, type) {
  check(text(id, 256));
  const prefix = 'legacy:' + type + ':';
  const key = id.slice(prefix.length);
  // Lowercasing can expand a valid 80-character label (e.g. dotted I).
  check(
    uuid.test(id) ||
      (id.startsWith(prefix) &&
        key.length > 0 &&
        key.length <= 240 &&
        key === key.trim().toLowerCase() &&
        !/\p{Cc}/u.test(key))
  );
  return id;
}

function common(item, specific) {
  fields(item, ['id', 'type', 'server_version', 'created_at', 'updated_at', ...specific]);
  check(item.type === 'income' || item.type === 'expense');
  check(Number.isSafeInteger(item.server_version) && item.server_version >= 0);
  check(Number.isSafeInteger(item.updated_at) && item.updated_at >= 0);
  return { ...item, created_at: timestamp(item.created_at) };
}

function category(item) {
  const row = common(item, ['name', 'icon', 'color', 'archived_at']);
  categoryId(row.id, row.type);
  const normalized = label(row.name);
  check(normalized);
  check(row.icon === null || (text(row.icon, 64) && /^[a-z0-9-]+$/.test(row.icon)));
  check(row.color === null || (text(row.color, 7) && /^#[0-9a-fA-F]{6}$/.test(row.color)));
  return {
    ...row,
    ...normalized,
    archived_at: row.archived_at === null ? null : timestamp(row.archived_at),
  };
}

function transaction(item) {
  const row = common(item, [
    'amount_minor',
    'amount_scale',
    'currency',
    'date',
    'deleted_at',
    'category_id',
    'category',
    'note',
  ]);
  check(text(row.id, 36) && uuid.test(row.id));
  check(Number.isInteger(row.amount_scale) && row.amount_scale === scales.get(row.currency));
  check(typeof row.amount_minor === 'string' && /^(?:0|[1-9]\d{0,25})$/.test(row.amount_minor));
  if (row.category_id !== null) categoryId(row.category_id, row.type);
  check(row.category === null || text(row.category, 512));
  check(row.note === null || text(row.note, 8192));
  return {
    ...row,
    date: timestamp(row.date),
    deleted_at: row.deleted_at === null ? null : timestamp(row.deleted_at),
  };
}

function validate(action, body) {
  if (action === 'session') {
    fields(body, []);
    return {};
  }
  if (action === 'pull') {
    fields(body, ['cursor']);
    const cursor = body.cursor ?? '0';
    check(
      typeof cursor === 'string' &&
        /^\d{1,19}$/.test(cursor) &&
        BigInt(cursor) <= 9223372036854775807n
    );
    return { cursor };
  }
  check(action === 'push');
  fields(body, ['categories', 'transactions']);
  check(Array.isArray(body.categories) && Array.isArray(body.transactions));
  check(body.categories.length + body.transactions.length <= 50);
  const categories = body.categories.map(category);
  const transactions = body.transactions.map(transaction);
  for (const rows of [categories, transactions]) {
    check(new Set(rows.map(({ id }) => id)).size === rows.length);
  }
  return { categories, transactions };
}

module.exports = { ApiError, label, scales, validate };
