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
  /** Purview-Vertraulichkeitsbezeichnung (Anzeigename), falls gesetzt. */
  label?: string;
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

export interface IRecentDoc {
  path: string;
  title: string;
  modified: string;
  editorName: string;
  editorEmail: string;
  label?: string;
}

export type AccessRole = 'read' | 'edit';

export interface IAccessEntry {
  /** SharePoint-Principal-ID (nach ensureUser) oder 0, solange noch nicht aufgelöst. */
  principalId: number;
  /** Anmeldename bzw. Schlüssel aus der Personenauswahl. */
  key: string;
  title: string;
  isGroup: boolean;
  role: AccessRole;
}

export interface IAccessInfo {
  /** true = eingeschränkter Lesekreis (eigene Berechtigungen). */
  restricted: boolean;
  /** Wo die eigenen Berechtigungen gesetzt sind: auf der Seite oder auf einem Bereich (Ordnerpfad). */
  scope?: { kind: 'page' | 'folder'; path: string };
  /** Darf der aktuelle Benutzer den Zugriff verwalten? */
  canManage: boolean;
  /** Personen/Gruppen mit Zugriff (nur wenn lesbar). */
  entries?: IAccessEntry[];
}

export interface IPeopleResult {
  key: string;
  title: string;
  description: string;
  isGroup: boolean;
  spGroupId?: number;
}
