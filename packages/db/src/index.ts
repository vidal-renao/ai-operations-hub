export * from './schema/index.js';
export { withTenant, requireTenantId, getDb } from './client.js';
export type { HubDb } from './client.js';
export { getOrganizationBySlug, updateOrganizationModules, updateOrganizationModulesInTenant } from './queries/organization.js';
export {
  upsertHubUserFromAuth,
  findHubUserByAuthId,
  listUserTenantAccess,
  getUserTenantAccess,
  createOrganizationForUser,
  setUserLocale,
} from './queries/auth.js';
export type { AuthUserInput, UserTenantAccess } from './queries/auth.js';
export {
  listTickets, getTicket, createTicket, updateTicket,
  listAssets, createAsset, updateAsset,
  listOverdueSlaCandidates, claimSlaBreach,
  listComments, addComment,
  insertAuditEntry, listAuditLog,
} from './queries/itsm.js';
export type { TicketFilters, UpdateAssetData, SlaBreachCandidate } from './queries/itsm.js';
export { audit } from './audit.js';
export type { AuditEntry } from './audit.js';
export { getDashboardMetrics } from './queries/dashboard.js';
export type { DashboardMetrics } from './queries/dashboard.js';
export { writeCostEntry, getDailyTokenUsage, upsertEmbedding, deleteEmbeddingsBeyond, retrieveContext } from './queries/ai.js';
export { listDocuments, getDocument, createDocument, updateDocumentPipeline, listKnowledgeSources } from './queries/document.js';
export type { DocumentPipelineUpdate } from './queries/document.js';
export {
  listWorkflows, getWorkflow, createWorkflow, updateWorkflow, getOrCreateSystemWorkflow,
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
  listTenantMembers, listTenantRoles, createTenantRole, updateTenantRole, deleteTenantRole,
  addRegisteredUserMembership, updateMembership, countOtherActiveOwners,
  getOrganizationSettings, isTenantAiEnabled, upsertOrganizationSettings, updateOrganizationProfile,
  listApiKeys, insertApiKey, revokeApiKey, authenticateApiKeyHash,
  consumeApiRateLimit, searchTenantContent,
} from './queries/platform.js';
export type { TenantMemberRow, TenantSearchResult, AuthenticatedApiKey } from './queries/platform.js';

export { getTenantAiObservability } from './queries/observability.js';
export type { TenantAiObservability, AiCostDay, AiModelCost } from './queries/observability.js';
