import { describe, expect, it } from 'vitest';
import { canLinkMspContract } from './msp-contract-access';

const modules = ['crm', 'itsm', 'msp_crm'];

describe('ticket contract link visibility', () => {
  it('requires the MSP module and both edit permissions', () => {
    expect(canLinkMspContract(modules, ['crm.record.manage', 'itsm.ticket.edit'])).toBe(true);
    expect(canLinkMspContract(['crm', 'itsm'], ['crm.record.manage', 'itsm.ticket.edit'])).toBe(false);
    expect(canLinkMspContract(modules, ['crm.record.manage'])).toBe(false);
    expect(canLinkMspContract(modules, ['itsm.ticket.edit'])).toBe(false);
  });

  it('lets the owner use the section', () => {
    expect(canLinkMspContract(modules, ['*'])).toBe(true);
  });
});
