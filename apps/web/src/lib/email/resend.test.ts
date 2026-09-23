import { afterEach, describe, expect, it, vi } from 'vitest';
import { EmailDeliveryError, sendWorkflowEmail } from './resend';

afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env['RESEND_API_KEY'];
  delete process.env['EMAIL_FROM'];
});

describe('workflow email delivery', () => {
  it('fails closed when provider credentials are absent', async () => {
    await expect(sendWorkflowEmail({
      to: 'user@example.com',
      subject: 'Test',
      text: 'Hello',
    })).rejects.toMatchObject({ code: 'email_transport_not_configured' });
  });

  it('rejects an invalid recipient before a provider call', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await expect(sendWorkflowEmail({
      to: 'not-an-email',
      subject: 'Test',
      text: 'Hello',
    })).rejects.toBeInstanceOf(EmailDeliveryError);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('reports sent only after a provider message id is returned', async () => {
    process.env['RESEND_API_KEY'] = 're_test';
    process.env['EMAIL_FROM'] = 'AI Operations Hub <noreply@example.com>';
    vi.stubGlobal('fetch', vi.fn(async () =>
      new Response(JSON.stringify({ id: 'msg_123' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    ));

    await expect(sendWorkflowEmail({
      to: 'user@example.com',
      subject: 'Test',
      text: 'Hello',
    })).resolves.toEqual({ transport: 'resend', messageId: 'msg_123' });
  });
});
