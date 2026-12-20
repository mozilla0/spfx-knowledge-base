/**
 * Confluence-Import über die REST API v2 (Confluence Cloud).
 *
 * Schreibt einen Space als verschachtelte Markdown-Dateien in einen lokalen Ordner.
 * Den Ordner danach in die SharePoint-Bibliothek hochladen (Ordner hochladen oder OneDrive-Sync).
 *
 *   CONFLUENCE_EMAIL=… CONFLUENCE_TOKEN=… npm run import:confluence -- \
 *     --site https://firma.atlassian.net --space ITOPS --out ./export \
 *     [--target it-betrieb] [--asset-base-url /sites/it/KB] [--no-attachments]
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';
import { assignPaths, convertAll, flattenPages, safeFileName, type IImportPage } from '../../src/shared/confluence/plan';

interface IArgs {
  site: string;
  space: string;
  out: string;
  target: string;
  assetBaseUrl?: string;
  attachments: boolean;
}

function parseArgs(argv: string[]): IArgs {
  const get = (name: string): string | undefined => {
    const i = argv.indexOf(`--${name}`);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  const site = get('site');
  const space = get('space');
  if (!site || !space) {
    console.error('Aufruf: --site https://firma.atlassian.net --space KEY [--out ./export] [--target ordner] [--asset-base-url /sites/x/KB] [--no-attachments]');
    process.exit(1);
  }
  return {
    site: site.replace(/\/$/, ''),
    space,
    out: resolve(get('out') ?? './confluence-export'),
    target: get('target') ?? '',
    assetBaseUrl: get('asset-base-url'),
    attachments: !argv.includes('--no-attachments')
  };
}

const args = parseArgs(process.argv.slice(2));
const email = process.env.CONFLUENCE_EMAIL;
const token = process.env.CONFLUENCE_TOKEN;
if (!email || !token) {
  console.error('Bitte CONFLUENCE_EMAIL und CONFLUENCE_TOKEN (API-Token) als Umgebungsvariablen setzen.');
  process.exit(1);
}
const auth = `Basic ${Buffer.from(`${email}:${token}`).toString('base64')}`;

async function api<T>(pathOrUrl: string): Promise<T> {
  const url = pathOrUrl.startsWith('http') ? pathOrUrl : `${args.site}${pathOrUrl}`;
  const res = await fetch(url, { headers: { Authorization: auth, Accept: 'application/json' } });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} – ${url}`);
  return (await res.json()) as T;
}

async function paged<T>(first: string): Promise<T[]> {
  const out: T[] = [];
  let next: string | undefined = first;
  while (next) {
    const page: { results: T[]; _links?: { next?: string } } = await api(next);
    out.push(...page.results);
    next = page._links?.next ? `${args.site}${page._links.next.startsWith('/wiki') ? '' : '/wiki'}${page._links.next}` : undefined;
  }
  return out;
}

interface IApiPage {
  id: string;
  title: string;
  parentId?: string | null;
  position?: number;
  body?: { export_view?: { value: string } };
}

interface IApiAttachment {
  id: string;
  title: string;
  downloadLink?: string;
  _links?: { download?: string };
}

/** Schützt davor, ausserhalb des Ausgabeordners zu schreiben. */
function safeJoin(base: string, rel: string): string {
  const full = resolve(join(base, rel));
  if (full !== base && !full.startsWith(base + sep)) throw new Error(`Ungültiger Pfad: ${rel}`);
  return full;
}

async function main(): Promise<void> {
  console.log(`Space ${args.space} wird gelesen …`);
  const spaces = await api<{ results: { id: string; name: string }[] }>(
    `/wiki/api/v2/spaces?keys=${encodeURIComponent(args.space)}`
  );
  const space = spaces.results[0];
  if (!space) throw new Error(`Space ${args.space} nicht gefunden.`);

  const apiPages = await paged<IApiPage>(`/wiki/api/v2/spaces/${space.id}/pages?limit=100&body-format=export_view&status=current`);
  console.log(`${apiPages.length} Seiten gefunden.`);

  const nodes = new Map<string, IImportPage & { position: number; parentId?: string | null }>();
  for (const p of apiPages) {
    nodes.set(p.id, {
      id: p.id,
      title: p.title,
      children: [],
      targetPath: '',
      warnings: [],
      html: p.body?.export_view?.value ?? '',
      position: p.position ?? 0,
      parentId: p.parentId
    });
  }
  const roots: IImportPage[] = [];
  for (const n of Array.from(nodes.values())) {
    const parent = n.parentId ? nodes.get(n.parentId) : undefined;
    (parent ? parent.children : roots).push(n);
  }
  const sortTree = (list: IImportPage[]): void => {
    list.sort((a, b) => (nodes.get(a.id)!.position - nodes.get(b.id)!.position) || a.title.localeCompare(b.title));
    list.forEach((c) => sortTree(c.children));
  };
  sortTree(roots);
  assignPaths(roots, args.target.split('/').filter((s) => !!s).join('/'));

  // Anhänge je Seite (Dateiname → Download-Link)
  const attachmentIndex = new Map<string, Map<string, string>>();
  if (args.attachments) {
    for (const p of apiPages) {
      const list = await paged<IApiAttachment>(`/wiki/api/v2/pages/${p.id}/attachments?limit=100`);
      const map = new Map<string, string>();
      for (const a of list) {
        const link = a.downloadLink ?? a._links?.download;
        if (link) map.set(a.title, link);
      }
      attachmentIndex.set(p.id, map);
    }
  }

  const attachments = convertAll(roots, {
    includeAttachments: args.attachments,
    assetBaseUrl: args.assetBaseUrl,
    pageIdFromHref: (href) => {
      const m = /\/pages\/(\d+)|pageId=(\d+)/.exec(href);
      return m ? m[1] ?? m[2] : undefined;
    },
    attachmentSource: (src) => {
      const m = /\/download\/(?:attachments|thumbnails)\/(\d+)\/([^?#]+)/.exec(src);
      if (!m) return undefined;
      const pageId = m[1];
      const fileName = decodeURIComponent(m[2]);
      const link = attachmentIndex.get(pageId)?.get(fileName);
      const source = link ? `${args.site}/wiki${link.replace(/^\/wiki/, '')}` : `${args.site}/wiki/download/attachments/${pageId}/${encodeURIComponent(fileName)}`;
      return { source, fileName: safeFileName(fileName) };
    }
  });

  const pages = flattenPages(roots);
  for (const p of pages) {
    const file = safeJoin(args.out, p.targetPath);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, p.markdown ?? '', 'utf8');
    if (p.warnings.length) console.warn(`⚠ ${p.title}: ${p.warnings.join(', ')}`);
  }
  let ok = 0;
  for (const a of attachments) {
    try {
      const res = await fetch(a.source, { headers: { Authorization: auth } });
      if (!res.ok) throw new Error(`${res.status}`);
      const file = safeJoin(args.out, a.target);
      await mkdir(dirname(file), { recursive: true });
      await writeFile(file, Buffer.from(await res.arrayBuffer()));
      ok++;
    } catch (e) {
      console.warn(`Anhang nicht geladen: ${a.source} (${(e as Error).message})`);
    }
  }
  console.log(`Fertig: ${pages.length} Seiten, ${ok}/${attachments.length} Anhänge → ${args.out}`);
}

main().catch((e: Error) => {
  console.error(e.message);
  process.exit(1);
});
