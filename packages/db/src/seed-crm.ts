/**
 * CRM demo data + pure validation for db:seed.
 * No DB access here: seed.ts inserts these rows idempotently by natural key
 * (account: tenant+name, contact: tenant+email, deal: tenant+title).
 * All names are fictitious; emails use the .demo convention.
 *
 * NOTE: the database has NO unique index on these natural keys (hub_020 only has
 * plain indexes), so duplicates are possible via the CRM UI. validateCrmSeed rejects
 * duplicates in the demo data itself; seed.ts resolves references deterministically
 * (ORDER BY created_at, id LIMIT 1) and fails loudly instead of skipping silently.
 * See OQ-015.
 */
import { CRM_DEAL_STAGES } from './schema/crm.js';
import type { CrmDealStage } from './schema/crm.js';

export interface SeedAccount {
  name: string;
  industry: string;
  website: string;
  phone: string;
}

export interface SeedContact {
  firstName: string;
  lastName: string;
  email: string;
  /** Natural key of the linked account, or null for an unlinked contact. */
  accountName: string | null;
}

export interface SeedDeal {
  title: string;
  accountName: string;
  /** Email of the linked contact, or null. */
  contactEmail: string | null;
  stage: CrmDealStage;
  /** numeric(14,2) as a string with exactly 2 decimals. */
  amount: string;
  currency: 'CHF' | 'EUR';
  /** Expected close date = seed date + N days (always in the future). */
  closeInDays: number;
}

export interface CrmSeed {
  accounts: SeedAccount[];
  contacts: SeedContact[];
  deals: SeedDeal[];
}

/** Loose shape accepted by the validator (stage/currency unchecked at type level). */
export interface CrmSeedInput {
  accounts: SeedAccount[];
  contacts: SeedContact[];
  deals: Array<Omit<SeedDeal, 'stage' | 'currency'> & { stage: string; currency: string }>;
}

