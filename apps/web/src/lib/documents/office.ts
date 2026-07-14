/**
 * Local Office parsing (M6b, ADR-004 §3) — pure JS, no external service, no binary
 * ever sent to an LLM. `mammoth` for docx (text), `xlsx` (SheetJS) for workbooks.
 */
import mammoth from 'mammoth';
import * as XLSX from 'xlsx';

export interface OfficeParseResult {
  text:    string;
  sheets?: number;
}

/** docx → plain text (styles/images dropped — indexing wants prose, not markup). */
export async function parseDocx(bytes: Uint8Array): Promise<OfficeParseResult> {
  const { value } = await mammoth.extractRawText({ buffer: Buffer.from(bytes) });
  return { text: value.trim() };
}

/**
 * xlsx → one text block per sheet: sheet name header + CSV rows.
 * CSV keeps cell adjacency (rows stay lines), which chunks and embeds well.
 */
export function parseXlsx(bytes: Uint8Array): OfficeParseResult {
  const workbook = XLSX.read(bytes, { type: 'array' });
  const parts: string[] = [];

  for (const name of workbook.SheetNames) {
    const sheet = workbook.Sheets[name];
    if (!sheet) continue;
    const csv = XLSX.utils.sheet_to_csv(sheet).trim();
    if (csv.length > 0) parts.push(`## Sheet: ${name}\n${csv}`);
  }

  return { text: parts.join('\n\n'), sheets: workbook.SheetNames.length };
}
