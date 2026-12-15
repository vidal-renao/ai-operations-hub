export * from './schema/index.js';
export { withTenant, requireTenantId, getDb } from './client.js';
export type { HubDb } from './client.js';
export { getOrganizationBySlug, updateOrganizationModules, setOrganizationModules } from './queries/organization.js';
export type { SetModulesResult } from './queries/organization.js';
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
export { getDashboardMetrics, getCrmPipelineMetrics, getHotelDashboardMetrics } from './queries/dashboard.js';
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
  listCrmAccounts, getCrmAccount, createCrmAccount, updateCrmAccount, listCrmAccountOptions,
  listCrmContacts, getCrmContact, createCrmContact, updateCrmContact, listCrmContactOptions,
  listCrmDeals, getCrmDeal, createCrmDeal, updateCrmDeal, listCrmDealOptions,
  listCrmTasks, getCrmTask, createCrmTask, updateCrmTask,
} from './queries/crm.js';
export type {
  PageParams, Paged, Changed, ContactFilters, DealFilters,
  CrmAccountData, CrmContactData, CrmDealData,
  CreateCrmTaskData, UpdateCrmTaskData, CrmTaskListFilters,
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
export { listCrmActivity } from './queries/crm-activity.js';
export type { CrmActivityEntity } from './queries/crm-activity.js';
export {
  listCrmLinkableDocuments, listCrmDocumentLinks, getCrmLinkableDocument, getCrmDocumentLink,
  createCrmDocumentLink, deleteCrmDocumentLink,
} from './queries/crm-document.js';
export type { CrmDocumentTarget } from './queries/crm-document.js';
export {
  getMspSettings, getMspSettingsForUpdate, setMspCurrency,
  listMspContracts, listMspContractOptions, getMspContract, createMspContract, updateMspContract,
  listMspQuotes, getMspQuote, getMspQuoteForUpdate,
  listMspQuoteLines, replaceMspQuoteLines, createMspQuote, updateMspQuote,
} from './queries/msp-crm.js';
export type { MspListFilters, MspContractFields, MspQuoteFields, MspQuoteLineFields } from './queries/msp-crm.js';
export {
  hotelDateIsValid, validateHotelReservationDates,
  getHotelSettings, getHotelSettingsForUpdate, setHotelSettings, setHotelPublicBooking,
  getHotelWebBooking, listAvailableHotelRooms, getHotelWebBookingVolume,
  listHotelGuests, listHotelGuestOptions, getHotelGuest, createHotelGuest, updateHotelGuest,
  listHotelRooms, listHotelRoomOptions, getHotelRoom, createHotelRoom, updateHotelRoom,
  listHotelReservations, getHotelReservation, getHotelReservationForUpdate,
  createHotelReservation, updateHotelReservation, hasHotelRoomConflict, getHotelRoomAvailability,
} from './queries/hotel-crm.js';
export type {
  HotelListFilters, HotelGuestFields, HotelRoomFields,
  HotelReservationDates, HotelReservationFields, HotelReservationListFilters, HotelGuestSummary,
  HotelQuoteSnapshot,
} from './queries/hotel-crm.js';
export * from './queries/real-estate.js';
export * from './queries/msp-service.js';

export {
  listCrmAccounts as listSectorCrmAccounts,
  getCrmAccount as getSectorCrmAccount,
  createCrmAccount as createSectorCrmAccount,
  updateCrmAccount as updateSectorCrmAccount,
  listCrmContacts as listSectorCrmContacts,
  getCrmContact as getSectorCrmContact,
  createCrmContact as createSectorCrmContact,
  updateCrmContact as updateSectorCrmContact,
  listCrmDeals as listSectorCrmDeals,
  getCrmDeal as getSectorCrmDeal,
  createCrmDeal as createSectorCrmDeal,
  updateCrmDeal as updateSectorCrmDeal
} from './queries/crm-sector.js';
export type {
  UpdateCrmAccountData as UpdateSectorCrmAccountData,
  UpdateCrmContactData as UpdateSectorCrmContactData,
  UpdateCrmDealData as UpdateSectorCrmDealData
} from './queries/crm-sector.js';
