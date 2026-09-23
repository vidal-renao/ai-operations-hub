CREATE OR REPLACE FUNCTION hub.authenticate_api_key(p_key_hash text)
RETURNS TABLE (id uuid, tenant_id uuid, scopes text[])
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, hub
AS $$
BEGIN
  RETURN QUERY
  UPDATE hub.api_key AS k
     SET last_used_at = now(), updated_at = now()
   WHERE k.key_hash = p_key_hash
     AND k.status = 'active'
     AND (k.expires_at IS NULL OR k.expires_at > now())
  RETURNING k.id, k.tenant_id, k.scopes;
END;
$$;

REVOKE ALL ON FUNCTION hub.authenticate_api_key(text) FROM PUBLIC;
COMMENT ON FUNCTION hub.authenticate_api_key(text)
  IS 'Server-only API key bootstrap lookup. Returns tenant only after hash/status/expiry validation and updates last_used_at atomically.';
