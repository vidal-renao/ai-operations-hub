-- hub_021: revoke the anon SELECT grant on hub.organization (least privilege).
-- RLS already denies anon (_deny_api_by_default policy); this removes the unused grant.
REVOKE SELECT ON hub.organization FROM anon;
