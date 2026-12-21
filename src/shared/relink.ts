import { dirname, relativePath, resolveRelative } from './paths';

/**
 * Passt Links in einer Markdown-Seite an, nachdem Seiten oder Bereiche
 * umbenannt oder verschoben wurden.
 *
 * Berücksichtigt:
 * - Inline-Links und Bilder: [Text](../pfad.md#anker), ![](bild.png)
 * - Referenzdefinitionen: [id]: ../pfad.md
 * - HTML-Attribute: <a href="…">, <img src="…">
 * - Serverrelative Links in die Bibliothek: /sites/kb/Dokumente/pfad.md
 * - Wiki-Links: [[Titel]], [[pfad/seite.md|Text]]
 * Code-Blöcke und Inline-Code bleiben unverändert.
 */
export interface IRelinkOptions {
  /** Bisheriger Pfad der Seite, deren Inhalt angepasst wird. */
  oldPagePath: string;
  /** Neuer Pfad dieser Seite (gleich wie oldPagePath, wenn sie nicht verschoben wurde). */
  newPagePath: string;
  /** Serverrelativer URL des Bibliothek-Stammordners, z. B. "/sites/kb/Freigegebene Dokumente". */
  libraryUrl: string;
  /** Neuer Pfad für einen alten Datei- oder Ordnerpfad, sonst undefined. */
  mapPath: (oldPath: string) => string | undefined;
  /** Neues Ziel für einen Wiki-Link (Originaltext des Ziels), sonst undefined. */
  mapWiki?: (target: string) => string | undefined;
}

export interface IRelinkResult {
  text: string;
  /** Anzahl angepasster Links. */
  changed: number;
}

const SCHEME = /^[a-z][a-z0-9+.-]*:/i;

/** Erstellt eine Abbildung alter → neuer Pfade für eine Datei oder einen Ordner samt Inhalt. */
export function pathMapper(oldPath: string, newPath: string): (p: string) => string | undefined {
  return (p) => {
    if (p === oldPath) return newPath;
    if (p.startsWith(`${oldPath}/`)) return newPath + p.slice(oldPath.length);
    return undefined;
  };
}

function safeDecode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

function rewriteTarget(raw: string, o: IRelinkOptions): string | undefined {
  let target = raw.trim();
  const angled = target.startsWith('<') && target.endsWith('>');
  if (angled) target = target.slice(1, -1);
  if (!target || target.startsWith('#') || SCHEME.test(target) || target.startsWith('//')) return undefined;

  const hashAt = target.indexOf('#');
  const pathPart = hashAt >= 0 ? target.slice(0, hashAt) : target;
  const anchor = hashAt >= 0 ? target.slice(hashAt) : '';
  if (!pathPart) return undefined;
  const encoded = /%[0-9a-f]{2}/i.test(pathPart);
  const decoded = safeDecode(pathPart);
  const isFolder = decoded.endsWith('/');
  const clean = isFolder ? decoded.slice(0, -1) : decoded;

  let resolved: string;
  let absolute = false;
  if (clean.startsWith('/')) {
    const prefix = `${o.libraryUrl}/`;
    if (!clean.startsWith(prefix)) return undefined;
    resolved = clean.slice(prefix.length);
    absolute = true;
  } else {
    resolved = resolveRelative(dirname(o.oldPagePath), clean);
  }

  const mapped = o.mapPath(resolved);
  const pageMoved = dirname(o.oldPagePath) !== dirname(o.newPagePath);
  if (mapped === undefined && (absolute || !pageMoved)) return undefined;
  const finalPath = mapped ?? resolved;

  let out: string;
  if (absolute) {
    out = `${o.libraryUrl}/${finalPath}`;
  } else {
    out = relativePath(dirname(o.newPagePath), finalPath);
    // Schreibweise ohne "./" beibehalten, wenn das Original keine hatte
    if (!clean.startsWith('./') && out.startsWith('./')) out = out.slice(2);
  }
  if (isFolder) out += '/';
  if (encoded) out = out.split('/').map((s) => encodeURIComponent(s)).join('/');
  else if (/\s/.test(out) && !angled) out = out.replace(/ /g, '%20');
  out += anchor;
  if (angled) out = `<${out}>`;
  return out === raw.trim() ? undefined : out;
}

function relinkSegment(text: string, o: IRelinkOptions, count: { n: number }): string {
  const apply = (raw: string): string => {
    const next = rewriteTarget(raw, o);
    if (next === undefined) return raw;
    count.n++;
    return next;
  };

  // Inline-Links und Bilder: ](ziel "titel")
  let out = text.replace(
    /\]\(\s*(<[^>\n]+>|[^)\s]+)((?:\s+(?:"[^"\n]*"|'[^'\n]*'))?\s*)\)/g,
    (_m, target: string, rest: string) => `](${apply(target)}${rest})`
  );
  // Referenzdefinitionen: [id]: ziel
  out = out.replace(/^( {0,3}\[[^\]\n]+\]:[ \t]*)(<[^>\n]+>|\S+)/gm, (_m, head: string, target: string) => head + apply(target));
  // HTML-Attribute
  out = out.replace(/(<(?:a|img)\b[^>]*?\s(?:href|src)=")([^"]+)(")/gi, (_m, a: string, target: string, b: string) => a + apply(target) + b);
  // Wiki-Links
  if (o.mapWiki) {
    const mapWiki = o.mapWiki;
    out = out.replace(/\[\[([^\]|\n]+)(\|[^\]\n]+)?\]\]/g, (m, target: string, label?: string) => {
      const next = mapWiki(target.trim());
      if (next === undefined || next === target.trim()) return m;
      count.n++;
      return `[[${next}${label ?? ''}]]`;
    });
  }
  return out;
}

export function relinkMarkdown(md: string, o: IRelinkOptions): IRelinkResult {
  const count = { n: 0 };
  // Code-Blöcke (``` oder ~~~) und Inline-Code auslassen
  const parts = md.split(/(^ {0,3}(?:```|~~~)[^\n]*\n[\s\S]*?^ {0,3}(?:```|~~~)[ \t]*$|`[^`\n]*`)/gm);
  const text = parts.map((part, i) => (i % 2 === 1 ? part : relinkSegment(part, o, count))).join('');
  return { text, changed: count.n };
}
