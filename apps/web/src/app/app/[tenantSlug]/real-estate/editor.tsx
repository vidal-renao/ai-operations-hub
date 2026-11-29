import Link from 'next/link';
import { notFound } from 'next/navigation';
import { TRPCError } from '@trpc/server';
import { z } from 'zod';
import { hasPermission } from '@hub/core';
import { getTranslations } from '@/lib/i18n';
import { crmRouter } from '@/server/routers/crm';
import { RealEstateForm, RealEstateDetails } from '@/components/real-estate/record-form';
import type { RealEstateRecord } from '@/components/real-estate/record-form';
import type { RealEstateSection } from '@/components/real-estate/navigation';
import { REAL_ESTATE_PAGE_SIZE } from '@/components/real-estate/record-list';
import { minorToMajor } from '@/lib/real-estate-money';
import { getRealEstateCaller, parseRealEstatePage, realEstatePageQuery } from './data';
import {
  saveOfferAction, saveOperationAction, savePropertyAction, saveProspectAction, saveVisitAction,
} from './actions';

const actions = {
  properties: savePropertyAction,
  prospects: saveProspectAction,
  visits: saveVisitAction,
  offers: saveOfferAction,
  operations: saveOperationAction,
};
const newKeys = {
  properties: 'newProperty', prospects: 'newInterest', visits: 'newVisit', offers: 'newOffer', operations: 'newOperation',
};

export interface RealEstateEditorProps {
  params: Promise<{ tenantSlug: string; id?: string }>;
  searchParams: Promise<{ error?: string; propertyId?: string; matchesPage?: string | string[] }>;
}

