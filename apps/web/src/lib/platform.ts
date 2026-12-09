import { getLocale, getMessages } from './i18n';
import { makeT, type PlatformLocale } from './platform-text';

/** Server-only: translator, raw messages and locale for the `platform` namespace. */
export async function getPlatformText(): Promise<{
  t: ReturnType<typeof makeT>;
  messages: Record<string, unknown>;
  locale: PlatformLocale;
}> {
  const [messages, locale] = await Promise.all([getMessages('platform'), getLocale()]);
  return { t: makeT(messages), messages, locale };
}
