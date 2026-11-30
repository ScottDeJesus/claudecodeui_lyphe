-- cerberus_diag: the read-only role Cerberus's diagnoser queries the shadow-connector database as (the warden's `db.read`,
-- the lead in server/modules/cerberus/diagnosis/diagnosis-leads.ts). A diagnosis is handed no credential.
--
-- SELECT only, on the service's own tables and views in public, column by column, leaving out every column whose name
-- says password, passwd, hash, salt, secret, token, key or credential. No grant on vault, auth, _realtime or any other
-- schema. Not a member of any role (postgres, pg_signal_backend), so it can signal no backend but its own. BYPASSRLS
-- when this database lets it be granted, so a table with row policies answers its rows; it adds no column.
--
-- Re-runnable, and re-run after a table or column is added to public:
--   psql -X -w -v ON_ERROR_STOP=1 -d postgresql://postgres@<host>:<port>/postgres -f warden/sql/cerberus_diag_role.sql
-- The password is never written here: it is set apart (ALTER ROLE cerberus_diag PASSWORD …) and kept only in ~/.pgpass
-- of the account the warden runs as.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'cerberus_diag') THEN
    CREATE ROLE cerberus_diag LOGIN NOCREATEDB NOCREATEROLE NOINHERIT;
  END IF;
END $$;
-- SUPERUSER and REPLICATION are left at their defaults (off): only a superuser may name them.
ALTER ROLE cerberus_diag LOGIN NOCREATEDB NOCREATEROLE NOINHERIT CONNECTION LIMIT 4;
ALTER ROLE cerberus_diag SET default_transaction_read_only = on;
ALTER ROLE cerberus_diag SET statement_timeout = '8s';
DO $$
BEGIN
  ALTER ROLE cerberus_diag BYPASSRLS;
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'cerberus_diag keeps row policies: this role may not grant BYPASSRLS';
END $$;
DO $$
DECLARE parent record;
BEGIN
  FOR parent IN SELECT r.rolname FROM pg_auth_members m JOIN pg_roles r ON r.oid = m.roleid
                WHERE m.member = (SELECT oid FROM pg_roles WHERE rolname = 'cerberus_diag') LOOP
    EXECUTE format('REVOKE %I FROM cerberus_diag', parent.rolname);
  END LOOP;
END $$;
GRANT USAGE ON SCHEMA public TO cerberus_diag;
DO $$
DECLARE col record;
BEGIN
  FOR col IN
    SELECT c.oid::regclass AS rel, a.attname, a.attname ~* '(password|passwd|hash|salt|secret|token|key|credential)' AS secret
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
    WHERE n.nspname = 'public' AND c.relkind IN ('r', 'v', 'm', 'p', 'f')
  LOOP
    BEGIN
      IF col.secret THEN
        EXECUTE format('REVOKE SELECT (%I) ON %s FROM cerberus_diag', col.attname, col.rel);
      ELSE
        EXECUTE format('GRANT SELECT (%I) ON %s TO cerberus_diag', col.attname, col.rel);
      END IF;
    EXCEPTION WHEN insufficient_privilege THEN
      RAISE NOTICE 'not granted: %.%', col.rel, col.attname;
    END;
  END LOOP;
END $$;
