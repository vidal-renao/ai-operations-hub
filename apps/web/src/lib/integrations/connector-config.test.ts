import { afterEach, describe, expect, it } from 'vitest';
import { connectorConfigured } from './connector-config';

const original = { ...process.env };
afterEach(() => {
  for (const key of Object.keys(process.env)) if (!(key in original)) delete process.env[key];
  Object.assign(process.env, original);
});

describe('connector configuration', () => {
  it('does not report a connector available when credentials are incomplete', () => {
    process.env['GOOGLE_CLIENT_ID'] = 'client';
    delete process.env['GOOGLE_CLIENT_SECRET'];
    expect(connectorConfigured('gdrive')).toBe(false);
  });
  it('reports availability only when every required server credential exists', () => {
    process.env['GOOGLE_CLIENT_ID'] = 'client';
    process.env['GOOGLE_CLIENT_SECRET'] = 'secret';
    expect(connectorConfigured('gdrive')).toBe(true);
  });
});
