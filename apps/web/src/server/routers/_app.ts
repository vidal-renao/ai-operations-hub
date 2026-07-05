import { router } from '../trpc.js';
import { itsmRouter } from './itsm.js';
import { copilotRouter } from './copilot.js';
import { workflowRouter } from './workflow.js';

export const appRouter = router({
  itsm:     itsmRouter,
  copilot:  copilotRouter,
  workflow: workflowRouter,
});

export type AppRouter = typeof appRouter;
