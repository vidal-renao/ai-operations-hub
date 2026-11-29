import { describe, it, expect } from 'vitest';
import { resolveNavigation } from '../navigation.js';
import type { HubConfig } from '@hub/core';

const testConfig: HubConfig = {
  moduleRegistry: { version: 1, modules: [] },
  navOrder: {
    version: 1,
    order: [
      { bucket: 'home',     label: 'Dashboard',      position: 0 },
      { bucket: 'modules',  label: 'Operations',     position: 1 },
      { bucket: 'ai',       label: 'AI',             position: 2 },
      { bucket: 'insights', label: 'Analytics',      position: 3 },
      { bucket: 'admin',    label: 'Administration', position: 4 },
    ],
  },
  rbac: { version: 1, permissions: [], presetRoles: [] },
  industryTemplates: { version: 1, templates: [] },
};

describe('resolveNavigation', () => {
  it('Hotel / IT / Legal produce 3 distinct menus from one build', () => {
    const hotel = resolveNavigation({
      activeModules: ['hotel', 'crm', 'finance', 'knowledge', 'ai_agents', 'automation'],
      userPermissions: ['*'],
      config: testConfig,
    });
    const itsm = resolveNavigation({
      activeModules: ['itsm', 'crm', 'documents', 'knowledge', 'ai_agents', 'automation'],
      userPermissions: ['*'],
      config: testConfig,
    });
    const legal = resolveNavigation({
      activeModules: ['legal', 'crm', 'documents', 'finance', 'knowledge', 'ai_agents'],
      userPermissions: ['*'],
      config: testConfig,
    });

    const hrefs = (s: ReturnType<typeof resolveNavigation>) =>
      s.flatMap(sec => sec.items.map(i => i.href)).sort();

    expect(hrefs(hotel)).not.toEqual(hrefs(itsm));
    expect(hrefs(itsm)).not.toEqual(hrefs(legal));
    expect(hrefs(hotel)).not.toEqual(hrefs(legal));
  });

  it('hotel has hotel-specific nav, itsm has ticket nav', () => {
    const hotel = resolveNavigation({ activeModules: ['hotel'], userPermissions: ['*'], config: testConfig });
    const itsm  = resolveNavigation({ activeModules: ['itsm'],  userPermissions: ['*'], config: testConfig });

    const hotelHrefs = hotel.flatMap(s => s.items.map(i => i.href));
    const itsmHrefs  = itsm.flatMap(s => s.items.map(i => i.href));

    expect(hotelHrefs.some(h => h.startsWith('/hotel/'))).toBe(true);
    expect(itsmHrefs.some(h => h.startsWith('/itsm/'))).toBe(true);
    expect(hotelHrefs.some(h => h.startsWith('/itsm/'))).toBe(false);
    expect(itsmHrefs.some(h => h.startsWith('/hotel/'))).toBe(false);
  });

  it('permission filtering hides restricted items', () => {
    const sections = resolveNavigation({
      activeModules: ['itsm', 'ai_agents'],
      userPermissions: ['platform.dashboard.view', 'itsm.ticket.view', 'ai.copilot.use'],
      config: testConfig,
    });
    const hrefs = sections.flatMap(s => s.items.map(i => i.href));

    expect(hrefs).toContain('/itsm/tickets');
    expect(hrefs).not.toContain('/itsm/assets');    // requires itsm.asset.manage
    expect(hrefs).not.toContain('/ai/agents');       // requires ai.agents.manage
    expect(hrefs).toContain('/ai/copilot');
  });

  it('exposes common CRM tasks only to CRM readers', () => {
    const reader = resolveNavigation({ activeModules: ['crm'], userPermissions: ['crm.record.view'], config: testConfig });
    const outsider = resolveNavigation({ activeModules: ['crm'], userPermissions: [], config: testConfig });
    expect(reader.flatMap((section) => section.items.map((item) => item.href))).toContain('/crm/tasks');
    expect(outsider.flatMap((section) => section.items.map((item) => item.href))).not.toContain('/crm/tasks');
  });

  it('shows sector screens only when their module and CRM permission are active', () => {
    const hotelReader = resolveNavigation({ activeModules: ['hotel', 'crm'], userPermissions: ['crm.record.view'], config: testConfig });
    const hotelOutsider = resolveNavigation({ activeModules: ['hotel'], userPermissions: [], config: testConfig });
    const realEstateReader = resolveNavigation({ activeModules: ['real_estate', 'crm'], userPermissions: ['crm.record.view'], config: testConfig });
    const hrefs = (sections: ReturnType<typeof resolveNavigation>) => sections.flatMap((section) => section.items.map((item) => item.href));
    expect(hrefs(hotelReader)).toContain('/hotel/reservations');
    expect(hrefs(hotelOutsider)).not.toContain('/hotel/reservations');
    expect(hrefs(realEstateReader)).toContain('/real-estate/properties');
    expect(hrefs(hotelReader)).not.toContain('/real-estate/properties');
  });

  it('requires both CRM view and asset management for MSP assets and maintenance', () => {
    const hrefs = (permissions: string[]) => resolveNavigation({ activeModules: ['msp_crm'], userPermissions: permissions, config: testConfig })
      .flatMap((section) => section.items.map((item) => item.href));
    expect(hrefs(['crm.record.view'])).not.toContain('/crm/msp/assets');
    expect(hrefs(['itsm.asset.manage'])).not.toContain('/crm/msp/maintenance');
    expect(hrefs(['crm.record.view', 'itsm.asset.manage'])).toEqual(expect.arrayContaining(['/crm/msp/assets', '/crm/msp/maintenance']));
  });

  it('sections are ordered by nav.order position (home < modules < ai < insights < admin)', () => {
    const sections = resolveNavigation({
      activeModules: ['itsm', 'analytics', 'ai_agents'],
      userPermissions: ['*'],
      config: testConfig,
    });
    const buckets = sections.map(s => s.bucket);

    const idx = (b: string) => buckets.indexOf(b);
    expect(idx('home')).toBeLessThan(idx('modules'));
    expect(idx('modules')).toBeLessThan(idx('ai'));
    expect(idx('ai')).toBeLessThan(idx('insights'));
    expect(idx('insights')).toBeLessThan(idx('admin'));
  });

  it('platform nav (Dashboard + Admin) is always present', () => {
    const sections = resolveNavigation({
      activeModules: [],
      userPermissions: ['*'],
      config: testConfig,
    });
    const hrefs = sections.flatMap(s => s.items.map(i => i.href));

    expect(hrefs).toContain('/dashboard');
    expect(hrefs).toContain('/admin/settings');
  });

  it('wildcard owner permission grants all entries', () => {
    const sections = resolveNavigation({
      activeModules: ['itsm'],
      userPermissions: ['*'],
      config: testConfig,
    });
    const hrefs = sections.flatMap(s => s.items.map(i => i.href));

    expect(hrefs).toContain('/itsm/tickets');
    expect(hrefs).toContain('/itsm/assets');
  });
});
