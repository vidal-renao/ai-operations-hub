import { router } from '../trpc.js';
import { itsmRouter } from './itsm.js';
import { copilotRouter } from './copilot.js';
import { workflowRouter } from './workflow.js';
import { agentRouter } from './agent.js';

export const appRouter = router({
  itsm:     itsmRouter,
  copilot:  copilotRouter,
  workflow: workflowRouter,
  agent:    agentRouter,
});

export type AppRouter = typeof appRouter;
