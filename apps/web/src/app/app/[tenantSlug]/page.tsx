import { redirect } from 'next/navigation';

interface Props {
  params: Promise<{ tenantSlug: string }>;
}

/** Tenant root → dashboard (the shell's home). */
export default async function TenantIndex({ params }: Props): Promise<never> {
  const { tenantSlug } = await params;
  redirect(`/app/${tenantSlug}/dashboard`);
}
