import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AccountMenu, type AccountMenuProps } from './account-menu';

const labels = { aria: 'Account', switchOrg: 'Switch organisation', signOut: 'Sign out' };

function render(over: Partial<AccountMenuProps> = {}): string {
  return renderToStaticMarkup(
    createElement(AccountMenu, {
      canSwitch: true,
      signOut: async () => undefined,
      labels,
      position: 'bottom',
      ...over,
    }),
  );
}

describe('AccountMenu', () => {
  it('always renders the sign-out button inside a labelled group', () => {
    const html = render({ canSwitch: false });
    expect(html).toContain('role="group"');
    expect(html).toContain('aria-label="Account"');
    expect(html).toMatch(/<button[^>]*type="submit"[^>]*>Sign out<\/button>/);
    expect(html).toContain('<form');
  });

  it('shows "switch organisation" as a link to / only when canSwitch is true', () => {
    expect(render({ canSwitch: true })).toMatch(/<a[^>]*href="\/"[^>]*>Switch organisation<\/a>/);
    expect(render({ canSwitch: false })).not.toContain('Switch organisation');
  });

  it('uses the supplied (translated) labels, not hardcoded text', () => {
    const html = render({ labels: { aria: 'Cuenta', switchOrg: 'Cambiar de organización', signOut: 'Cerrar sesión' } });
    expect(html).toContain('Cerrar sesión');
    expect(html).toContain('Cambiar de organización');
    expect(html).not.toContain('Sign out');
  });

  it('puts the separator on the side facing the nav list: top menu → border-b, bottom menu → border-t', () => {
    expect(render({ position: 'top' })).toContain('border-b');
    expect(render({ position: 'top' })).not.toContain('border-t');
    expect(render({ position: 'bottom' })).toContain('border-t');
    expect(render({ position: 'bottom' })).not.toContain('border-b');
  });
});
