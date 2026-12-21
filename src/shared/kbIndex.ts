import type { IKbNode } from './types';
import { slugify } from './paths';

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

