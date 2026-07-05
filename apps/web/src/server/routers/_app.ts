import { router } from '../trpc.js';
import { itsmRouter } from './itsm.js';

export const appRouter = router({
  itsm: itsmRouter,
});

export type AppRouter = typeof appRouter;
