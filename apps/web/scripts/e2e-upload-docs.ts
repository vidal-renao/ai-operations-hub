/**
 * ⚠️ VERIFICATION SCRIPT (M6b Fase D E2E) — run manually, demo tenant only.
 * Generates one file per supported type (unique content markers), uploads each
 * through the REAL production flow (signed URL → direct PUT → confirmUpload).
 * Usage: ACCESS_KEY=... BASE_URL=... TENANT=novatech-msp tsx scripts/e2e-upload-docs.ts
 */
import { deflateSync, crc32 } from 'node:zlib';
import { makePdf, makeDocx, makeXlsx } from '../src/lib/documents/test-fixtures';

const BASE = process.env['BASE_URL'] ?? 'https://ai-operations-hub-zeta.vercel.app';
const TENANT = process.env['TENANT'] ?? 'novatech-msp';
const ACCESS_KEY = process.env['ACCESS_KEY'] ?? '';
if (!ACCESS_KEY) { console.error('ACCESS_KEY required'); process.exit(1); }

// ── tiny bitmap-font PNG (text must be readable by vision) ───────────────────

const FONT: Record<string, string[]> = {
  '0': ['01110','10001','10011','10101','11001','10001','01110'],
  '1': ['00100','01100','00100','00100','00100','00100','01110'],
  '3': ['11110','00001','00001','01110','00001','00001','11110'],
  '5': ['11111','10000','11110','00001','00001','10001','01110'],
  '8': ['01110','10001','10001','01110','10001','10001','01110'],
  'C': ['01110','10001','10000','10000','10000','10001','01110'],
  'D': ['11110','10001','10001','10001','10001','10001','11110'],
  'E': ['11111','10000','11110','10000','10000','10000','11111'],
  'F': ['11111','10000','11110','10000','10000','10000','10000'],
  'G': ['01110','10001','10000','10111','10001','10001','01110'],
  'H': ['10001','10001','11111','10001','10001','10001','10001'],
  'N': ['10001','11001','10101','10011','10001','10001','10001'],
  'O': ['01110','10001','10001','10001','10001','10001','01110'],
  'P': ['11110','10001','10001','11110','10000','10000','10000'],
  '-': ['00000','00000','00000','11111','00000','00000','00000'],
  ' ': ['00000','00000','00000','00000','00000','00000','00000'],
};

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const typeB = Buffer.from(type, 'ascii');
  const crcB = Buffer.alloc(4); crcB.writeUInt32BE(crc32(Buffer.concat([typeB, data])) >>> 0);
  return Buffer.concat([len, typeB, data, crcB]);
}

function makePng(text: string, scale = 14): Uint8Array {
  const margin = 2;
  const cols = text.length * 6 + margin * 2;
  const rows = 7 + margin * 2;
  const width = cols * scale, height = rows * scale;

  const on = (col: number, row: number): boolean => {
    const c = Math.floor(col / scale) - margin, r = Math.floor(row / scale) - margin;
    if (r < 0 || r >= 7 || c < 0) return false;
    const idx = Math.floor(c / 6), within = c % 6;
    if (within === 5 || idx >= text.length) return false;
    const glyph = FONT[text[idx]!] ?? FONT[' ']!;
    return glyph[r]![within] === '1';
  };

  const raw = Buffer.alloc(height * (1 + width * 3));
  for (let y = 0; y < height; y++) {
    const rowStart = y * (1 + width * 3);
    raw[rowStart] = 0;
    for (let x = 0; x < width; x++) {
      const v = on(x, y) ? 0 : 255;
      raw[rowStart + 1 + x * 3] = v;
      raw[rowStart + 2 + x * 3] = v;
      raw[rowStart + 3 + x * 3] = v;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 2; // 8-bit RGB

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

// ── the 4 files with unique markers ───────────────────────────────────────────

const FILES: Array<{ filename: string; mime: string; bytes: Uint8Array }> = [
  {
    filename: 'maintenance-contract.pdf',
    mime: 'application/pdf',
    bytes: makePdf('Maintenance contract MAINT-4242: quarterly UPS inspection by PowerSafe AG. Annual fee 4242 CHF. Datacenter Basel row 7.'),
  },
  {
    filename: 'switch-postmortem.docx',
    mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    bytes: makeDocx([
      'Incident postmortem DOCX-7788.',
      'Core switch SW-77 failed on June 30 due to firmware bug FW-142.',
      'Resolution: rollback to FW-141 and vendor patch scheduled.',
    ]),
  },
  {
    filename: 'q3-infra-budget.xlsx',
    mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    bytes: makeXlsx({
      Budget: [
        ['reference', 'item', 'chf'],
        ['BUDGET-5591', 'Rack rental Q3', 1200],
        ['BUDGET-5592', 'UPS battery replacement', 950],
      ],
      Notes: [['note'], ['Approve BUDGET-5591 before August']],
    }),
  },
  {
    filename: 'door-code.png',
    mime: 'image/png',
    bytes: makePng('CODE PNG-3315'),
  },
];

// ── production upload flow ────────────────────────────────────────────────────

async function trpc(path: string, body: unknown): Promise<Record<string, unknown>> {
  const res = await fetch(`${BASE}/api/trpc/${path}`, {
    method: 'POST',
    headers: {
      'x-access-key': ACCESS_KEY, 'x-tenant-slug': TENANT, 'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  const json = (await res.json()) as { result?: { data: Record<string, unknown> }; error?: { message: string } };
  if (!json.result) throw new Error(`${path} failed (${res.status}): ${json.error?.message?.slice(0, 200)}`);
  return json.result.data;
}

async function main(): Promise<void> {
  for (const f of FILES) {
    const create = await trpc('document.createUploadUrl', {
      tenantSlug: TENANT, filename: f.filename, mime: f.mime, sizeBytes: f.bytes.length,
    });

    const put = await fetch(create['uploadUrl'] as string, {
      method: 'PUT', headers: { 'Content-Type': f.mime }, body: Buffer.from(f.bytes),
    });
    if (!put.ok) throw new Error(`PUT ${f.filename} failed (${put.status}): ${(await put.text()).slice(0, 200)}`);

    const confirm = await trpc('document.confirmUpload', {
      tenantSlug: TENANT, documentId: create['documentId'], filename: f.filename,
      mime: f.mime, sizeBytes: f.bytes.length,
    });

    console.log(`${f.filename} (${f.bytes.length} bytes) -> documentId=${confirm['id']} runId=${confirm['runId']}`);
  }
  console.log('all 4 uploads confirmed — processing queued');
}

main().catch((err) => { console.error('E2E upload failed:', err instanceof Error ? err.message : err); process.exit(1); });
