import { router } from '../trpc.js';
import { itsmRouter } from './itsm.js';
import { copilotRouter } from './copilot.js';

export const appRouter = router({
  itsm:    itsmRouter,
  copilot: copilotRouter,
});

export type AppRouter = typeof appRouter;