export async function RealEstateEditor({ params, searchParams, section, isNew }: RealEstateEditorProps & {
  section: RealEstateSection;
  isNew: boolean;
}) {
  const { tenantSlug, id } = await params;
  const { session, caller } = await getRealEstateCaller(tenantSlug, isNew ? 'crm.record.manage' : 'crm.record.view');
  const base = `/app/${session.tenantSlug}/real-estate/${section}`;
  let record: RealEstateRecord | undefined;
  if (!isNew) {
    if (!id) notFound();
    try {
      record = section === 'properties' ? await caller.properties.get({ tenantSlug: session.tenantSlug, id })
        : section === 'prospects' ? await caller.prospects.get({ tenantSlug: session.tenantSlug, id })
          : section === 'visits' ? await caller.visits.get({ tenantSlug: session.tenantSlug, id })
            : section === 'offers' ? await caller.offers.get({ tenantSlug: session.tenantSlug, id })
              : await caller.operations.get({ tenantSlug: session.tenantSlug, id });
    } catch (error) {
      if (error instanceof TRPCError && (error.code === 'NOT_FOUND' || error.code === 'BAD_REQUEST')) notFound();
      throw error;
    }
  }
  const canManage = hasPermission(session.permissions, 'crm.record.manage');
  const t = await getTranslations('realEstate');
  const crm = crmRouter.createCaller({ actorId: session.actorId, tenantSlug: session.tenantSlug, userPermissions: session.permissions });
  const search = await searchParams;
  // Resolve this module before loading CRM relation options on a new form.
  const moduleSettings = await realEstatePageQuery(() => caller.settings.get({ tenantSlug: session.tenantSlug }));
  const contacts = await realEstatePageQuery(() => crm.contacts.options({ tenantSlug: session.tenantSlug }));
  const properties = ['visits', 'offers', 'operations'].includes(section)
    ? await realEstatePageQuery(() => caller.properties.options({ tenantSlug: session.tenantSlug })) : [];
  const selectedPropertyId = section === 'operations' ? record?.propertyId ?? search.propertyId : undefined;
  if (selectedPropertyId && !z.string().uuid().safeParse(selectedPropertyId).success) notFound();
  const offers = section === 'operations' && selectedPropertyId
    ? await realEstatePageQuery(() => caller.offers.options({ tenantSlug: session.tenantSlug, propertyId: selectedPropertyId })) : [];
  const lookupContact = (contactId?: string | null) => contacts.find((item) => item.id === contactId)?.name ?? contactId;
  const lookupProperty = (propertyId?: string | null) => properties.find((item) => item.id === propertyId)?.title ?? propertyId;
  const title = isNew ? t(newKeys[section])
    : record?.title ?? (record?.contactId ? lookupContact(record.contactId) : null) ?? (record?.propertyId ? lookupProperty(record.propertyId) : null) ?? t(section);
  const linkedOffer = record?.offerId ? offers.find((item) => item.id === record.offerId) : undefined;
  const offerName = linkedOffer ? `${minorToMajor(linkedOffer.amountMinor, linkedOffer.currency)} ${linkedOffer.currency}` : record?.offerId ?? undefined;
  const matchedPage = section === 'prospects' && record ? parseRealEstatePage(search.matchesPage) : 0;
  const matches = section === 'prospects' && record && id
    ? await realEstatePageQuery(() => caller.properties.match({
      tenantSlug: session.tenantSlug, prospectId: id,
      limit: REAL_ESTATE_PAGE_SIZE + 1, offset: matchedPage * REAL_ESTATE_PAGE_SIZE,
    })) : [];

  return <div className="max-w-3xl p-6">
    <Link href={base} className="text-primary text-small hover:underline">{t('back')}</Link>
    <h1 className="my-6 text-h2 font-bold text-ink">{title}</h1>
    {search.error && <p role="alert" className="mb-5 text-warning">{t(search.error === 'invalid' ? 'invalid' : search.error === 'currencyChanged' ? 'currencyChanged' : 'saveFailed')}</p>}
    {section === 'operations' && isNew && !selectedPropertyId ? <form method="get" className="max-w-2xl space-y-4">
      <label htmlFor="operation-property" className="block text-small font-medium">{t('selectPropertyFirst')}</label>
      <select id="operation-property" name="propertyId" required defaultValue=""
        className="w-full rounded-md border border-hub-slate-300 bg-white px-3 py-2">
        <option value="">{t('noSelection')}</option>
        {properties.map((property) => <option key={property.id} value={property.id}>{property.title}</option>)}
      </select>
      <button type="submit" className="rounded-md bg-primary px-4 py-2 font-semibold text-white">{t('continue')}</button>
    </form> : canManage ? <RealEstateForm section={section} tenantSlug={session.tenantSlug}
      record={record ?? (selectedPropertyId ? { id: '', propertyId: selectedPropertyId } : undefined)}
      currency={moduleSettings?.currency ?? null}
      contacts={contacts.map((contact) => ({ id: contact.id, label: contact.name }))}
      properties={(section === 'operations' && selectedPropertyId ? properties.filter((property) => property.id === selectedPropertyId) : properties)
        .map((property) => ({ id: property.id, label: property.title }))}
      offers={offers.map((offer) => ({ id: offer.id, label: `${minorToMajor(offer.amountMinor, offer.currency)} ${offer.currency} · ${t(`offer${offer.status[0]!.toUpperCase()}${offer.status.slice(1)}`)}` }))}
      action={actions[section]} t={t} />
      : record && <RealEstateDetails section={section} record={record}
        contactName={lookupContact(section === 'properties' ? record.ownerContactId : record.contactId) ?? undefined}
        propertyName={lookupProperty(record.propertyId) ?? undefined} offerName={offerName} t={t} />}
    {section === 'prospects' && record && <section className="mt-8 border-t border-hub-slate-200 pt-6">
      <h2 className="mb-4 text-h3 font-semibold">{t('matches')}</h2>
      {matches.length === 0 ? <p className="text-hub-slate-600">{t('noMatches')}</p> : <ul className="space-y-2">
        {matches.slice(0, REAL_ESTATE_PAGE_SIZE).map((property) => <li key={property.id}>
          <Link href={`/app/${session.tenantSlug}/real-estate/properties/${property.id}`} className="text-primary hover:underline">{property.title}</Link>
          {property.address && <span className="ml-2 text-small text-hub-slate-600">{property.address}</span>}
        </li>)}
      </ul>}
      {(matchedPage > 0 || matches.length > REAL_ESTATE_PAGE_SIZE) && <nav aria-label={t('pagination')} className="mt-4 flex justify-between text-small">
        {matchedPage > 0 ? <Link href={`${base}/${id}?matchesPage=${matchedPage - 1}`} className="text-primary">{t('previous')}</Link> : <span />}
        {matches.length > REAL_ESTATE_PAGE_SIZE && <Link href={`${base}/${id}?matchesPage=${matchedPage + 1}`} className="text-primary">{t('next')}</Link>}
      </nav>}
    </section>}
  </div>;
}
