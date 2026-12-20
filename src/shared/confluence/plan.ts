import { joinPath, slugify, uniqueName, dirname, relativePath, basename } from '../paths';
import { serializeFrontmatter } from '../frontmatter';
import { confluenceHtmlToMarkdown } from './convert';

export interface IImportPage {
  id: string;
  title: string;
  children: IImportPage[];
  /** Zielpfad relativ zur Bibliothek, z. B. "it-betrieb/netzwerk/index.md". */
  targetPath: string;
  /** Rohes Confluence-HTML (Inhaltsbereich). */
  html?: string;
  markdown?: string;
  warnings: string[];
}

export interface IAttachmentRef {
  /** Quelle (Pfad im ZIP oder Download-URL). */
  source: string;
  /** Ziel relativ zur Bibliothek, z. B. "_assets/12345/diagramm.png". */
  target: string;
}

/**
 * Vergibt Zielpfade: Seite mit Unterseiten → Ordner mit index.md, sonst <slug>.md.
 */
export function assignPaths(pages: IImportPage[], dir: string): void {
  const used = new Set<string>(['index']);
  for (const p of pages) {
    const slug = uniqueName(slugify(p.title), used);
    if (p.children.length > 0) {
      const folder = joinPath(dir, slug);
      p.targetPath = joinPath(folder, 'index.md');
      assignPaths(p.children, folder);
    } else {
      p.targetPath = joinPath(dir, `${slug}.md`);
    }
  }
}

export function flattenPages(pages: IImportPage[]): IImportPage[] {
  const out: IImportPage[] = [];
  const walk = (list: IImportPage[]): void => {
    for (const p of list) {
      out.push(p);
      walk(p.children);
    }
  };
  walk(pages);
  return out;
}

export interface IConvertAllOptions {
  /** Findet die Seiten-ID zu einem Link im Confluence-HTML. */
  pageIdFromHref: (href: string) => string | undefined;
  /** Normalisiert eine Bild-/Anhangsquelle zu einem Schlüssel (Pfad im ZIP oder Download-URL); undefined = nicht übernehmen. */
  attachmentSource: (src: string, page: IImportPage) => { source: string; fileName: string } | undefined;
  /** Serverrelativer URL der Bibliothek; gesetzt → absolute Bild-URLs (kompatibel mit dem Microsoft-Import). */
  assetBaseUrl?: string;
  includeAttachments: boolean;
}

/** Wandelt alle Seiten um und sammelt die benötigten Anhänge. */
export function convertAll(pages: IImportPage[], opts: IConvertAllOptions): IAttachmentRef[] {
  const all = flattenPages(pages);
  const byId = new Map(all.map((p) => [p.id, p] as [string, IImportPage]));
  const attachments = new Map<string, IAttachmentRef>();

  for (const page of all) {
    const pageDir = dirname(page.targetPath);
    page.warnings = [];
    const markdown = confluenceHtmlToMarkdown(page.html ?? '', {
      warn: (m) => {
        if (page.warnings.indexOf(m) < 0) page.warnings.push(m);
      },
      resolvePageLink: (href) => {
        const id = opts.pageIdFromHref(href);
        const target = id ? byId.get(id) : undefined;
        if (!target) return undefined;
        const anchor = href.includes('#') ? `#${href.split('#')[1]}` : '';
        return relativePath(pageDir, target.targetPath) + anchor;
      },
      resolveAttachment: (src) => {
        const att = opts.attachmentSource(src, page);
        if (!att) return src.startsWith('http') ? undefined : '';
        if (!opts.includeAttachments) return '';
        const target = `_assets/${page.id}/${att.fileName}`;
        attachments.set(att.source, { source: att.source, target });
        return opts.assetBaseUrl
          ? `${opts.assetBaseUrl.replace(/\/$/, '')}/${target}`
          : relativePath(pageDir, target);
      }
    });
    page.markdown = serializeFrontmatter(
      { title: page.title, confluenceId: page.id, source: 'confluence' },
      markdown
    );
  }
  return Array.from(attachments.values());
}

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