export const CRM_SEED_BY_SLUG: Record<string, CrmSeed> = {
  'grand-vista-hotel': {
    accounts: [
      { name: 'Alpenreisen Demo AG', industry: 'Turismo', website: 'https://alpenreisen.demo', phone: '+41 61 555 01 10' },
      { name: 'Rheinblick Events GmbH', industry: 'Eventos y congresos', website: 'https://rheinblick-events.demo', phone: '+41 61 555 01 20' },
      { name: 'Seeland Tours SA', industry: 'Turismo', website: 'https://seeland-tours.demo', phone: '+41 32 555 01 30' },
    ],
    contacts: [
      { firstName: 'Nora', lastName: 'Keller', email: 'nora.keller@grandvista.demo', accountName: 'Alpenreisen Demo AG' },
      { firstName: 'Jonas', lastName: 'Frei', email: 'jonas.frei@grandvista.demo', accountName: 'Rheinblick Events GmbH' },
      { firstName: 'Lea', lastName: 'Baumann', email: 'lea.baumann@grandvista.demo', accountName: 'Seeland Tours SA' },
      { firstName: 'Tim', lastName: 'Suter', email: 'tim.suter@grandvista.demo', accountName: null },
    ],
    deals: [
      { title: 'Contrato grupos 2027 - Alpenreisen', accountName: 'Alpenreisen Demo AG', contactEmail: null, stage: 'lead', amount: '18500.00', currency: 'CHF', closeInDays: 60 },
      { title: 'Congreso anual - Rheinblick', accountName: 'Rheinblick Events GmbH', contactEmail: 'jonas.frei@grandvista.demo', stage: 'qualified', amount: '42000.00', currency: 'CHF', closeInDays: 45 },
      { title: 'Paquete verano - Seeland', accountName: 'Seeland Tours SA', contactEmail: 'lea.baumann@grandvista.demo', stage: 'proposal', amount: '27350.50', currency: 'EUR', closeInDays: 30 },
      { title: 'Convenio corporativo - Alpenreisen', accountName: 'Alpenreisen Demo AG', contactEmail: 'nora.keller@grandvista.demo', stage: 'won', amount: '9800.00', currency: 'CHF', closeInDays: 15 },
    ],
  },
  'novatech-msp': {
    accounts: [
      { name: 'Muster Logistik AG', industry: 'Logística', website: 'https://muster-logistik.demo', phone: '+41 61 555 02 10' },
      { name: 'Beispiel Treuhand GmbH', industry: 'Servicios financieros', website: 'https://beispiel-treuhand.demo', phone: '+41 61 555 02 20' },
      { name: 'Demo Maschinenbau SA', industry: 'Industria', website: 'https://demo-maschinenbau.demo', phone: '+41 62 555 02 30' },
    ],
    contacts: [
      { firstName: 'Reto', lastName: 'Hofmann', email: 'reto.hofmann@novatech.demo', accountName: 'Muster Logistik AG' },
      { firstName: 'Elena', lastName: 'Vogel', email: 'elena.vogel@novatech.demo', accountName: 'Beispiel Treuhand GmbH' },
      { firstName: 'Samuel', lastName: 'Roth', email: 'samuel.roth@novatech.demo', accountName: 'Demo Maschinenbau SA' },
      { firstName: 'Mia', lastName: 'Zürcher', email: 'mia.zuercher@novatech.demo', accountName: null },
    ],
    deals: [
      { title: 'Managed Services - Muster Logistik', accountName: 'Muster Logistik AG', contactEmail: null, stage: 'lead', amount: '36000.00', currency: 'CHF', closeInDays: 75 },
      { title: 'Migracion M365 - Beispiel Treuhand', accountName: 'Beispiel Treuhand GmbH', contactEmail: 'elena.vogel@novatech.demo', stage: 'qualified', amount: '14900.00', currency: 'CHF', closeInDays: 40 },
      { title: 'Backup y DR - Demo Maschinenbau', accountName: 'Demo Maschinenbau SA', contactEmail: 'samuel.roth@novatech.demo', stage: 'proposal', amount: '22750.00', currency: 'EUR', closeInDays: 25 },
      { title: 'Soporte anual - Muster Logistik', accountName: 'Muster Logistik AG', contactEmail: 'reto.hofmann@novatech.demo', stage: 'won', amount: '12400.00', currency: 'CHF', closeInDays: 10 },
    ],
  },
  'lex-partners-legal': {
    accounts: [
      { name: 'Beispielbau Holding AG', industry: 'Construcción', website: 'https://beispielbau.demo', phone: '+41 44 555 03 10' },
      { name: 'Fiktiv Pharma SA', industry: 'Farmacéutica', website: 'https://fiktiv-pharma.demo', phone: '+41 61 555 03 20' },
      { name: 'Muster Immobilien GmbH', industry: 'Inmobiliaria', website: 'https://muster-immobilien.demo', phone: '+41 31 555 03 30' },
    ],
    contacts: [
      { firstName: 'Clara', lastName: 'Steiner', email: 'clara.steiner@lexpartners.demo', accountName: 'Beispielbau Holding AG' },
      { firstName: 'David', lastName: 'Marti', email: 'david.marti@lexpartners.demo', accountName: 'Fiktiv Pharma SA' },
      { firstName: 'Iris', lastName: 'Gerber', email: 'iris.gerber@lexpartners.demo', accountName: 'Muster Immobilien GmbH' },
      { firstName: 'Paul', lastName: 'Weber', email: 'paul.weber@lexpartners.demo', accountName: null },
    ],
    deals: [
      { title: 'Asesoria M&A - Beispielbau', accountName: 'Beispielbau Holding AG', contactEmail: null, stage: 'lead', amount: '85000.00', currency: 'CHF', closeInDays: 90 },
      { title: 'Compliance regulatorio - Fiktiv Pharma', accountName: 'Fiktiv Pharma SA', contactEmail: 'david.marti@lexpartners.demo', stage: 'qualified', amount: '31200.00', currency: 'EUR', closeInDays: 50 },
      { title: 'Contratos de arrendamiento - Muster Immobilien', accountName: 'Muster Immobilien GmbH', contactEmail: 'iris.gerber@lexpartners.demo', stage: 'proposal', amount: '16800.00', currency: 'CHF', closeInDays: 35 },
      { title: 'Retainer anual - Beispielbau', accountName: 'Beispielbau Holding AG', contactEmail: 'clara.steiner@lexpartners.demo', stage: 'won', amount: '24000.00', currency: 'CHF', closeInDays: 20 },
    ],
  },
};

