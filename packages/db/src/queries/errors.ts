/** A row referenced by id does not exist in the caller's tenant (or does not exist at all). */
export class TenantRowNotFoundError extends Error {
  constructor(readonly entity: string) {
    super(`${entity} not found in tenant`);
    this.name = 'TenantRowNotFoundError';
  }
}
