import { describe, expect, it } from 'vitest';
import { hubConfig } from '@hub/core';
import en from '../../../messages/en.json';
import es from '../../../messages/es.json';
import { ROLES_ERROR_KEYS } from './form-errors';
import { domainOf, i18nId } from './permission-groups';

type Tree = { [k: string]: string | Tree };
const users = (m: unknown): Tree => ((m as { platform: { users: Tree } }).platform.users);
const text = (tree: Tree, key: string): string | undefined => {
  const v = tree[key];
  return typeof v === 'string' ? v : undefined;
};
const sub = (tree: Tree, key: string): Tree => tree[key] as Tree;

const keys = hubConfig.rbac.permissions.map((p) => p.key);
const domains = [...new Set(keys.map(domainOf))];

describe.each([['en', en], ['es', es]] as const)('roles i18n (%s)', (_l, messages) => {
  const u = users(messages);
  it('every catalog permission and domain wildcard has a label', () => {
    for (const k of [...keys, ...domains.map((d) => `${d}.*`)]) expect(text(sub(u, 'perm'), i18nId(k)), k).toBeTruthy();
  });
  it('every domain has a name', () => {
    for (const d of domains) expect(text(sub(u, 'domain'), d), d).toBeTruthy();
  });
  it('every mapped error has a message', () => {
    for (const k of ROLES_ERROR_KEYS) expect(text(sub(u, 'errors'), k), k).toBeTruthy();
  });
});
