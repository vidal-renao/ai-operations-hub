/**
 * hasPermission — gates nav entries and AI actions.
 *
 * Patterns: "*" grants all; "domain.*" grants all in domain; "domain.resource.action" is exact.
 */
export function hasPermission(permissions: readonly string[], required: string): boolean {
  if (permissions.includes('*')) return true;
  if (permissions.includes(required)) return true;
  const domain = required.split('.')[0];
  if (domain !== undefined && permissions.includes(`${domain}.*`)) return true;
  return false;
}
