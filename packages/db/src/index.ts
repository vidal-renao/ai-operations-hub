export * from './schema/index.js';
export { withTenant, requireTenantId, getDb } from './client.js';
export type { HubDb } from './client.js';
export { getOrganizationBySlug, updateOrganizationModules } from './queries/organization.js';
export {
  listTickets, getTicket, createTicket, updateTicket,
  listAssets, createAsset,
  listComments, addComment,
  insertAuditEntry, listAuditLog,
} from './queries/itsm.js';
export type { TicketFilters } from './queries/itsm.js';
export { listTenantMembers, listTenantRoles } from './queries/members.js';
export {
  findSessionByTokenHash, findActiveMemberPermissions, findUserById, findUserByEmail, findUserIdByAccount,
  hasLinkedIdentity, hasAnyActiveMembership, listUserTenants, linkIdentity, createSessionRow, getSessionAndUserByTokenHash,
  updateSessionExpiry, deleteSessionByTokenHash,
} from './queries/auth.js';
export type { AuthUser, UserTenant } from './queries/auth.js';
export type { TenantMember, TenantRole } from './queries/members.js';
export { TenantRowNotFoundError } from './queries/errors.js';
export { audit } from './audit.js';
export type { AuditEntry } from './audit.js';
export { getDashboardMetrics, getCrmPipelineMetrics } from './queries/dashboard.js';
export type { DashboardMetrics, CrmPipelineMetrics } from './queries/dashboard.js';
export { writeCostEntry, getDailyTokenUsage, upsertEmbedding, deleteEmbeddingsBeyond, retrieveContext } from './queries/ai.js';
export { listDocuments, getDocument, createDocument, updateDocumentPipeline } from './queries/document.js';
export type { DocumentPipelineUpdate } from './queries/document.js';
export {
  listWorkflows, getWorkflow, createWorkflow, updateWorkflow,
  createWorkflowRun, getWorkflowRun, listWorkflowRuns,
  markRunStarted, appendRunStep, markRunFinished, claimPendingRuns,
  requeueRun, touchCronHeartbeat, getCronHealthSnapshot,
  findRunningRuns, reapStaleRun,
} from './queries/workflow.js';
export type { ClaimedRun, CronHealthSnapshot } from './queries/workflow.js';
export {
  listAgents, getAgent, createAgent, updateAgent, archiveAgent,
  createAgentRun, listAgentRuns, getAgentRunStats,
} from './queries/agent.js';
export type { AgentRunStats } from './queries/agent.js';
export {
  CrmReferenceNotFoundError, normalizeAmount,
  listCrmAccounts, getCrmAccount, createCrmAccount, updateCrmAccount,
  listCrmContacts, getCrmContact, createCrmContact, updateCrmContact,
  listCrmDeals, getCrmDeal, createCrmDeal, updateCrmDeal,
} from './queries/crm.js';
export type {
  PageParams, Paged, Changed, ContactFilters, DealFilters,
  CrmAccountData, CrmContactData, CrmDealData,
} from './queries/crm.js';
export { REDACTED, buildCreateAuditPayload, buildUpdateAuditPayload } from './crm-audit.js';
export type { CrmAuditEntity, AuditFields, AuditFieldMap, AuditScalar } from './crm-audit.js';
export {
  InviteInputSchema, permissionsCover, planInvite, planRevoke, planMemberChange, invitationState,
} from './invitations/plan.js';
export type {
  Actor, RoleRef, DenyCode, Decision, InviteInput, InviteContext, MemberChange, InvitationState,
} from './invitations/plan.js';
export {
  CreateRoleInputSchema, UpdateRoleFieldsSchema, UpdateRoleInputSchema, planCreateRole, planUpdateRole, planDeleteRole, validatePermissions,
  MAX_ROLE_PERMISSIONS, MAX_ROLE_NAME_LENGTH,
} from './roles/plan.js';
export type {
  RoleDenyCode, RoleDecision, RoleSnapshot, CreateRoleInput, UpdateRoleInput,
} from './roles/plan.js';
export {
  RoleDeniedError, listRolesWithUsage, createRole, updateRole, deleteRole,
} from './queries/roles.js';
export type { RoleActor, RoleWithUsage, RoleRecord } from './queries/roles.js';
export {
  createInvitation, listInvitations, revokeInvitation, changeMember, countPendingInvitations,
  InvitationDeniedError, DEFAULT_INVITATION_TTL_DAYS, DEFAULT_MAX_PENDING_INVITATIONS, DEFAULT_MAX_INVITATIONS_PER_MINUTE,
} from './queries/invitations.js';
export type {
  InvitationActor, CreateInvitationOptions, InvitationListItem, MemberChangeInput, ChangedMember,
} from './queries/invitations.js';
export { acceptInvitationsForSignIn } from './queries/invitation-accept.js';
export type { AcceptBlocked, AcceptInvitationsInput, AcceptInvitationsResult } from './queries/invitation-accept.js';

export {
  DEFAULT_INVITATION_MAX_PENDING, MAX_INVITATION_MAX_PENDING, MAX_INVITATION_TTL_DAYS, MAX_ORG_NAME_LENGTH,
  MIN_INVITATION_MAX_PENDING, MIN_INVITATION_TTL_DAYS, NO_SETTINGS_VERSION, UpdateInvitationPolicyFieldsSchema,
  UpdateInvitationPolicyInputSchema, UpdateOrgNameFieldsSchema, UpdateOrgNameInputSchema, planUpdateInvitationPolicy, planUpdateOrgName,
} from './settings/plan.js';
export type { InvitationPolicy, SettingsDecision, SettingsDenyCode, UpdateInvitationPolicyInput, UpdateOrgNameInput } from './settings/plan.js';
export { SettingsDeniedError, getInvitationPolicy, getOrgSettings, updateInvitationPolicy, updateOrgName } from './queries/org-settings.js';
export type { OrgSettingsView, SettingsActor } from './queries/org-settings.js';
export { orgSetting } from './schema/org-setting.js';
