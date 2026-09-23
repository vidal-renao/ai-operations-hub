import {
  getOrganizationBySlug,
  listAgents,
  listAgentRuns,
  listAuditLog,
  listTickets,
  listWorkflowRuns,
  listWorkflows,
  withTenant,
} from '@hub/db';
import { hubConfig } from '@hub/core';
import { resolveNavigation } from '@hub/modules';

type State = 'PASS' | 'FAIL' | 'PENDING';
interface Check { id: number; state: State; detail: string }

const checks: Check[] = [];
function record(id: number, state: State, detail: string) {
  checks.push({ id, state, detail });
}

function menuSignature(activeModules: string[]): string {
  const sections = resolveNavigation({
    activeModules,
    userPermissions: ['*'],
    config: hubConfig,
  });
  return sections.flatMap((section) => section.items.map((item) => item.href)).sort().join('|');
}

const slugs = ['grand-vista-hotel', 'novatech-msp', 'lex-partners-legal'] as const;
const orgs = await Promise.all(slugs.map((slug) => getOrganizationBySlug(slug)));
const missing = slugs.filter((_, index) => !orgs[index]);

if (missing.length > 0) {
  record(1, 'FAIL', `Missing seeded tenants: ${missing.join(', ')}`);
} else {
  const signatures = orgs.map((org) => menuSignature(org!.activeModules));
  const distinct = new Set(signatures).size === signatures.length;
  record(
    1,
    distinct ? 'PASS' : 'FAIL',
    distinct
      ? 'Hotel, IT/MSP and Legal resolve three distinct menus from one registry.'
      : 'Seeded tenants did not resolve distinct menus.',
  );
}

// Criterion 2 is executed by the root command before this script.
record(2, 'PASS', 'pnpm acceptance:v1 runs pnpm rls-check before this read-only script.');

const itOrg = orgs[1];
if (!itOrg) {
  record(3, 'FAIL', 'IT/MSP reference tenant is unavailable.');
  record(4, 'PENDING', 'Copilot evidence cannot be inspected without the reference tenant.');
  record(5, 'FAIL', 'Finance navigation transition cannot be evaluated without the reference tenant.');
} else {
  const snapshot = await withTenant(itOrg.id, async (db) => {
    const [tickets, workflows, audits, agents] = await Promise.all([
      listTickets(db, itOrg.id),
      listWorkflows(db, itOrg.id),
      listAuditLog(db, 2000, 0),
      listAgents(db, itOrg.id, true),
    ]);

    const reference = workflows.find((workflow) => workflow.name === 'Email → Ticket (reference)');
    const runs = reference ? await listWorkflowRuns(db, reference.id, 100) : [];
    const agentRuns = (
      await Promise.all(agents.map((agent) => listAgentRuns(db, agent.id, 100)))
    ).flat();

    return { tickets, reference, runs, audits, agentRuns };
  });

  const requiredWorkflowActions = [
    'workflow.itsm.create_ticket',
    'workflow.itsm.assign_ticket',
    'workflow.email.respond',
    'workflow.notify.ticket_comment',
  ];
  const auditActions = new Set(snapshot.audits.map((entry) => entry.action));
  const workflowAudited = requiredWorkflowActions.every((action) => auditActions.has(action));
  const workflowSucceeded = snapshot.runs.some((run) => run.status === 'succeeded');
  const providerEmailEvidence = snapshot.audits.some((entry) => {
    if (entry.action !== 'workflow.email.respond' || typeof entry.payload !== 'object' || entry.payload === null) return false;
    const payload = entry.payload as Record<string, unknown>;
    return payload['transport'] === 'resend' && typeof payload['providerMessageId'] === 'string';
  });
  const workflowBase = snapshot.tickets.length > 0 && Boolean(snapshot.reference) && workflowSucceeded && workflowAudited;

  record(
    3,
    workflowBase && providerEmailEvidence ? 'PASS' : workflowBase ? 'PENDING' : 'FAIL',
    `tickets=${snapshot.tickets.length}, referenceWorkflow=${Boolean(snapshot.reference)}, successfulRun=${workflowSucceeded}, requiredAudits=${workflowAudited}, providerEmailEvidence=${providerEmailEvidence}`,
  );

  const groundedRun = snapshot.agentRuns.some((run) => {
    if (run.status !== 'succeeded' || !Array.isArray(run.steps)) return false;
    return run.steps.some((step) => {
      if (typeof step !== 'object' || step === null) return false;
      const value = step as Record<string, unknown>;
      return value['step'] === 'retrieve' && Number(value['chunks'] ?? 0) > 0;
    });
  });
  const copilotAudit = snapshot.audits.some((entry) => entry.action.startsWith('copilot.'));
  record(
    4,
    groundedRun && copilotAudit ? 'PASS' : 'PENDING',
    groundedRun && copilotAudit
      ? 'Grounded AI execution and audited Copilot action are both present.'
      : `groundedExecutionEvidence=${groundedRun}; auditedCopilotAction=${copilotAudit}. Live Copilot acceptance still required.`,
  );

  const before = menuSignature(itOrg.activeModules);
  const withFinance = [...new Set([...itOrg.activeModules, 'finance'])];
  const after = menuSignature(withFinance);
  const financeManifest = hubConfig.moduleRegistry.modules.find((module) => module.id === 'finance');
  const financeVisible = Boolean(financeManifest) && after !== before;
  record(
    5,
    financeVisible ? 'PASS' : 'FAIL',
    financeVisible
      ? 'Finance activation changes the permission-aware menu from configuration only.'
      : 'Finance activation did not produce a navigation change.',
  );
}

console.log(JSON.stringify({
  spec: '0001 §6',
  generatedAt: new Date().toISOString(),
  checks,
}, null, 2));

if (checks.some((check) => check.state !== 'PASS')) process.exit(1);
