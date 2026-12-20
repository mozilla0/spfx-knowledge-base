import * as yaml from 'js-yaml';
import type { IFrontmatter } from './types';

const FM = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/;

/** Trennt YAML-Frontmatter vom Markdown-Inhalt. Daten bleiben Strings (kein Datums-Parsing). */
export function parseFrontmatter(source: string): { data: IFrontmatter; body: string } {
  const text = source.replace(/^\uFEFF/, '');
  const m = FM.exec(text);
  if (!m) {
    return { data: {}, body: text };
  }
  let data: IFrontmatter = {};
  try {
    const loaded = yaml.load(m[1], { schema: yaml.CORE_SCHEMA });
    if (loaded && typeof loaded === 'object' && !Array.isArray(loaded)) {
      data = loaded as IFrontmatter;
    }
  } catch {
    // Ungültiges YAML: Inhalt trotzdem anzeigen.
  }
  if (data.tags !== undefined && !Array.isArray(data.tags)) {
    data.tags = String(data.tags).split(',').map((t) => t.trim()).filter((t) => !!t);
  }
  return { data, body: text.slice(m[0].length) };
}

/** Setzt Frontmatter und Inhalt wieder zusammen. Leere Felder werden weggelassen. */
export function serializeFrontmatter(data: IFrontmatter, body: string): string {
  const clean: Record<string, unknown> = {};
  for (const key of Object.keys(data)) {
    const v = data[key];
    if (v === undefined || v === null || v === '') continue;
    if (Array.isArray(v) && v.length === 0) continue;
    clean[key] = v;
  }
  const trimmedBody = body.replace(/^\s*\n/, '');
  if (Object.keys(clean).length === 0) {
    return trimmedBody;
  }
  const fm = yaml.dump(clean, { lineWidth: -1, schema: yaml.CORE_SCHEMA, flowLevel: 1 }).trimEnd();
  return `---\n${fm}\n---\n\n${trimmedBody}`;
}
