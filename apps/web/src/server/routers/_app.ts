import { router } from '../trpc.js';
import { itsmRouter } from './itsm.js';
import { copilotRouter } from './copilot.js';
import { workflowRouter } from './workflow.js';
import { agentRouter } from './agent.js';
import { documentRouter } from './document.js';
import { crmRouter } from './crm.js';
import { membersRouter } from './members.js';
import { rolesRouter } from './roles.js';
import { settingsRouter } from './settings.js';

export const appRouter = router({
  itsm:     itsmRouter,
  copilot:  copilotRouter,
  workflow: workflowRouter,
  agent:    agentRouter,
  document: documentRouter,
  crm:      crmRouter,
  members:  membersRouter,
  roles:    rolesRouter,
  settings: settingsRouter,
});

export type AppRouter = typeof appRouter;
