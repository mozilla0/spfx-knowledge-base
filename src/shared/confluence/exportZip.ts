import JSZip from 'jszip';
import { pageIdFromFileName } from './convert';
import { assignPaths, convertAll, flattenPages, safeFileName, type IAttachmentRef, type IImportPage } from './plan';
import { resolveRelative, dirname } from '../paths';

/**
 * Liest einen Confluence-HTML-Export (Space-Export als ZIP) im Browser ein.
 * Der Seitenbaum stammt aus der index.html des Exports.
 */
export interface IZipImportPlan {
  spaceName: string;
  pages: IImportPage[];
  attachments: IAttachmentRef[];
  zip: JSZip;
}

function findIndex(zip: JSZip): string | undefined {
  const names = Object.keys(zip.files);
  return names.find((n) => /^[^/]+\/index\.html$/i.test(n)) ?? names.find((n) => /^index\.html$/i.test(n));
}

function mainContent(doc: Document): Element {
  return doc.querySelector('#main-content') ?? doc.querySelector('#content') ?? doc.body;
}

function parseTree(ul: Element, base: string, files: Set<string>): IImportPage[] {
  const out: IImportPage[] = [];
  for (const li of Array.from(ul.children)) {
    if (li.tagName !== 'LI') continue;
    const a = li.querySelector(':scope > a[href$=".html"]');
    const sub = li.querySelector(':scope > ul');
    if (!a) {
      if (sub) out.push(...parseTree(sub, base, files));
      continue;
    }
    const file = resolveRelative(base, a.getAttribute('href') ?? '');
    if (!files.has(file)) continue;
    out.push({
      id: pageIdFromFileName(file) ?? file,
      title: (a.textContent ?? '').trim() || file,
      children: sub ? parseTree(sub, base, files) : [],
      targetPath: '',
      warnings: [],
      html: file // vorerst Dateiname, wird beim Laden ersetzt
    });
  }
  return out;
}

export async function analyzeConfluenceZip(
  file: Blob,
  targetDir: string,
  assetBaseUrl: string,
  includeAttachments: boolean
): Promise<IZipImportPlan> {
  const zip = await JSZip.loadAsync(file);
  const indexName = findIndex(zip);
  if (!indexName) {
    throw new Error('Keine index.html im ZIP gefunden. Bitte einen Confluence-HTML-Export verwenden.');
  }
  const base = dirname(indexName);
  const htmlFiles = new Set(
    Object.keys(zip.files).filter((n) => n.toLowerCase().endsWith('.html') && n !== indexName && !zip.files[n].dir)
  );

  const parser = new DOMParser();
  const indexDoc = parser.parseFromString(await zip.file(indexName)!.async('string'), 'text/html');
  const spaceName = (indexDoc.querySelector('#title-text')?.textContent ?? indexDoc.title ?? '').trim();

  // Grösste verschachtelte Liste mit Seitenlinks = Seitenbaum
  let best: Element | undefined;
  let bestCount = 0;
  mainContent(indexDoc).querySelectorAll('ul').forEach((ul) => {
    if (ul.parentElement?.closest('ul')) return;
    const count = ul.querySelectorAll('a[href$=".html"]').length;
    if (count > bestCount) {
      best = ul;
      bestCount = count;
    }
  });

  let pages = best ? parseTree(best, base, htmlFiles) : [];
  const seen = new Set(flattenPages(pages).map((p) => p.html));
  // Seiten, die nicht im Baum stehen, flach anhängen
  for (const f of Array.from(htmlFiles)) {
    if (seen.has(f)) continue;
    pages = pages.concat({ id: pageIdFromFileName(f) ?? f, title: f, children: [], targetPath: '', warnings: [], html: f });
  }

  // HTML laden, Titel aus der Seite übernehmen
  for (const p of flattenPages(pages)) {
    const fileName = p.html as string;
    const doc = parser.parseFromString(await zip.file(fileName)!.async('string'), 'text/html');
    const titleText = doc.querySelector('#title-text')?.textContent?.trim();
    if (titleText && p.title === fileName) {
      p.title = titleText.replace(/^.*?:\s*/, '');
    }
    p.html = mainContent(doc).innerHTML;
  }
  pages = pages.filter((p) => !!p.html || p.children.length > 0);

  assignPaths(pages, targetDir);

  const fileById = new Map<string, string>();
  htmlFiles.forEach((f) => {
    const id = pageIdFromFileName(f);
    if (id) fileById.set(id, f);
  });

  const attachments = convertAll(pages, {
    includeAttachments,
    assetBaseUrl,
    pageIdFromHref: (href) => {
      const clean = href.split('#')[0].split('?')[0];
      const fromFile = pageIdFromFileName(clean);
      if (fromFile) return fromFile;
      const m = /pageId=(\d+)|\/pages\/(\d+)/.exec(href);
      return m ? m[1] ?? m[2] : undefined;
    },
    attachmentSource: (src) => {
      if (!src || /^(https?:|data:)/i.test(src)) return undefined;
      const path = resolveRelative(base, decodeURIComponent(src.split('?')[0]));
      if (/^[^/]*\/?images\/icons\//.test(path) || path.includes('/images/icons/')) return undefined;
      if (!zip.file(path)) return undefined;
      return { source: path, fileName: safeFileName(path) };
    }
  });

  return { spaceName, pages, attachments, zip };
}
