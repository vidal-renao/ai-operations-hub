import { z } from 'zod';

/**
 * First-users provisioning plan (T-1053 bootstrap, until the invitation flow T-0701 exists).
 * Pure: it only decides what WOULD change from a snapshot of the database. It never creates
 * tenants or roles and never modifies an existing membership (no silent privilege change).
 */
const EntrySchema = z
  .object({
    email: z.string().trim().email().max(254).transform((e) => e.toLowerCase()),
    name: z.string().trim().min(1).max(200).optional(),
    tenantSlug: z.string().trim().min(1),
    role: z.string().trim().min(1),
  })
  .strict();

const FileSchema = z
  .object({ users: z.array(EntrySchema).min(1).max(50) })
  .strict()
  .superRefine((file, ctx) => {
    const seen = new Set<string>();
    file.users.forEach((u, i) => {
      const key = `${u.tenantSlug}\u0000${u.email}`;
      if (seen.has(key)) ctx.addIssue({ code: 'custom', path: ['users', i], message: 'duplicate email for the same tenant' });
      seen.add(key);
    });
  });

export type ProvisionEntry = z.output<typeof EntrySchema>;

/** Validates the input file (Zod at the boundary). Throws ZodError. */
export function parseProvisionFile(input: unknown): { users: ProvisionEntry[] } {
  return FileSchema.parse(input);
}

export interface ProvisionState {
  tenants: { id: string; slug: string }[];
  roles: { id: string; tenantId: string; name: string }[];
  users: { id: string; email: string }[];
  memberships: { tenantId: string; userId: string; roleId: string | null; status: string }[];
}

interface Base { email: string; tenantSlug: string; role: string; message: string }
export type PlanItem =
  | (Base & { kind: 'create_user_and_membership'; tenantId: string; roleId: string; name: string | null })
  | (Base & { kind: 'create_membership'; tenantId: string; roleId: string; userId: string })
  | (Base & { kind: 'noop' })
  | (Base & { kind: 'conflict' })
  | (Base & { kind: 'error' });

export interface ProvisionPlan {
  /** True only when nothing is an error or conflict: apply is all-or-nothing. */
  ok: boolean;
  items: PlanItem[];
}

export function planProvisioning(entries: readonly ProvisionEntry[], state: ProvisionState): ProvisionPlan {
  const items = entries.map((e): PlanItem => {
    const base = { email: e.email, tenantSlug: e.tenantSlug, role: e.role };
    const tenant = state.tenants.find((t) => t.slug === e.tenantSlug);
    if (!tenant) return { ...base, kind: 'error', message: 'tenant does not exist (tenants are never created here)' };
    const role = state.roles.find((r) => r.tenantId === tenant.id && r.name === e.role);
    if (!role) return { ...base, kind: 'error', message: 'role does not exist in this tenant (roles are never created here)' };

    const user = state.users.find((u) => u.email === e.email);
    if (!user) {
      return { ...base, kind: 'create_user_and_membership', tenantId: tenant.id, roleId: role.id, name: e.name ?? null, message: 'new user + active membership' };
    }
    const membership = state.memberships.find((m) => m.tenantId === tenant.id && m.userId === user.id);
    if (!membership) {
      return { ...base, kind: 'create_membership', tenantId: tenant.id, roleId: role.id, userId: user.id, message: 'existing user, new active membership' };
    }
    if (membership.roleId === role.id && membership.status === 'active') {
      return { ...base, kind: 'noop', message: 'already provisioned' };
    }
    return { ...base, kind: 'conflict', message: `membership exists (status=${membership.status}, different role or not active); not modified` };
  });
  return { ok: items.every((i) => i.kind !== 'error' && i.kind !== 'conflict'), items };
}
