-- Requires reviewed baseline plus CRM migrations 014 and 015.
-- Room assignment requires an explicit hotel policy. No global extension is needed.
BEGIN;

CREATE TABLE hub.hotel_settings (
  tenant_id uuid PRIMARY KEY REFERENCES hub.organization(id) ON DELETE CASCADE,
  pending_blocks_room boolean NOT NULL,
  currency text CHECK (currency IS NULL OR currency ~ '^[A-Z]{3}$'),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE hub.hotel_guest (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES hub.organization(id) ON DELETE CASCADE,
  contact_id uuid NOT NULL,
  preferences text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT hotel_guest_id_tenant_unique UNIQUE (id, tenant_id),
  CONSTRAINT hotel_guest_contact_tenant_unique UNIQUE (contact_id, tenant_id),
  CONSTRAINT hotel_guest_contact_tenant_fk FOREIGN KEY (contact_id, tenant_id)
    REFERENCES hub.crm_contact(id, tenant_id) ON DELETE RESTRICT
);

CREATE TABLE hub.hotel_room (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES hub.organization(id) ON DELETE CASCADE,
  label text NOT NULL,
  room_type text NOT NULL,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT hotel_room_id_tenant_unique UNIQUE (id, tenant_id),
  CONSTRAINT hotel_room_label_tenant_unique UNIQUE (label, tenant_id)
);

CREATE TABLE hub.hotel_reservation (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES hub.organization(id) ON DELETE CASCADE,
  guest_id uuid NOT NULL,
  title text NOT NULL,
  status text NOT NULL CHECK (status IN ('request', 'pending', 'confirmed', 'cancelled')),
  company_account_id uuid,
  agency_account_id uuid,
  room_id uuid,
  requested_room_type text,
  check_in date,
  check_out date,
  preferences text,
  quote_notes text,
  notes text,
  pricing_mode text,
  currency text,
  nightly_rate_minor numeric CHECK (nightly_rate_minor IS NULL OR (nightly_rate_minor >= 0 AND nightly_rate_minor = trunc(nightly_rate_minor) AND nightly_rate_minor <= 99999999999999999999)),
  total_minor numeric CHECK (total_minor IS NULL OR (total_minor >= 0 AND total_minor = trunc(total_minor) AND total_minor <= 99999999999999999999)),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT hotel_reservation_dates_check CHECK (
    (check_in IS NULL AND check_out IS NULL AND status IN ('request', 'cancelled')) OR
    (check_in IS NOT NULL AND check_out IS NOT NULL AND check_out > check_in)
  ),
  CONSTRAINT hotel_reservation_quote_check CHECK (COALESCE((
    (pricing_mode IS NULL AND currency IS NULL AND nightly_rate_minor IS NULL AND total_minor IS NULL) OR
    (pricing_mode = 'manual' AND currency ~ '^[A-Z]{3}$' AND currency IS NOT NULL AND total_minor IS NOT NULL AND nightly_rate_minor IS NULL) OR
    (pricing_mode = 'nightly' AND currency ~ '^[A-Z]{3}$' AND currency IS NOT NULL AND total_minor IS NOT NULL AND nightly_rate_minor IS NOT NULL AND check_in IS NOT NULL AND check_out IS NOT NULL AND total_minor = nightly_rate_minor * (check_out - check_in))
  ), false)),
  CONSTRAINT hotel_reservation_guest_tenant_fk FOREIGN KEY (guest_id, tenant_id)
    REFERENCES hub.hotel_guest(id, tenant_id) ON DELETE RESTRICT,
  CONSTRAINT hotel_reservation_room_tenant_fk FOREIGN KEY (room_id, tenant_id)
    REFERENCES hub.hotel_room(id, tenant_id) ON DELETE RESTRICT,
  CONSTRAINT hotel_reservation_company_tenant_fk FOREIGN KEY (company_account_id, tenant_id)
    REFERENCES hub.crm_account(id, tenant_id) ON DELETE RESTRICT,
  CONSTRAINT hotel_reservation_agency_tenant_fk FOREIGN KEY (agency_account_id, tenant_id)
    REFERENCES hub.crm_account(id, tenant_id) ON DELETE RESTRICT
);

CREATE INDEX hotel_guest_tenant_created_idx ON hub.hotel_guest (tenant_id, created_at, id);
CREATE INDEX hotel_room_tenant_created_idx ON hub.hotel_room (tenant_id, created_at, id);
CREATE INDEX hotel_reservation_tenant_created_idx ON hub.hotel_reservation (tenant_id, created_at, id);
CREATE INDEX hotel_reservation_tenant_room_dates_idx ON hub.hotel_reservation (tenant_id, room_id, check_in, check_out);

-- Every assignment and policy change locks the same tenant settings row. The no-op
-- update also produces a serialization failure for a stale REPEATABLE READ snapshot.
CREATE FUNCTION hub.hotel_guard_reservation() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, hub AS $$
DECLARE pending_blocks boolean;
BEGIN
  IF NEW.room_id IS NULL THEN RETURN NEW; END IF;

  UPDATE hub.hotel_settings SET updated_at = updated_at
    WHERE tenant_id = NEW.tenant_id RETURNING pending_blocks_room INTO pending_blocks;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Hotel policy must be configured before room assignment' USING ERRCODE = '23514';
  END IF;

  IF NEW.status = 'confirmed' OR (NEW.status = 'pending' AND pending_blocks) THEN
    IF EXISTS (
      SELECT 1 FROM hub.hotel_reservation existing
      WHERE existing.tenant_id = NEW.tenant_id AND existing.room_id = NEW.room_id
        AND existing.id <> NEW.id
        AND (existing.status = 'confirmed' OR (existing.status = 'pending' AND pending_blocks))
        AND existing.check_in < NEW.check_out AND existing.check_out > NEW.check_in
    ) THEN
      RAISE EXCEPTION 'Room has an overlapping reservation' USING ERRCODE = '23P01';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER hotel_reservation_guard BEFORE INSERT OR UPDATE ON hub.hotel_reservation
  FOR EACH ROW EXECUTE FUNCTION hub.hotel_guard_reservation();

CREATE FUNCTION hub.hotel_guard_policy() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, hub AS $$
BEGIN
  IF NEW.pending_blocks_room THEN
    IF EXISTS (
      SELECT 1 FROM hub.hotel_reservation first_booking
      JOIN hub.hotel_reservation second_booking
        ON second_booking.tenant_id = first_booking.tenant_id
        AND second_booking.room_id = first_booking.room_id
        AND second_booking.id > first_booking.id
      WHERE first_booking.tenant_id = NEW.tenant_id AND first_booking.room_id IS NOT NULL
        AND first_booking.status IN ('pending', 'confirmed')
        AND second_booking.status IN ('pending', 'confirmed')
        AND first_booking.check_in < second_booking.check_out
        AND first_booking.check_out > second_booking.check_in
    ) THEN
      RAISE EXCEPTION 'Pending reservations overlap under the requested policy' USING ERRCODE = '23P01';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER hotel_policy_guard BEFORE INSERT OR UPDATE OF pending_blocks_room ON hub.hotel_settings
  FOR EACH ROW EXECUTE FUNCTION hub.hotel_guard_policy();

ALTER TABLE hub.hotel_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE hub.hotel_settings FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON hub.hotel_settings
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE hub.hotel_guest ENABLE ROW LEVEL SECURITY;
ALTER TABLE hub.hotel_guest FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON hub.hotel_guest
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE hub.hotel_room ENABLE ROW LEVEL SECURITY;
ALTER TABLE hub.hotel_room FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON hub.hotel_room
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE hub.hotel_reservation ENABLE ROW LEVEL SECURITY;
ALTER TABLE hub.hotel_reservation FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON hub.hotel_reservation
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

-- Grant privileges only to the inspected runtime role as part of the development baseline review.
COMMIT;
