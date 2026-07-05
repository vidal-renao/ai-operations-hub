// Server-only DB helpers — DATABASE_URL is never shipped to the browser.
// Thin re-export so web app doesn't import drizzle-orm directly.
export { getOrganizationBySlug, updateOrganizationModules } from '@hub/db';
