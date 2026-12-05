import { headers } from 'next/headers';
import en from '../../messages/en.json';
import es from '../../messages/es.json';

type Messages = typeof en;
type Locale = 'en' | 'es';

const catalog: Record<Locale, Messages> = { en, es };

function detectLocale(acceptLanguage: string | null): Locale {
  if (!acceptLanguage) return 'en';
  return acceptLanguage.toLowerCase().startsWith('es') ? 'es' : 'en';
}

/**
 * Pure: resolve a dot-separated key within a pre-selected namespace object.
 * Exported for unit testing without Next.js runtime.
 */
export function resolveKey(ns: Record<string, unknown>, key: string): string {
  const parts = key.split('.');
  let cur: unknown = ns;
  for (const part of parts) {
    if (typeof cur !== 'object' || cur === null) return '';
    cur = (cur as Record<string, unknown>)[part];
  }
  return typeof cur === 'string' ? cur : '';
}

/**
 * Pure: walk a dot-separated namespace path and return the sub-object.
 * Exported for unit testing without Next.js runtime.
 */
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

/** Server-only. The request locale (from Accept-Language), for number/date formatting. */
export async function getLocale(): Promise<Locale> {
  const hdrs = await headers();
  return detectLocale(hdrs.get('accept-language'));
}

/** Pure translation helper — usable in tests and server utilities without next/headers. */
export function translateFrom(
  messages: Record<string, unknown>,
  namespace: string,
  key: string,
): string {
  return resolveKey(getNamespace(messages, namespace), key);
}

/** The catalog, exported for tests. */
export const i18nCatalog: Record<Locale, Record<string, unknown>> = catalog as Record<
  Locale,
  Record<string, unknown>
>;

/**
 * Server-only. Returns a typed translation getter for the given namespace.
 * Locale is inferred from the Accept-Language header.
 *
 * Usage: const t = await getTranslations('itsm.tickets');
 *        t('status.open')  →  "Open" | "Abierto"
 */
export async function getTranslations(namespace: string): Promise<(key: string) => string> {
  const hdrs = await headers();
  const locale = detectLocale(hdrs.get('accept-language'));
  const messages = catalog[locale] as Record<string, unknown>;

  const ns = getNamespace(messages as Record<string, unknown>, namespace);
  return (key: string) => resolveKey(ns, key);
}

/**
 * Server-only. Returns the raw (nested) message object for a namespace so an
 * RSC can pass it to a client component as a serializable prop. Client side,
 * use msg() from '@/lib/i18n-client' to look keys up.
 */
export async function getMessages(namespace: string): Promise<Record<string, unknown>> {
  const hdrs = await headers();
  const locale = detectLocale(hdrs.get('accept-language'));
  return getNamespace(catalog[locale] as Record<string, unknown>, namespace);
}
