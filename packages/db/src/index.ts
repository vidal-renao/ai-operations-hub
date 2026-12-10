export * from './schema/index.js';
export { withTenant, requireTenantId, getDb, getServiceDb } from './client.js';
export type { HubDb } from './client.js';
export { getOrganizationBySlug, updateOrganizationModules, toggleOrganizationModule } from './queries/organization.js';
export {
  listTickets, getTicket, createTicket, updateTicket,
  listAssets, createAsset,
  listComments, addComment,
  insertAuditEntry, listAuditLog,
} from './queries/itsm.js';
export type { TicketFilters } from './queries/itsm.js';
export { listTenantMembers, listTenantRoles } from './queries/members.js';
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
export { getSupabaseMembership } from './queries/auth.js';
export type { SupabaseMembership } from './queries/auth.js';
export { provisionOrganizationForUser } from './queries/onboarding.js';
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
