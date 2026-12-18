/**
 * Pure parser and atomic line-toggler for inline Markdown checklists (`- [ ]` / `- [x]`)
 * inside a Memo's plain-text `content`.
 */

export interface MemoLineSegment {
  lineIndex: number;
  kind: 'text' | 'checklist';
  checked?: boolean;
  text: string;
}

const CHECKLIST_LINE_RE = /^(\s*[-*]\s*)\[([ xX])\](\s*)(.*)$/;

/** Check whether a memo contains at least one `- [ ]` or `- [x]` checklist line. */
export function hasSubChecklist(content: string): boolean {
  return content.split(/\r?\n/).some((line) => CHECKLIST_LINE_RE.test(line));
}

/** Parse memo content into ordered lines distinguishing normal text vs checklist items. */
export function parseMemoLines(content: string): MemoLineSegment[] {
  return content.split(/\r?\n/).map((raw, lineIndex) => {
    const match = CHECKLIST_LINE_RE.exec(raw);
    if (!match) {
      return { lineIndex, kind: 'text', text: raw };
    }
    return {
      lineIndex,
      kind: 'checklist',
      checked: match[2].toLowerCase() === 'x',
      text: match[4],
    };
  });
}

/** Count completed / total inline sub-checklist items in a memo. */
export function getSubChecklistStats(content: string): { total: number; done: number } {
  let total = 0;
  let done = 0;
  for (const seg of parseMemoLines(content)) {
    if (seg.kind === 'checklist') {
      total += 1;
      if (seg.checked) done += 1;
    }
  }
  return { total, done };
}

/** Toggle a specific checklist line by 0-based `lineIndex` and return updated content. */
export function toggleMemoChecklistLine(content: string, lineIndex: number): string {
  const newline = content.includes('\r\n') ? '\r\n' : '\n';
  const lines = content.split(/\r?\n/);
  const target = lines[lineIndex];
  if (target === undefined) return content;

  const match = CHECKLIST_LINE_RE.exec(target);
  if (!match) return content;

  const nextMark = match[2].toLowerCase() === 'x' ? ' ' : 'x';
  const spacer = match[3] || ' ';
  lines[lineIndex] = `${match[1]}[${nextMark}]${spacer}${match[4]}`;
  return lines.join(newline);
}

const CHECKLIST_PREFIX_RE = /^(\s*)([-*])\s*\[([ xX])\]\s*(.*)$/;

/**
 * Handle `Enter` inside a textarea when the cursor is on a `- [ ]` / `- [x]` checklist line.
 * - If the current checklist item has text, inserts a newline with a fresh `- [ ] ` prefix.
 * - If the current checklist item is empty (`- [ ] `), exits checklist mode by removing the prefix.
 * Returns `null` if the cursor is not on a checklist line (caller should keep default Enter behavior).
 */
export function continueChecklistOnEnter(
  value: string,
  selectionStart: number,
  selectionEnd: number,
  maxLength?: number,
): { nextValue: string; nextCursor: number } | null {
  if (selectionStart !== selectionEnd) return null;

  const lineStart = value.lastIndexOf('\n', Math.max(0, selectionStart - 1)) + 1;
  const nextNewline = value.indexOf('\n', selectionStart);
  const lineEnd = nextNewline === -1 ? value.length : nextNewline;

  const beforeCursorInLine = value.slice(lineStart, selectionStart);
  const afterCursorInLine = value.slice(selectionStart, lineEnd);
  const match = CHECKLIST_PREFIX_RE.exec(beforeCursorInLine);
  if (!match) return null;

  const indent = match[1];
  const bullet = match[2];
  const itemTextBefore = match[4];

  // Empty checklist item -> remove `- [ ] ` prefix to exit checklist mode cleanly
  if (itemTextBefore.trim() === '' && afterCursorInLine.trim() === '') {
    const nextValue = `${value.slice(0, lineStart)}${indent}${value.slice(lineEnd)}`;
    const nextCursor = lineStart + indent.length;
    return { nextValue, nextCursor };
  }

  const insertion = `\n${indent}${bullet} [ ] `;
  const nextValue = `${value.slice(0, selectionStart)}${insertion}${value.slice(selectionEnd)}`;
  if (maxLength !== undefined && nextValue.length > maxLength) {
    return null;
  }
  return {
    nextValue,
    nextCursor: selectionStart + insertion.length,
  };
}
