import type { Capture } from './types';

const emphasis = new Set(['==', '*', '**', '***', '_', '__', '___', '~~']);
const word = /[\p{L}\p{N}\p{M}]/u;

/** Strip paired inline formatting from editor text without moving the selected occurrence. */
export function bookPassage(capture: Capture): Capture {
  if (capture.mode !== 'editor') return capture;
  const { text } = capture;
  const tokens = [...text.matchAll(/`+|=+|\*+|_+|~+|\r?\n[ \t]*\r?\n/gu)];
  if (!tokens.length) return capture;

  // A code span closes at the next run of the same length. Its contents are literal.
  const codeEnds = new Map<number, number>();
  const nextCode = new Map<string, number>();
  for (let i = tokens.length - 1; i >= 0; i--) {
    const marker = tokens[i]![0];
    if (marker.includes('\n')) nextCode.clear();
    else if (marker.startsWith('`')) {
      const end = nextCode.get(marker);
      if (end !== undefined) codeEnds.set(i, end);
      nextCode.set(marker, i);
    }
  }

  const removed = new Set<number>();
  const open = new Map<string, number>();
  for (let i = 0; i < tokens.length; i++) {
    const { 0: marker, index } = tokens[i]!;
    if (marker.includes('\n')) {
      open.clear();
      continue;
    }
    let escape = index;
    while (text[escape - 1] === '\\') escape--;
    if ((index - escape) % 2 !== 0) continue;

    const codeEnd = codeEnds.get(i);
    if (codeEnd !== undefined) {
      removed.add(i);
      removed.add(codeEnd);
      i = codeEnd;
    } else if (emphasis.has(marker)) {
      const before = text[index - 1] ?? '';
      const after = text[index + marker.length] ?? '';
      const start = open.get(marker);
      // Require word boundaries outside the formatting so operators and identifiers survive.
      if (start !== undefined && /\S/u.test(before) && !word.test(after)) {
        removed.add(start);
        removed.add(i);
        open.delete(marker);
      } else if (!word.test(before) && /\S/u.test(after)) open.set(marker, i);
    }
  }
  if (!removed.size) return capture;

  let context = '';
  let cursor = 0;
  let { start, end } = capture;
  for (const [i, token] of tokens.entries()) {
    if (!removed.has(i)) continue;
    const from = token.index;
    const to = from + token[0].length;
    context += text.slice(cursor, from);
    cursor = to;
    start -= Math.max(0, Math.min(capture.start, to) - from);
    end -= Math.max(0, Math.min(capture.end, to) - from);
  }
  context += text.slice(cursor);
  return { ...capture, text: context, start, end, selected: context.slice(start, end) };
}
