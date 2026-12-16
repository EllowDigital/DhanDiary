-- DRAFT: review against the actual live schema and test on an isolated Neon branch.
-- Not registered with any migration runner. Never run against production without approval.
-- Additive only: does not modify transactions, users, or existing summary tables.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

CREATE TABLE IF NOT EXISTS public.finance_preferences_v1 (
    user_id uuid PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
    country_code text CHECK (country_code ~ '^[A-Z]{2}$'),
    default_currency text NOT NULL DEFAULT 'INR' CHECK (default_currency ~ '^[A-Z]{3}$'),
    reporting_currency text CHECK (reporting_currency ~ '^[A-Z]{3}$'),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.category_catalog_v1 (
    id uuid PRIMARY KEY,
    user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    type text NOT NULL CHECK (type IN ('income', 'expense')),
    name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 80),
    icon text,
    color text CHECK (color IS NULL OR color ~ '^#[0-9A-Fa-f]{6}$'),
    archived_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    server_version bigint NOT NULL DEFAULT 0 CHECK (server_version >= 0)
);

CREATE UNIQUE INDEX IF NOT EXISTS category_catalog_v1_owner_type_name
    ON public.category_catalog_v1 (user_id, type, lower(btrim(name)));

-- Deny access by default. No client role gets grants or policies here.
-- The authenticated API must derive ownership from verified Clerk identity.
ALTER TABLE public.finance_preferences_v1 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.category_catalog_v1 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.finance_preferences_v1, public.category_catalog_v1 FROM PUBLIC;

COMMIT;
