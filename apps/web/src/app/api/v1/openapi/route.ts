import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET(req: Request): Promise<Response> {
  const origin = new URL(req.url).origin;
  return NextResponse.json({
    openapi: '3.1.0',
    info: { title: 'AI Operations Hub API', version: '1.0.0' },
    servers: [{ url: `${origin}/api/v1` }],
    components: {
      securitySchemes: { bearerApiKey: { type: 'http', scheme: 'bearer', bearerFormat: 'AI Operations Hub API key' } },
    },
    security: [{ bearerApiKey: [] }],
    paths: {
      '/health': { get: { summary: 'API health', responses: { '200': { description: 'Healthy' }, '401': { description: 'Unauthorized' } } } },
      '/tickets': {
        get: { summary: 'List ITSM tickets', responses: { '200': { description: 'Ticket list' }, '401': { description: 'Unauthorized' } } },
        post: { summary: 'Create ITSM ticket', responses: { '201': { description: 'Ticket created' }, '400': { description: 'Validation error' }, '401': { description: 'Unauthorized' } } },
      },
      '/search': { get: { summary: 'Search tenant tickets and indexed documents', parameters: [{ name: 'q', in: 'query', required: true, schema: { type: 'string' } }], responses: { '200': { description: 'Search results' }, '401': { description: 'Unauthorized' } } } },
    },
  });
}
