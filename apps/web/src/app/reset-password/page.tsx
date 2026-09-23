import { getMessages } from '@/lib/i18n';
import { ResetPasswordClient } from './reset-password-client';

export default async function ResetPasswordPage() {
  const messages = await getMessages('auth.reset');
  return <ResetPasswordClient messages={messages} />;
}
