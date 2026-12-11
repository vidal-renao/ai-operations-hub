import { describe, expect, it } from 'vitest';
import { drizzle } from 'drizzle-orm/pg-proxy';
import { sql } from 'drizzle-orm';

/**
 * The application depends on two properties of drizzle's failure wrapping (>=0.45):
 *  - the message carries the SQL text and parameters, prefixed `Failed query:` — web code filters on
 *    that prefix so it never reaches a client or storage (apps/web/src/lib/public-error.ts);
 *  - the driver error, with its SQLSTATE `code`, is kept in `cause` — hotel-crm and the web booking
 *    action map conflicts from it.
 * If a drizzle upgrade changes either, this fails before the filter silently stops matching.
 */
describe('drizzle query failure contract', () => {
  it('keeps the SQLSTATE in cause and prefixes the message with the failed query', async () => {
    const driver = Object.assign(new Error('conflicting key value violates exclusion constraint'), { code: '23P01' });
    const db = drizzle(async () => { throw driver; });
    const failure = await db.execute(sql`select ${'confidential@example.invalid'}`).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(Error);
    const error = failure as Error;
    expect(error.message.startsWith('Failed query:')).toBe(true);
    expect(error.message).toContain('confidential@example.invalid');
    expect(error.cause).toBe(driver);
    expect(error.cause).toMatchObject({ code: '23P01' });
  });
});
