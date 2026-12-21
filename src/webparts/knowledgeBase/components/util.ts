import * as strings from 'KnowledgeBaseWebPartStrings';
import type { IKbNode } from '../../../shared/types';
import { dirname, humanize, slugify } from '../../../shared/paths';

export function fmt(template: string, ...args: (string | number)[]): string {
  return template.replace(/\{(\d+)\}/g, (_m, i: string) => String(args[Number(i)] ?? ''));
}

export function formatDate(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('de-CH', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

export const calloutLabels: Record<string, string> = {
  NOTE: strings.CalloutNote,
  TIP: strings.CalloutTip,
  IMPORTANT: strings.CalloutImportant,
  WARNING: strings.CalloutWarning,
  CAUTION: strings.CalloutCaution,
  COPY: strings.Copy
};

export type Route =
  | { kind: 'home' }
  | { kind: 'page'; path: string }
  | { kind: 'edit'; path: string }
  | { kind: 'new'; parent: string }
  | { kind: 'search'; query: string }
  | { kind: 'import' };

function decodePath(p: string): string {
  return p.split('/').map((s) => {
    try {
      return decodeURIComponent(s);
    } catch {
      return s;
    }
  }).join('/');
}

export function parseRoute(hash: string): Route {
  const h = hash.replace(/^#/, '');
  const [path, qs] = h.split('?');
  const params = new URLSearchParams(qs ?? '');
  if (path.startsWith('/kb/')) return { kind: 'page', path: decodePath(path.slice(4)) };
  if (path.startsWith('/edit/')) return { kind: 'edit', path: decodePath(path.slice(6)) };
  if (path === '/new') return { kind: 'new', parent: params.get('parent') ?? '' };
  if (path === '/search') return { kind: 'search', query: params.get('q') ?? '' };
  if (path === '/import') return { kind: 'import' };
  return { kind: 'home' };
}

export function routeHash(route: Route): string {
  const enc = (p: string): string => p.split('/').map(encodeURIComponent).join('/');
  switch (route.kind) {
    case 'page':
      return `#/kb/${enc(route.path)}`;
    case 'edit':
      return `#/edit/${enc(route.path)}`;
    case 'new':
      return `#/new?parent=${encodeURIComponent(route.parent)}`;
    case 'search':
      return `#/search?q=${encodeURIComponent(route.query)}`;
    case 'import':
      return '#/import';
    default:
      return '#/';
  }
}

export function navigate(route: Route): void {
  window.location.hash = routeHash(route);
}

/** Index über alle Seiten: Pfad → Knoten, sowie Titel/Dateiname → Pfad für [[Wiki-Links]]. */
export interface IKbIndex {
  byPath: Map<string, IKbNode>;
  /** Ordnerpfad → Ordnerknoten */
  folders: Map<string, IKbNode>;
  byKey: Map<string, string>;
  pages: IKbNode[];
}

export function buildIndex(root: IKbNode): IKbIndex {
  const byPath = new Map<string, IKbNode>();
  const folders = new Map<string, IKbNode>();
  const byKey = new Map<string, string>();
  const pages: IKbNode[] = [];
  const addKeys = (title: string, path: string, name: string): void => {
    for (const k of [title.toLowerCase(), slugify(title), slugify(name.replace(/\.md$/i, ''))]) {
      if (!byKey.has(k)) byKey.set(k, path);
    }
  };
  const walk = (n: IKbNode): void => {
    if (n.isFolder) {
      folders.set(n.path, n);
      if (n.pagePath) {
        byPath.set(n.pagePath, n);
        pages.push(n);
        addKeys(n.title, n.pagePath, n.name || 'index');
      }
    } else {
      byPath.set(n.path, n);
      pages.push(n);
      addKeys(n.title, n.path, n.name);
    }
    n.children.forEach(walk);
  };
  walk(root);
  return { byPath, folders, byKey, pages };
}

export function resolveWiki(index: IKbIndex, target: string): string | undefined {
  const t = target.trim();
  if (index.byPath.has(t)) return t;
  if (index.byPath.has(`${t}.md`)) return `${t}.md`;
  return index.byKey.get(t.toLowerCase()) ?? index.byKey.get(slugify(t));
}

/** Breadcrumb-Titel zu einem Seitenpfad. */
export function crumbs(index: IKbIndex, pagePath: string): { title: string; path?: string }[] {
  const out: { title: string; path?: string }[] = [];
  const parts = dirname(pagePath).split('/').filter((p) => !!p);
  let acc = '';
  for (const part of parts) {
    acc = acc ? `${acc}/${part}` : part;
    const folder = index.folders.get(acc);
    if (folder && folder.pagePath === pagePath) break;
    out.push({ title: folder?.title ?? humanize(part), path: folder?.pagePath });
  }
  return out;
}

/** Ordner, in dem eine Seite liegt (für «Neue Seite» als Unterseite). */
export function folderOfPage(pagePath: string): string {
  return dirname(pagePath);
}
