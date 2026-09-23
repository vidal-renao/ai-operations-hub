import { getMessages } from '@/lib/i18n';
import { AuthCallbackClient } from './auth-callback-client';

export default async function AuthCallbackPage() {
  const messages = await getMessages('auth.callback');
  return <AuthCallbackClient messages={messages} />;
}
