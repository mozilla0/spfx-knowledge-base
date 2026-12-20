import { diffArrays, diffLines } from 'diff';
import type { IFrontmatter } from './types';

/** Vergleich zweier Versionsstände einer Markdown-Seite (ohne DOM, auch in Node testbar). */

export type DiffKind = 'same' | 'add' | 'del';

export interface ILineRow {
  kind: DiffKind | 'skip';
  text: string;
  oldNo?: number;
  newNo?: number;
  /** Bei 'skip': Anzahl ausgeblendeter, unveränderter Zeilen. */
  skipped?: number;
}

export interface ISideCell {
  kind: DiffKind;
  text: string;
  no: number;
}

export interface ISideRow {
  left?: ISideCell;
  right?: ISideCell;
  /** Ausgeblendete unveränderte Zeilen. */
  skipped?: number;
}

export interface IBlockChange {
  kind: DiffKind;
  markdown: string;
}

export interface IFieldChange {
  key: string;
  from?: string;
  to?: string;
}

export interface IDiffStats {
  added: number;
  removed: number;
}

function toLines(value: string): string[] {
  const lines = value.split('\n');
  if (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();
  return lines;
}

/** Zeilen mit Kennzeichnung, unveränderte Abschnitte ausser `context` Zeilen zusammengefasst. */
export function unifiedRows(oldText: string, newText: string, context = 3): ILineRow[] {
  const raw: ILineRow[] = [];
  let o = 1;
  let n = 1;
  for (const part of diffLines(oldText, newText)) {
    for (const line of toLines(part.value)) {
      if (part.added) raw.push({ kind: 'add', text: line, newNo: n++ });
      else if (part.removed) raw.push({ kind: 'del', text: line, oldNo: o++ });
      else raw.push({ kind: 'same', text: line, oldNo: o++, newNo: n++ });
    }
  }
  return collapse(raw, context, (r) => r.kind === 'same', (count) => ({ kind: 'skip', text: '', skipped: count }));
}

/** Gegenüberstellung links (alt) / rechts (neu), Änderungsblöcke nebeneinander ausgerichtet. */
export function sideBySideRows(oldText: string, newText: string, context = 3): ISideRow[] {
  const rows: ISideRow[] = [];
  let o = 1;
  let n = 1;
  const parts = diffLines(oldText, newText);
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    if (!part.added && !part.removed) {
      for (const line of toLines(part.value)) {
        rows.push({ left: { kind: 'same', text: line, no: o++ }, right: { kind: 'same', text: line, no: n++ } });
      }
      continue;
    }
    // Entfernt + hinzugefügt als Paar ausrichten
    const removed = part.removed ? toLines(part.value) : [];
    let added: string[] = part.added ? toLines(part.value) : [];
    if (part.removed && parts[i + 1]?.added) {
      added = toLines(parts[i + 1].value);
      i++;
    }
    const len = Math.max(removed.length, added.length);
    for (let k = 0; k < len; k++) {
      rows.push({
        left: k < removed.length ? { kind: 'del', text: removed[k], no: o++ } : undefined,
        right: k < added.length ? { kind: 'add', text: added[k], no: n++ } : undefined
      });
    }
  }
  return collapse(
    rows,
    context,
    (r) => r.left?.kind === 'same' && r.right?.kind === 'same',
    (count) => ({ skipped: count })
  );
}

function collapse<T>(rows: T[], context: number, isSame: (r: T) => boolean, skip: (count: number) => T): T[] {
  const out: T[] = [];
  let i = 0;
  while (i < rows.length) {
    if (!isSame(rows[i])) {
      out.push(rows[i++]);
      continue;
    }
    let j = i;
    while (j < rows.length && isSame(rows[j])) j++;
    const run = j - i;
    const keepStart = i === 0 ? 0 : context;
    const keepEnd = j === rows.length ? 0 : context;
    if (run > keepStart + keepEnd + 1) {
      out.push(...rows.slice(i, i + keepStart));
      out.push(skip(run - keepStart - keepEnd));
      out.push(...rows.slice(j - keepEnd, j));
    } else {
      out.push(...rows.slice(i, j));
    }
    i = j;
  }
  return out;
}

/** Teilt Markdown in Blöcke (durch Leerzeilen getrennt, Codeblöcke bleiben zusammen). */
export function splitBlocks(md: string): string[] {
  const blocks: string[] = [];
  let current: string[] = [];
  let fence: string | undefined;
  for (const line of md.replace(/\r\n/g, '\n').split('\n')) {
    const m = /^\s*(`{3,}|~{3,})/.exec(line);
    if (m) {
      if (!fence) fence = m[1][0];
      else if (m[1][0] === fence) fence = undefined;
    }
    if (!fence && line.trim() === '') {
      if (current.length) blocks.push(current.join('\n'));
      current = [];
    } else {
      current.push(line);
    }
  }
  if (current.length) blocks.push(current.join('\n'));
  return blocks;
}

/** Vergleich auf Blockebene – für die formatierte Ansicht. */
export function blockChanges(oldMd: string, newMd: string): IBlockChange[] {
  const out: IBlockChange[] = [];
  for (const part of diffArrays(splitBlocks(oldMd), splitBlocks(newMd))) {
    const kind: DiffKind = part.added ? 'add' : part.removed ? 'del' : 'same';
    for (const block of part.value) out.push({ kind, markdown: block });
  }
  return out;
}

function fieldValue(v: unknown): string | undefined {
  if (v === undefined || v === null || v === '') return undefined;
  if (Array.isArray(v)) return v.length ? v.join(', ') : undefined;
  return String(v);
}

export function frontmatterChanges(a: IFrontmatter, b: IFrontmatter): IFieldChange[] {
  const keys = Array.from(new Set(Object.keys(a).concat(Object.keys(b))));
  const out: IFieldChange[] = [];
  for (const key of keys) {
    const from = fieldValue(a[key]);
    const to = fieldValue(b[key]);
    if (from !== to) out.push({ key, from, to });
  }
  return out;
}

export function diffStats(oldText: string, newText: string): IDiffStats {
  let added = 0;
  let removed = 0;
  for (const part of diffLines(oldText, newText)) {
    const count = toLines(part.value).length;
    if (part.added) added += count;
    else if (part.removed) removed += count;
  }
  return { added, removed };
}
