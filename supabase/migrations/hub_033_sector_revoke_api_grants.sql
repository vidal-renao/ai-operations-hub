-- hub_033: the sector CRM tables are reached only through the application's own connection
-- (RLS with app.tenant_id), never through the Supabase API roles. Postgres default privileges
-- may have granted them to `authenticated`; revoke explicitly (defence in depth, NFR-CRMSEC-01).
-- Idempotent and additive: REVOKE only; no data or structure changes.
BEGIN;
REVOKE ALL ON TABLE hub.crm_document_link FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE hub.crm_task FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE hub.hotel_guest FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE hub.hotel_reservation FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE hub.hotel_room FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE hub.hotel_settings FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE hub.msp_contract FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE hub.msp_maintenance FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE hub.msp_quote FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE hub.msp_quote_line FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE hub.msp_settings FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE hub.real_estate_offer FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE hub.real_estate_operation FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE hub.real_estate_property FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE hub.real_estate_prospect FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE hub.real_estate_settings FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE hub.real_estate_visit FROM PUBLIC, anon, authenticated;
COMMIT;
