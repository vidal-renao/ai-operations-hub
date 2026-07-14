/**
 * Chunking for document indexing (M6b, ADR-004 §5).
 *
 * Deliberately simple and documented: ~1200-char chunks with 200-char overlap,
 * preferring paragraph boundaries (then sentence, then hard cut). Each chunk is
 * prefixed with a provenance header so a retrieved chunk is citable on its own:
 *   «quarterly-report.pdf» — part 2/5
 */

export const CHUNK_SIZE = 1200;
export const CHUNK_OVERLAP = 200;

/** Finds the best split point at or before `limit`: paragraph > sentence > hard cut. */
function splitPoint(text: string, limit: number): number {
  if (text.length <= limit) return text.length;
  const window = text.slice(0, limit);
  const paragraph = window.lastIndexOf('\n\n');
  if (paragraph > limit * 0.4) return paragraph;
  const sentence = Math.max(window.lastIndexOf('. '), window.lastIndexOf('.\n'));
  if (sentence > limit * 0.4) return sentence + 1;
  const space = window.lastIndexOf(' ');
  if (space > limit * 0.4) return space;
  return limit;
}

export function chunkText(text: string, filename: string): string[] {
  const normalized = text.replace(/\r\n/g, '\n').trim();
  if (normalized.length === 0) return [];

  const bodies: string[] = [];
  let offset = 0;
  while (offset < normalized.length) {
    const rest = normalized.slice(offset);
    const end = splitPoint(rest, CHUNK_SIZE);
    bodies.push(rest.slice(0, end).trim());
    if (offset + end >= normalized.length) break;
    offset += Math.max(end - CHUNK_OVERLAP, 1);
  }

  const total = bodies.length;
  return bodies
    .filter((b) => b.length > 0)
    .map((body, i) => `«${filename}» — part ${i + 1}/${total}\n${body}`);
}
