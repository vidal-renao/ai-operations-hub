import Link from 'next/link';
import type { HotelGuest, HotelRoom } from './types';

const inputClass =
  'w-full rounded-md border border-hub-slate-300 bg-white px-3 py-2 text-body text-ink focus:outline-none focus:ring-2 focus:ring-primary/50';
interface CommonProps {
  tenantSlug: string;
  action: (formData: FormData) => Promise<void>;
  t: (key: string) => string;
}

export function GuestForm({
  tenantSlug,
  record,
  contacts,
  action,
  t,
}: CommonProps & {
  record?: HotelGuest;
  contacts: { id: string; name: string }[];
}) {
  return (
    <form action={action} className="space-y-4 max-w-2xl">
      <input type="hidden" name="tenantSlug" value={tenantSlug} />
      <input type="hidden" name="id" value={record?.id ?? ''} />
      <div>
        <label htmlFor="hotel-contact" className="block text-small font-medium mb-1">
          {t('guests.contact')}
        </label>
        <select
          id="hotel-contact"
          name="contactId"
          required
          defaultValue={record?.contactId ?? ''}
          className={inputClass}
        >
          <option value="">{t('choose_contact')}</option>
          {contacts.map((contact) => (
            <option key={contact.id} value={contact.id}>
              {contact.name}
            </option>
          ))}
        </select>
        <Link
          href={`/app/${tenantSlug}/crm/contacts/new`}
          className="inline-block mt-2 text-small text-primary hover:underline"
        >
          {t('guests.create_contact')}
        </Link>
      </div>
      <div>
        <label htmlFor="hotel-preferences" className="block text-small font-medium mb-1">
          {t('preferences')}
        </label>
        <textarea
          id="hotel-preferences"
          name="preferences"
          maxLength={10_000}
          rows={5}
          defaultValue={record?.preferences ?? ''}
          className={inputClass}
        />
      </div>
      <div className="flex gap-4 items-center">
        <button type="submit" className="rounded-md bg-primary px-4 py-2 text-white font-semibold">
          {t('save')}
        </button>
        <Link href={`/app/${tenantSlug}/hotel/guests`} className="text-primary text-small">
          {t('cancel')}
        </Link>
      </div>
    </form>
  );
}

export function RoomForm({ tenantSlug, record, action, t }: CommonProps & { record?: HotelRoom }) {
  return (
    <form action={action} className="space-y-4 max-w-2xl">
      <input type="hidden" name="tenantSlug" value={tenantSlug} />
      <input type="hidden" name="id" value={record?.id ?? ''} />
      <div>
        <label htmlFor="hotel-room-label" className="block text-small font-medium mb-1">
          {t('rooms.label')}
        </label>
        <input
          id="hotel-room-label"
          name="label"
          required
          maxLength={255}
          defaultValue={record?.label ?? ''}
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor="hotel-room-type" className="block text-small font-medium mb-1">
          {t('rooms.type')}
        </label>
        <input
          id="hotel-room-type"
          name="roomType"
          required
          maxLength={255}
          defaultValue={record?.roomType ?? ''}
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor="hotel-notes" className="block text-small font-medium mb-1">
          {t('notes')}
        </label>
        <textarea
          id="hotel-notes"
          name="notes"
          maxLength={10_000}
          rows={5}
          defaultValue={record?.notes ?? ''}
          className={inputClass}
        />
      </div>
      <div className="flex gap-4 items-center">
        <button type="submit" className="rounded-md bg-primary px-4 py-2 text-white font-semibold">
          {t('save')}
        </button>
        <Link href={`/app/${tenantSlug}/hotel/rooms`} className="text-primary text-small">
          {t('cancel')}
        </Link>
      </div>
    </form>
  );
}
