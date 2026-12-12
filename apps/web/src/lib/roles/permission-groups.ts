/** Pure helpers for the role editor's permission picker (spec 0012, T-0701b task 6). */

export interface PermissionGroup { domain: string; keys: string[] }

export const domainOf = (key: string): string => key.split('.')[0] ?? key;

/** `crm.record.view` → `crm_record_view`; `crm.*` → `crm_all` (flat message keys: the message lookup splits on dots). */
export function i18nId(key: string): string {
  return key.endsWith('.*') ? `${key.slice(0, -2)}_all` : key.replace(/\./g, '_');
}

export function groupCatalog(keys: readonly string[]): PermissionGroup[] {
  const groups: PermissionGroup[] = [];
  for (const key of keys) {
    const domain = domainOf(key);
    const g = groups.find((x) => x.domain === domain);
    if (g) g.keys.push(key); else groups.push({ domain, keys: [key] });
  }
  return groups;
}

/** True when `key` is selected directly or through its `domain.*` wildcard. */
export function isCovered(selected: readonly string[], key: string): boolean {
  return selected.includes(key) || selected.includes(`${domainOf(key)}.*`);
}

export function toggleKey(selected: readonly string[], key: string): string[] {
  return selected.includes(key) ? selected.filter((k) => k !== key) : [...selected, key];
}

/** Selecting a domain replaces its individual keys with `domain.*`; selecting it again clears the whole domain. */
export function toggleDomain(selected: readonly string[], domain: string): string[] {
  const wildcard = `${domain}.*`;
  if (selected.includes(wildcard)) return selected.filter((k) => k !== wildcard);
  return [...selected.filter((k) => domainOf(k) !== domain), wildcard];
}

/** Drops duplicates and keys already covered by a wildcard of their domain. */
export function normalizeSelection(selected: readonly string[]): string[] {
  const unique = [...new Set(selected)];
  return unique.filter((k) => k.endsWith('.*') || !unique.includes(`${domainOf(k)}.*`));
}

export function diffPermissions(before: readonly string[], after: readonly string[]): { added: string[]; removed: string[] } {
  return { added: after.filter((k) => !before.includes(k)), removed: before.filter((k) => !after.includes(k)) };
}
