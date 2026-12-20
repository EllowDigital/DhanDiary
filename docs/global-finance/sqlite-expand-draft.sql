-- DRAFT only. Test against old SQLite fixtures and integrate into the migration lifecycle.
-- Do not run as part of startup until account deletion/logout and sync handling are updated.
BEGIN IMMEDIATE;

CREATE TABLE IF NOT EXISTS finance_preferences_v1 (
    user_id TEXT PRIMARY KEY NOT NULL,
    country_code TEXT,
    default_currency TEXT NOT NULL DEFAULT 'INR',
    reporting_currency TEXT,
    updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS category_catalog_v1 (
    id TEXT PRIMARY KEY NOT NULL,
    user_id TEXT NOT NULL,
    type TEXT NOT NULL CHECK (type IN ('income', 'expense')),
    name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 80),
    icon TEXT,
    color TEXT,
    archived_at TEXT,
    created_at TEXT NOT NULL,
    updated_at INTEGER NOT NULL,
    server_version INTEGER NOT NULL DEFAULT 0,
    need_sync INTEGER NOT NULL DEFAULT 1 CHECK (need_sync IN (0, 1))
);

-- SQLite lower() is ASCII-only; API must additionally enforce agreed Unicode normalization.
CREATE UNIQUE INDEX IF NOT EXISTS category_catalog_v1_owner_type_name
    ON category_catalog_v1 (user_id, type, lower(trim(name)));

COMMIT;
