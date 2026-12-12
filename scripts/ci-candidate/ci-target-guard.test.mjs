import test from 'node:test';
import assert from 'node:assert/strict';
import { assertCiTarget } from './ci-target-guard.mjs';
const valid = { CI: 'true', HUB_CI_DISPOSABLE: '1', DATABASE_URL: 'postgresql://hub_ci_runtime:synthetic@127.0.0.1:5432/hub_ci', DATABASE_SERVICE_URL: 'postgresql://hub_ci_service:synthetic@127.0.0.1:5432/hub_ci' };
test('accepts exact synthetic target syntax', () => assert.doesNotThrow(() => assertCiTarget(valid)));
for (const [name, patch] of Object.entries({
  'missing CI': { CI: undefined },
  'missing disposable marker': { HUB_CI_DISPOSABLE: undefined },
  'missing service URL': { DATABASE_SERVICE_URL: undefined },
  'external runtime': { DATABASE_URL: valid.DATABASE_URL.replace('127.0.0.1', 'example.invalid') },
  'external service': { DATABASE_SERVICE_URL: valid.DATABASE_SERVICE_URL.replace('127.0.0.1', 'example.invalid') },
  'localhost alias': { DATABASE_URL: valid.DATABASE_URL.replace('127.0.0.1', 'localhost') },
  'wrong port': { DATABASE_URL: valid.DATABASE_URL.replace('5432', '6543') },
  'wrong database': { DATABASE_URL: valid.DATABASE_URL.replace('/hub_ci', '/postgres') },
  'privileged runtime': { DATABASE_URL: valid.DATABASE_URL.replace('hub_ci_runtime', 'postgres') },
  'same roles': { DATABASE_SERVICE_URL: valid.DATABASE_URL },
  'query options': { DATABASE_URL: valid.DATABASE_URL + '?host=example.invalid' },
  'fragment': { DATABASE_URL: valid.DATABASE_URL + '#fragment' },
  'noncanonical host': { DATABASE_URL: valid.DATABASE_URL.replace('127.0.0.1', '127.1') },
  'empty password': { DATABASE_URL: valid.DATABASE_URL.replace(':synthetic@', '@') },
  'wrong protocol': { DATABASE_URL: valid.DATABASE_URL.replace('postgresql:', 'https:') },
})) test('denies ' + name, () => assert.throws(() => assertCiTarget({ ...valid, ...patch }), /^Error: CI_TARGET_DENIED$/));
