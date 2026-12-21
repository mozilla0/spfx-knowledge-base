import type { IKbNode } from '../../../shared/types';
import { basename, dirname, joinPath, slugify } from '../../../shared/paths';
import { parseFrontmatter, serializeFrontmatter } from '../../../shared/frontmatter';
import { pathMapper, relinkMarkdown } from '../../../shared/relink';
import { resolveWiki, type IKbIndex } from '../../../shared/kbIndex';
import type { KbService } from './KbService';

/** Die Teile des KbService, die für Umbenennen, Verschieben und Löschen nötig sind. */
export type IPageOpsService = Pick<
  KbService,
  'libraryUrl' | 'moveFile' | 'moveFolder' | 'readText' | 'writeText' | 'setTitle' | 'recycleFile' | 'recycleFolder'
>;

/** Was mit einer Seite passieren soll. Bei einer Bereichsseite (index.md) betrifft es den ganzen Ordner. */
export interface IPageChange {
  /** Pfad der angezeigten Seite (bei Bereichen die index.md). */
  pagePath: string;
  node: IKbNode;
  /** Neuer Titel (undefined = unverändert). */
  title?: string;
  /** Neuer Datei- bzw. Ordnername ohne .md (undefined = unverändert). */
  name?: string;
  /** Neuer übergeordneter Ordner (undefined = unverändert). */
  parent?: string;
}

export interface IPageChangeResult {
  newPagePath: string;
  /** Seiten, deren Links angepasst wurden. */
  updated: string[];
  /** Seiten, die nicht angepasst werden konnten (mit Grund). */
  failed: { path: string; message: string }[];
}

export type ProgressFn = (done: number, total: number) => void;

/** Ist die Seite die Bereichsseite eines Ordners? */
export function isSection(node: IKbNode): boolean {
  return node.isFolder;
}

/** Aktueller Datei- oder Ordnername ohne .md. */
export function currentName(change: Pick<IPageChange, 'pagePath' | 'node'>): string {
  return isSection(change.node) ? change.node.name : basename(change.pagePath).replace(/\.md$/i, '');
}

/** Zielpfade berechnen (Quelle/Ziel der Verschiebung und neuer Seitenpfad). */
export function planChange(change: IPageChange): { from: string; to: string; newPagePath: string; folder: boolean } {
  const section = isSection(change.node);
  const name = slugify(change.name ?? currentName(change));
  if (section) {
    const from = change.node.path;
    // Startseite (index.md im Stammordner): Ort und Name bleiben immer gleich
    if (!from) return { from, to: from, newPagePath: change.pagePath, folder: true };
    const to = joinPath(change.parent ?? dirname(from), name);
    return { from, to, newPagePath: joinPath(to, basename(change.pagePath)), folder: true };
  }
  const from = change.pagePath;
  const to = joinPath(change.parent ?? dirname(from), `${name}.md`);
  return { from, to, newPagePath: to, folder: false };
}

/** Prüft, ob die Änderung möglich ist; gibt sonst eine Fehlermeldung zurück. */
export function validateChange(change: IPageChange, index: IKbIndex): string | undefined {
  const { from, to, folder } = planChange(change);
  if (folder && !from) {
    return change.parent || (change.name && change.name !== currentName(change))
      ? 'Die Startseite kann nicht verschoben oder umbenannt werden.'
      : undefined;
  }
  if (folder && to.startsWith(`${from}/`)) return 'Ein Bereich kann nicht in sich selbst verschoben werden.';
  if (to !== from) {
    if (folder ? index.folders.has(to) : index.byPath.has(to)) return `Am Ziel gibt es bereits «${to}».`;
  }
  return undefined;
}

async function pool<T>(items: T[], size: number, fn: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  const worker = async (): Promise<void> => {
    while (next < items.length) {
      const item = items[next++];
      await fn(item);
    }
  };
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, worker));
}

function allPagePaths(index: IKbIndex): string[] {
  return index.pages.map((n) => (n.isFolder ? n.pagePath : n.path)).filter((p): p is string => !!p);
}

/**
 * Benennt um und/oder verschiebt eine Seite bzw. einen Bereich und passt anschliessend
 * die Links in allen Seiten der Wissensdatenbank an.
 */
