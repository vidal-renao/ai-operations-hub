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

  function resolve(obj: Record<string, unknown>, parts: string[]): string {
    const [head, ...rest] = parts;
    if (!head) return '';
    const next = obj[head];
    if (rest.length === 0) return typeof next === 'string' ? next : String(next ?? '');
    if (typeof next === 'object' && next !== null) {
      return resolve(next as Record<string, unknown>, rest);
    }
    return '';
  }

  const nsObj = resolve(messages, namespace.split('.')) as unknown;
  const nsMessages = typeof nsObj === 'object' && nsObj !== null
    ? nsObj as Record<string, unknown>
    : {};

  return (key: string) => resolve(nsMessages, key.split('.'));
}
