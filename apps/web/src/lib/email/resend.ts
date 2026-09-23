const RESEND_ENDPOINT = 'https://api.resend.com/emails';
const EMAIL_TIMEOUT_MS = 15_000;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export class EmailDeliveryError extends Error {
  constructor(
    message: string,
    public readonly code:
      | 'email_transport_not_configured'
      | 'invalid_recipient'
      | 'provider_timeout'
      | 'provider_rejected'
      | 'invalid_provider_response',
  ) {
    super(message);
    this.name = 'EmailDeliveryError';
  }
}

export interface EmailDeliveryResult {
  transport: 'resend';
  messageId: string;
}

function emailConfig(): { apiKey: string; from: string } {
  const apiKey = process.env['RESEND_API_KEY']?.trim();
  const from = process.env['EMAIL_FROM']?.trim();
  if (!apiKey || !from) {
    throw new EmailDeliveryError(
      'email_transport_not_configured: RESEND_API_KEY and EMAIL_FROM are required',
      'email_transport_not_configured',
    );
  }
  return { apiKey, from };
}

export async function sendWorkflowEmail(input: {
  to: string;
  subject: string;
  text: string;
  idempotencyKey: string;
}): Promise<EmailDeliveryResult> {
  const to = input.to.trim().toLowerCase();
  if (!EMAIL_RE.test(to)) {
    throw new EmailDeliveryError('invalid_recipient: recipient email is invalid', 'invalid_recipient');
  }
  if (!input.text.trim()) {
    throw new EmailDeliveryError('provider_rejected: email body is empty', 'provider_rejected');
  }

  const { apiKey, from } = emailConfig();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), EMAIL_TIMEOUT_MS);

  let response: Response;
  try {
    response = await fetch(RESEND_ENDPOINT, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': input.idempotencyKey.slice(0, 256),
      },
      body: JSON.stringify({
        from,
        to: [to],
        subject: input.subject.trim() || 'AI Operations Hub notification',
        text: input.text,
      }),
      signal: controller.signal,
      cache: 'no-store',
    });
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new EmailDeliveryError('provider_timeout: email provider timed out', 'provider_timeout');
    }
    throw new EmailDeliveryError('provider_rejected: email provider request failed', 'provider_rejected');
  } finally {
    clearTimeout(timeout);
  }

  const body = (await response.json().catch(() => ({}))) as { id?: unknown; message?: unknown };
  if (!response.ok) {
    const detail = typeof body.message === 'string' ? body.message.slice(0, 200) : `HTTP ${response.status}`;
    throw new EmailDeliveryError(`provider_rejected: ${detail}`, 'provider_rejected');
  }
  if (typeof body.id !== 'string' || body.id.length < 3) {
    throw new EmailDeliveryError('invalid_provider_response: missing message id', 'invalid_provider_response');
  }

  return { transport: 'resend', messageId: body.id };
}
