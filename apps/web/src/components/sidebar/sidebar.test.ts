import { createElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import enMessages from '../../../messages/en.json';
import esMessages from '../../../messages/es.json';

vi.mock('@/app/auth/actions', () => ({ signOutAction: async (): Promise<void> => undefined }));

import { Sidebar } from './index';

function render(platform: Record<string, unknown>): string {
  return renderToStaticMarkup(
    createElement(Sidebar, { sections: [], tenantSlug: 'workspace-x', tenantName: 'Acme', messages: platform }),
  );
}

describe('Sidebar sign-out', () => {
  it('offers a submit button for sign-out in EN', () => {
    const html = render(enMessages.platform as Record<string, unknown>);
    expect(html).toContain('type="submit"');
    expect(html).toContain('Sign out');
  });

  it('offers it in ES, in both the mobile and desktop navigation', () => {
    const html = render(esMessages.platform as Record<string, unknown>);
    expect(html.match(/Cerrar sesión/g)?.length).toBe(2);
  });
});
