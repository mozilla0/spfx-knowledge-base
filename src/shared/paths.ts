/** Hilfsfunktionen für Namen und relative Pfade. */

const UMLAUTS: Record<string, string> = { 'ä': 'ae', 'ö': 'oe', 'ü': 'ue', 'ß': 'ss' };

export function slugify(input: string): string {
  const s = input
    .toLowerCase()
    .replace(/[äöüß]/g, (c) => UMLAUTS[c] ?? c)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/g, '');
  return s || 'seite';
}

export function humanize(name: string): string {
  const base = name.replace(/\.md$/i, '').replace(/[-_]+/g, ' ').trim();
  return base ? base.charAt(0).toUpperCase() + base.slice(1) : name;
}

export function isIndexFile(name: string): boolean {
  const n = name.toLowerCase();
  return n === 'index.md' || n === 'readme.md';
}

export function dirname(path: string): string {
  const i = path.lastIndexOf('/');
  return i < 0 ? '' : path.slice(0, i);
}

export function basename(path: string): string {
  const i = path.lastIndexOf('/');
  return i < 0 ? path : path.slice(i + 1);
}

export function joinPath(...parts: string[]): string {
  return parts.filter((p) => !!p).join('/').replace(/\/+/g, '/').replace(/^\/|\/$/g, '');
}

/** Löst einen relativen Pfad (./, ../) gegen ein Basisverzeichnis auf. */
export function resolveRelative(baseDir: string, rel: string): string {
  const out: string[] = baseDir ? baseDir.split('/') : [];
  for (const seg of rel.split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') out.pop();
    else out.push(seg);
  }
  return out.join('/');
}

/** Relativer Pfad von einem Verzeichnis zu einer Datei, z. B. "../netzwerk/index.md". */
export function relativePath(fromDir: string, to: string): string {
  const a = fromDir ? fromDir.split('/') : [];
  const b = to.split('/');
  let i = 0;
  while (i < a.length && i < b.length - 1 && a[i] === b[i]) i++;
  const up = a.length - i;
  const rest = b.slice(i).join('/');
  return (up > 0 ? '../'.repeat(up) : './') + rest;
}

/** Gibt eindeutige Namen innerhalb einer Geschwistergruppe zurück. */
export function uniqueName(name: string, used: Set<string>): string {
  let candidate = name;
  let n = 2;
  while (used.has(candidate)) {
    candidate = `${name}-${n++}`;
  }
  used.add(candidate);
  return candidate;
}

/** Dateiname für die Ablage: Kleinbuchstaben, ohne Umlaute und Sonderzeichen, Endung bleibt. */
export function safeFileName(name: string): string {
  const base = basename(name.split('?')[0]);
  let decoded = base;
  try {
    decoded = decodeURIComponent(base);
  } catch {
    // unverändert
  }
  const dot = decoded.lastIndexOf('.');
  const stem = dot > 0 ? decoded.slice(0, dot) : decoded;
  const ext = dot > 0 ? decoded.slice(dot + 1).toLowerCase().replace(/[^a-z0-9]/g, '') : '';
  return ext ? `${slugify(stem)}.${ext}` : slugify(stem);
}