/** ISO date (YYYY-MM-DD, UTC) n days after `from`. */
export function closeDateFromOffset(from: Date, days: number): string {
  const d = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate() + days));
  return d.toISOString().slice(0, 10);
}

const AMOUNT_FORMAT = /^\d{1,12}\.\d{2}$/; // numeric(14,2) => max 999999999999.99
const CURRENCIES: readonly string[] = ['CHF', 'EUR'];

function duplicates(keys: string[]): string[] {
  return keys.filter((k, i) => keys.indexOf(k) !== i);
}

/** Returns a list of human-readable errors; empty means valid. */
export function validateCrmSeed(seed: CrmSeedInput): string[] {
  const errors: string[] = [];
  const accountNames = new Set(seed.accounts.map((a) => a.name));
  const contactEmails = new Set(seed.contacts.map((c) => c.email));

  const keyGroups: Array<[string, string[]]> = [
    ['account name', seed.accounts.map((a) => a.name)],
    ['contact email', seed.contacts.map((c) => c.email)],
    ['deal title', seed.deals.map((d) => d.title)],
  ];
  for (const [label, keys] of keyGroups) {
    for (const k of duplicates(keys)) errors.push(`duplicate ${label}: ${k}`);
  }

  for (const c of seed.contacts) {
    if (c.accountName !== null && !accountNames.has(c.accountName)) {
      errors.push(`contact ${c.email}: unknown account "${c.accountName}"`);
    }
  }

  for (const d of seed.deals) {
    if (!CRM_DEAL_STAGES.some((s) => s === d.stage)) {
      errors.push(`deal "${d.title}": invalid stage "${d.stage}"`);
    }
    if (!AMOUNT_FORMAT.test(d.amount) || !(Number(d.amount) > 0)) {
      errors.push(`deal "${d.title}": invalid amount "${d.amount}" (must be >0, <=999999999999.99, 2 decimals)`);
    }
    if (!CURRENCIES.includes(d.currency)) {
      errors.push(`deal "${d.title}": invalid currency "${d.currency}"`);
    }
    if (!Number.isInteger(d.closeInDays) || d.closeInDays <= 0) {
      errors.push(`deal "${d.title}": closeInDays must be a positive integer`);
    }
    if (!accountNames.has(d.accountName)) {
      errors.push(`deal "${d.title}": unknown account "${d.accountName}"`);
    }
    if (d.contactEmail !== null && !contactEmails.has(d.contactEmail)) {
      errors.push(`deal "${d.title}": unknown contact "${d.contactEmail}"`);
    }
  }

  return errors;
}

export type CrmEntity = 'account' | 'contact' | 'deal';

/** Error message with context; only demo natural keys, never other row values. */
export function formatCrmSeedError(slug: string, entity: CrmEntity, key: string, cause: unknown): string {
  const message = cause instanceof Error ? cause.message : String(cause);
  return `CRM seed failed for ${slug} (${entity} "${key}"): ${message}`;
}

export function missingReferenceMessage(
  slug: string,
  refEntity: 'account' | 'contact',
  refKey: string,
  entity: CrmEntity,
  key: string,
): string {
  return `CRM seed ${slug}: ${refEntity} "${refKey}" not found for ${entity} "${key}"`;
}

export interface CrmCount {
  inserted: number;
  /** Rows whose natural key already existed (confirmed by an existence check). */
  present: number;
  total: number;
}

export interface CrmCounts {
  accounts: CrmCount;
  contacts: CrmCount;
  deals: CrmCount;
}

export function formatCrmSummary(tenantName: string, c: CrmCounts): string {
  return (
    `CRM ${tenantName}: inserted ${c.accounts.inserted}/${c.accounts.total} accounts, ` +
    `${c.contacts.inserted}/${c.contacts.total} contacts, ${c.deals.inserted}/${c.deals.total} deals ` +
    `(already present: ${c.accounts.present} accounts, ${c.contacts.present} contacts, ${c.deals.present} deals)`
  );
}
