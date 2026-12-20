-- Run only through scripts/prepare-finance-release.js inside its guarded transaction.
-- Keep both the old ledger and its currency-blind summary triggers untouched.
-- Fail on pre-existing objects without a matching completed migration receipt.
DO $guard$
BEGIN
    IF current_setting('finance.expansion', true) IS DISTINCT FROM 'isolated-v2' THEN
        RAISE EXCEPTION 'Run the guarded finance migration on a verified isolated test branch';
    END IF;
END
$guard$;

CREATE TABLE public.finance_migrations (
    version integer PRIMARY KEY,
    checksum text NOT NULL CHECK (length(checksum) = 64),
    applied_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

-- One ordered stream across both resources. The API serializes writes for an
-- owner before allocating revisions, so a late commit cannot skip a cursor.
CREATE SEQUENCE public.finance_revision_v2 AS bigint CACHE 1;

-- Populated from the checked-in ISO minor unit dataset in the same transaction.
-- No API role can change the scale of an existing currency.
CREATE TABLE public.finance_currencies_v2 (
    currency text PRIMARY KEY CHECK (currency ~ '^[A-Z]{3}$'),
    amount_scale smallint NOT NULL CHECK (amount_scale BETWEEN 0 AND 4),
    UNIQUE (currency, amount_scale)
);

CREATE TABLE public.finance_categories_v2 (
    user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    id text NOT NULL CHECK (char_length(id) BETWEEN 1 AND 256),
    type text NOT NULL CHECK (type IN ('income', 'expense')),
    name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 80),
    name_key text NOT NULL CHECK (char_length(name_key) BETWEEN 1 AND 240),
    icon text CHECK (icon ~ '^[a-z0-9-]{1,64}$'),
    color text CHECK (color ~ '^#[0-9a-fA-F]{6}$'),
    archived_at timestamptz,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    server_version bigint NOT NULL CHECK (server_version BETWEEN 1 AND 9007199254740991),
    revision bigint NOT NULL DEFAULT nextval('public.finance_revision_v2'),
    PRIMARY KEY (user_id, id),
    UNIQUE (user_id, type, id),
    UNIQUE (user_id, type, name_key),
    UNIQUE (user_id, revision)
);

CREATE TABLE public.finance_transactions_v2 (
    user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    id uuid NOT NULL,
    type text NOT NULL CHECK (type IN ('income', 'expense')),
    amount_minor numeric NOT NULL CHECK (
        amount_minor >= 0 AND amount_minor < 1e26 AND scale(amount_minor) = 0
    ),
    amount_scale smallint NOT NULL CHECK (amount_scale BETWEEN 0 AND 4),
    currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
    category_id text,
    category text,
    note text,
    date timestamptz NOT NULL,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    deleted_at timestamptz,
    -- Immutable v1 sync metadata. V2 uses server_version and revision.
    client_id uuid,
    sync_status integer,
    need_sync boolean,
    server_version bigint NOT NULL CHECK (server_version BETWEEN 0 AND 9007199254740991),
    revision bigint NOT NULL DEFAULT nextval('public.finance_revision_v2'),
    PRIMARY KEY (user_id, id),
    FOREIGN KEY (currency, amount_scale)
        REFERENCES public.finance_currencies_v2 (currency, amount_scale),
    FOREIGN KEY (user_id, type, category_id)
        REFERENCES public.finance_categories_v2 (user_id, type, id),
    UNIQUE (user_id, revision)
);

CREATE INDEX finance_transactions_v2_ledger
    ON public.finance_transactions_v2 (user_id, currency, date) WHERE deleted_at IS NULL;
CREATE INDEX finance_transactions_v2_category
    ON public.finance_transactions_v2 (user_id, type, category_id)
    WHERE category_id IS NOT NULL;

-- No grants here. Deploy a non-owner role without BYPASSRLS per server/README.md.
REVOKE ALL ON public.finance_migrations, public.finance_currencies_v2, public.finance_categories_v2,
    public.finance_transactions_v2 FROM PUBLIC;
REVOKE ALL ON SEQUENCE public.finance_revision_v2 FROM PUBLIC;
ALTER TABLE public.finance_migrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.finance_currencies_v2 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.finance_categories_v2 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.finance_transactions_v2 ENABLE ROW LEVEL SECURITY;
CREATE POLICY finance_receipt_v2 ON public.finance_migrations FOR SELECT USING (version = 2);
CREATE POLICY finance_categories_owner_v2 ON public.finance_categories_v2
    USING (user_id = NULLIF(current_setting('finance.owner', true), '')::uuid)
    WITH CHECK (user_id = NULLIF(current_setting('finance.owner', true), '')::uuid);
CREATE POLICY finance_transactions_owner_v2 ON public.finance_transactions_v2
    USING (user_id = NULLIF(current_setting('finance.owner', true), '')::uuid)
    WITH CHECK (user_id = NULLIF(current_setting('finance.owner', true), '')::uuid);
