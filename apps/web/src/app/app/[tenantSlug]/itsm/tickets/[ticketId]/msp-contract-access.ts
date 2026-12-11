import { hasPermission } from '@hub/core';

/** Ticket edits and CRM management are both required to change an MSP contract link. */
export function canLinkMspContract(modules: readonly string[], permissions: readonly string[]): boolean {
  return ['msp_crm', 'crm', 'itsm'].every((module) => modules.includes(module))
    && hasPermission(permissions, 'crm.record.manage')
    && hasPermission(permissions, 'itsm.ticket.edit');
}
