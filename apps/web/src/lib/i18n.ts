import { cookies, headers } from 'next/headers';
import en from '../../messages/en.json';
import es from '../../messages/es.json';
import de from '../../messages/de.json';

type Messages = typeof en;
export type Locale = 'en' | 'es' | 'de';
export const LOCALE_COOKIE = 'hub_locale';

const catalog: Record<Locale, Messages> = { en, es, de };

export function normalizeLocale(value: string | null | undefined): Locale | null {
  if (!value) return null;
  const primary = value.trim().toLowerCase().split(/[-_]/)[0];
  return primary === 'en' || primary === 'es' || primary === 'de' ? primary : null;
}

function detectHeaderLocale(acceptLanguage: string | null): Locale {
  if (!acceptLanguage) return 'en';
  const ordered = acceptLanguage
    .split(',')
    .map((part) => part.trim().split(';')[0] ?? '')
    .map(normalizeLocale)
    .filter((value): value is Locale => value !== null);
  return ordered[0] ?? 'en';
}

async function resolveRequestLocale(): Promise<Locale> {
  const [cookieStore, hdrs] = await Promise.all([cookies(), headers()]);
  return normalizeLocale(cookieStore.get(LOCALE_COOKIE)?.value) ?? detectHeaderLocale(hdrs.get('accept-language'));
}

export function resolveKey(ns: Record<string, unknown>, key: string): string {
  const parts = key.split('.');
  let cur: unknown = ns;
  for (const part of parts) {
    if (typeof cur !== 'object' || cur === null) return '';
    cur = (cur as Record<string, unknown>)[part];
  }
  return typeof cur === 'string' ? cur : '';
}

export function getNamespace(
  messages: Record<string, unknown>,
  namespace: string,
): Record<string, unknown> {
  let ns: Record<string, unknown> = messages;
  for (const part of namespace.split('.')) {
    const next = ns[part];
    if (typeof next === 'object' && next !== null) {
      ns = next as Record<string, unknown>;
    } else {
      return {};
    }
  }
  return ns;
}

export function translateFrom(
  messages: Record<string, unknown>,
  namespace: string,
  key: string,
): string {
  return resolveKey(getNamespace(messages, namespace), key);
}

export const i18nCatalog: Record<Locale, Record<string, unknown>> = catalog as Record<
  Locale,
  Record<string, unknown>
>;

export async function getTranslations(namespace: string): Promise<(key: string) => string> {
  const locale = await resolveRequestLocale();
  const ns = getNamespace(catalog[locale] as Record<string, unknown>, namespace);
  return (key: string) => resolveKey(ns, key);
}

export async function getMessages(namespace: string): Promise<Record<string, unknown>> {
  const locale = await resolveRequestLocale();
  return getNamespace(catalog[locale] as Record<string, unknown>, namespace);
}
