-- Opt-in configuration inherits the forced tenant RLS policy on hotel_settings.
ALTER TABLE hub.hotel_settings ADD COLUMN public_booking jsonb;
ALTER TABLE hub.hotel_reservation ADD COLUMN web_booking_key uuid;
CREATE UNIQUE INDEX hotel_reservation_web_booking_key_idx
  ON hub.hotel_reservation (tenant_id, web_booking_key) WHERE web_booking_key IS NOT NULL;
