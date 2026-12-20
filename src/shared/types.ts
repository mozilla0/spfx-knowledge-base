/**
 * Gemeinsame Typen der Wissensdatenbank.
 * Pfade sind immer relativ zum Stammordner der Bibliothek und nutzen "/".
 */

export interface IFrontmatter {
  title?: string;
  order?: number;
  tags?: string[];
  owner?: string;
  reviewBy?: string;
  confluenceId?: string;
  source?: string;
  [key: string]: unknown;
}

export interface IKbNode {
  /** Relativer Pfad, z. B. "m365/exchange/index.md" (Datei) oder "m365/exchange" (Ordner). */
  path: string;
  /** Datei- oder Ordnername. */
  name: string;
  title: string;
  isFolder: boolean;
  serverRelativeUrl: string;
  modified?: string;
  editor?: string;
  children: IKbNode[];
  /** Bei Ordnern: Pfad der zugehörigen index.md bzw. README.md, falls vorhanden. */
  pagePath?: string;
}

export interface IKbPage {
  path: string;
  serverRelativeUrl: string;
  frontmatter: IFrontmatter;
  body: string;
  etag: string;
}

export interface IHeading {
  id: string;
  text: string;
  level: number;
}

export interface ISearchHit {
  path: string;
  title: string;
  summaryHtml: string;
  modified?: string;
}