export async function applyPageChange(
  service: IPageOpsService,
  index: IKbIndex,
  change: IPageChange,
  note: string,
  onProgress?: ProgressFn
): Promise<IPageChangeResult> {
  const invalid = validateChange(change, index);
  if (invalid) throw new Error(invalid);
  const { from, to, newPagePath, folder } = planChange(change);
  const moved = from !== to;
  const oldTitle = change.node.title;
  const newTitle = change.title?.trim();
  const titleChanged = !!newTitle && newTitle !== oldTitle;
  const oldName = currentName(change);
  const newName = slugify(change.name ?? oldName);

  // 1. Verschieben bzw. umbenennen
  if (moved) {
    if (folder) await service.moveFolder(from, to);
    else await service.moveFile(from, to);
  }

  // 2. Titel setzen (Frontmatter und Spalte «Titel»)
  if (titleChanged && newTitle) {
    const { text, etag } = await service.readText(newPagePath);
    const { data, body } = parseFrontmatter(text);
    if (data.title !== undefined) {
      await service.writeText(newPagePath, serializeFrontmatter({ ...data, title: newTitle }, body), etag, note);
    }
    await service.setTitle(newPagePath, newTitle, note);
  }

  // 3. Links in allen Seiten anpassen
  const mapPath = moved ? pathMapper(from, to) : (): undefined => undefined;
  const mapWiki = (target: string): string | undefined => {
    const resolved = resolveWiki(index, target);
    if (!resolved) return undefined;
    const isThisPage = resolved === change.pagePath;
    const mappedPath = mapPath(resolved);
    if (!isThisPage && mappedPath === undefined) return undefined;
    // Schreibweise des Ziels beibehalten: Pfad, Titel oder Dateiname
    if (target.includes('/') || /\.md$/i.test(target)) {
      if (mappedPath === undefined) return undefined;
      return /\.md$/i.test(target) ? mappedPath : mappedPath.replace(/\.md$/i, '');
    }
    if (!isThisPage) return undefined;
    if (titleChanged && newTitle && (target.toLowerCase() === oldTitle.toLowerCase() || slugify(target) === slugify(oldTitle))) {
      return newTitle;
    }
    if (newName !== oldName && slugify(target) === slugify(oldName)) return newName;
    return undefined;
  };

  const pages = allPagePaths(index);
  const result: IPageChangeResult = { newPagePath, updated: [], failed: [] };
  if (!moved && !titleChanged) return result;
  let done = 0;
  onProgress?.(0, pages.length);
  await pool(pages, 6, async (oldPath) => {
    const currentPath = mapPath(oldPath) ?? oldPath;
    try {
      const { text, etag } = await service.readText(currentPath);
      const r = relinkMarkdown(text, {
        oldPagePath: oldPath,
        newPagePath: currentPath,
        libraryUrl: service.libraryUrl,
        mapPath,
        mapWiki
      });
      if (r.changed > 0) {
        await service.writeText(currentPath, r.text, etag, note);
        result.updated.push(currentPath);
      }
    } catch (e) {
      result.failed.push({ path: currentPath, message: (e as Error).message });
    } finally {
      onProgress?.(++done, pages.length);
    }
  });
  return result;
}

/** Seiten, die auf die angegebene Seite bzw. den Bereich verlinken (für die Warnung vor dem Löschen). */
export async function findBacklinks(service: IPageOpsService, index: IKbIndex, change: Pick<IPageChange, 'pagePath' | 'node'>, onProgress?: ProgressFn): Promise<string[]> {
  const section = isSection(change.node);
  const root = section ? change.node.path : change.pagePath;
  const inside = (p: string): boolean => p === root || (section && p.startsWith(`${root}/`));
  const pages = allPagePaths(index).filter((p) => !inside(p));
  const hits: string[] = [];
  let done = 0;
  await pool(pages, 6, async (p) => {
    try {
      const { text } = await service.readText(p);
      // Trick: eine Verschiebung «nach nirgendwo» simulieren und zählen, welche Links betroffen wären
      const r = relinkMarkdown(text, {
        oldPagePath: p,
        newPagePath: p,
        libraryUrl: service.libraryUrl,
        mapPath: (x) => (inside(x) ? `__geloescht__/${x}` : undefined),
        mapWiki: (t) => {
          const resolved = resolveWiki(index, t);
          return resolved && inside(resolved) ? `${t}__geloescht__` : undefined;
        }
      });
      if (r.changed > 0) hits.push(p);
    } catch {
      // nicht lesbar: ignorieren
    } finally {
      onProgress?.(++done, pages.length);
    }
  });
  return hits.sort();
}

/** Löscht eine Seite bzw. einen ganzen Bereich (Papierkorb der Website). */
export async function deletePage(service: IPageOpsService, change: Pick<IPageChange, 'pagePath' | 'node'>): Promise<void> {
  if (isSection(change.node)) {
    if (!change.node.path) throw new Error('Die Startseite kann nicht gelöscht werden.');
    await service.recycleFolder(change.node.path);
  } else {
    await service.recycleFile(change.pagePath);
  }
}

/** Anzahl Seiten in einem Bereich (inkl. Bereichsseite). */
export function countPages(node: IKbNode): number {
  let n = node.isFolder ? (node.pagePath ? 1 : 0) : 1;
  if (node.isFolder) node.children.forEach((c) => (n += countPages(c)));
  return n;
}
