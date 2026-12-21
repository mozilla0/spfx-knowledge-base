import { SPHttpClient, type SPHttpClientResponse, type ISPHttpClientOptions } from '@microsoft/sp-http';
import type { IKbNode, IKbPage, IFrontmatter, ISearchHit } from '../../../shared/types';
import { parseFrontmatter, serializeFrontmatter } from '../../../shared/frontmatter';
import { basename, dirname, humanize, isIndexFile, joinPath } from '../../../shared/paths';
import DOMPurify from 'dompurify';

/**
 * Eigene Fehlertypen. SPFx kompiliert nach ES5, dort funktioniert instanceof bei
 * abgeleiteten Error-Klassen nur mit explizit gesetztem Prototyp – deshalb setPrototypeOf
 * und zusätzlich ein eindeutiger name.
 */
export class ConflictError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = 'ConflictError';
    Object.setPrototypeOf(this, ConflictError.prototype);
  }
}

export interface IKbVersion {
  /** SharePoint-Versions-ID (512 × Hauptversion + Nebenversion). */
  id: number;
  label: string;
  created: string;
  author: string;
  note?: string;
  isCurrent: boolean;
}

/** Interner Name der Spalte für Änderungsnotizen. */
export const NOTE_FIELD = 'KbChangeNote';
export class ExistsError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = 'ExistsError';
    Object.setPrototypeOf(this, ExistsError.prototype);
  }
}

export function isConflictError(e: unknown): boolean {
  return e instanceof ConflictError || (e as Error)?.name === 'ConflictError';
}

export function isExistsError(e: unknown): boolean {
  return e instanceof ExistsError || (e as Error)?.name === 'ExistsError';
}

interface IListRow {
  FileRef: string;
  FileLeafRef: string;
  FSObjType: string;
  Title?: string;
  Modified?: string;
  'Modified.'?: string;
  Editor?: { title: string }[];
}

const NOMETA = 'application/json;odata=nometadata';

function q(url: string): string {
  return encodeURIComponent(url.replace(/'/g, "''"));
}

/** Zugriff auf eine Dokumentbibliothek mit verschachtelten Markdown-Dateien – nur SharePoint-REST, keine Copilot-Lizenz nötig. */
export class KbService {
  private _folders = new Set<string>();
  private _noteField: Promise<boolean> | undefined;

  public constructor(
    private readonly _http: SPHttpClient,
    private readonly _webUrl: string,
    private readonly _listId: string,
    /** Serverrelativer URL des Bibliothek-Stammordners. */
    public readonly libraryUrl: string
  ) {}

  public static async create(http: SPHttpClient, webUrl: string, listId: string): Promise<KbService> {
    const res = await http.get(
      `${webUrl}/_api/web/lists(guid'${listId}')/RootFolder?$select=ServerRelativeUrl`,
      SPHttpClient.configurations.v1,
      { headers: { Accept: NOMETA } }
    );
    if (!res.ok) throw new Error(`Bibliothek nicht gefunden (${res.status})`);
    const json = (await res.json()) as { ServerRelativeUrl: string };
    return new KbService(http, webUrl, listId, json.ServerRelativeUrl);
  }

  public static async getLibraries(http: SPHttpClient, webUrl: string): Promise<{ id: string; title: string }[]> {
    const res = await http.get(
      `${webUrl}/_api/web/lists?$select=Id,Title&$filter=BaseTemplate eq 101 and Hidden eq false&$orderby=Title`,
      SPHttpClient.configurations.v1,
      { headers: { Accept: NOMETA } }
    );
    if (!res.ok) return [];
    const json = (await res.json()) as { value: { Id: string; Title: string }[] };
    return json.value.map((l) => ({ id: l.Id, title: l.Title }));
  }

  public get absoluteLibraryUrl(): string {
    return `${new URL(this._webUrl).origin}${this.libraryUrl}`;
  }

  public toServerUrl(path: string): string {
    return path ? `${this.libraryUrl}/${path}` : this.libraryUrl;
  }

  private async _check(res: SPHttpClientResponse): Promise<SPHttpClientResponse> {
    if (res.ok) return res;
    let message = `${res.status} ${res.statusText}`;
    try {
      const body = (await res.json()) as { 'odata.error'?: { message?: { value?: string } }; error?: { message?: string } };
      message = body['odata.error']?.message?.value ?? body.error?.message ?? message;
    } catch {
      // kein JSON
    }
    if (res.status === 412) throw new ConflictError(message);
    throw new Error(message);
  }

  private _post(url: string, body: string | ArrayBuffer | undefined, headers: Record<string, string> = {}): Promise<SPHttpClientResponse> {
    const options: ISPHttpClientOptions = {
      headers: { Accept: NOMETA, 'Content-Type': NOMETA, ...headers },
      body
    };
    return this._http.post(url, SPHttpClient.configurations.v1, options);
  }

  /** Darf der aktuelle Benutzer Seiten anlegen und bearbeiten? */
  public async canEdit(): Promise<boolean> {
    try {
      const res = await this._http.get(
        `${this._webUrl}/_api/web/lists(guid'${this._listId}')/EffectiveBasePermissions`,
        SPHttpClient.configurations.v1,
        { headers: { Accept: NOMETA } }
      );
      if (!res.ok) return false;
      const json = (await res.json()) as { High: string; Low: string };
      const low = Number(json.Low);
      // AddListItems = 0x2, EditListItems = 0x4
      return (low & 0x2) !== 0 && (low & 0x4) !== 0;
    } catch {
      return false;
    }
  }

  /** Lädt alle Ordner und .md-Dateien in einem Durchgang (RecursiveAll, mit Paging). */
  public async loadTree(): Promise<IKbNode> {
    const viewXml =
      "<View Scope='RecursiveAll'><Query><OrderBy><FieldRef Name='FileLeafRef'/></OrderBy></Query>" +
      "<ViewFields><FieldRef Name='FileRef'/><FieldRef Name='FileLeafRef'/><FieldRef Name='FSObjType'/>" +
      "<FieldRef Name='Title'/><FieldRef Name='Modified'/><FieldRef Name='Editor'/></ViewFields>" +
      "<RowLimit Paged='TRUE'>5000</RowLimit></View>";
    const rows: IListRow[] = [];
    let next = '';
    do {
      const res = await this._check(
        await this._post(
          `${this._webUrl}/_api/web/lists(guid'${this._listId}')/RenderListDataAsStream${next}`,
          JSON.stringify({ parameters: { RenderOptions: 2, ViewXml: viewXml, DatesInUtc: true } })
        )
      );
      const json = (await res.json()) as { Row: IListRow[]; NextHref?: string };
      rows.push(...json.Row);
      next = json.NextHref ?? '';
    } while (next);
    return this._buildTree(rows);
  }

  private _buildTree(rows: IListRow[]): IKbNode {
    const root: IKbNode = { path: '', name: '', title: '', isFolder: true, serverRelativeUrl: this.libraryUrl, children: [] };
    const folders = new Map<string, IKbNode>([['', root]]);
    const prefix = `${this.libraryUrl}/`;
    const hidden = (rel: string): boolean => rel.split('/').some((s) => s.startsWith('_') || s.startsWith('.') || s === 'Forms');

    const ensureFolder = (rel: string): IKbNode => {
      const existing = folders.get(rel);
      if (existing) return existing;
      const parent = ensureFolder(dirname(rel));
      const node: IKbNode = {
        path: rel,
        name: basename(rel),
        title: humanize(basename(rel)),
        isFolder: true,
        serverRelativeUrl: `${prefix}${rel}`,
        children: []
      };
      parent.children.push(node);
      folders.set(rel, node);
      return node;
    };

    for (const r of rows) {
      if (!r.FileRef.startsWith(prefix)) continue;
      const rel = r.FileRef.slice(prefix.length);
      if (hidden(rel)) continue;
      if (r.FSObjType === '1') {
        ensureFolder(rel);
        continue;
      }
      if (!/\.md$/i.test(r.FileLeafRef)) continue;
      const parent = ensureFolder(dirname(rel));
      const title = r.Title?.trim() || humanize(r.FileLeafRef);
      const modified = r['Modified.'] ?? r.Modified;
      const editor = r.Editor?.[0]?.title;
      if (isIndexFile(r.FileLeafRef)) {
        // index.md bzw. README.md gehört zum Ordner
        if (!parent.pagePath || r.FileLeafRef.toLowerCase() === 'index.md') {
          parent.pagePath = rel;
          if (r.Title?.trim()) parent.title = r.Title.trim();
          parent.modified = modified;
          parent.editor = editor;
        }
        continue;
      }
      parent.children.push({
        path: rel,
        name: r.FileLeafRef,
        title,
        isFolder: false,
        serverRelativeUrl: r.FileRef,
        modified,
        editor,
        children: []
      });
    }

    const sort = (n: IKbNode): void => {
      n.children.sort((a, b) => a.title.localeCompare(b.title, 'de-CH', { numeric: true, sensitivity: 'base' }));
      n.children.forEach(sort);
    };
    sort(root);
    return root;
  }

  public async readPage(path: string): Promise<IKbPage> {
    const url = this.toServerUrl(path);
    const file = `${this._webUrl}/_api/web/GetFileByServerRelativePath(decodedurl='${q(url)}')`;
    // Inhalt und ETag getrennt laden: /$value liefert den ETag-Header nicht zuverlässig.
    const [contentRes, propsRes] = await Promise.all([
      this._http.get(`${file}/$value`, SPHttpClient.configurations.v1, { headers: { Accept: 'text/plain' } }),
      this._http.get(`${file}?$select=ETag`, SPHttpClient.configurations.v1, { headers: { Accept: NOMETA } })
    ]);
    await this._check(contentRes);
    await this._check(propsRes);
    const text = await contentRes.text();
    const etag = ((await propsRes.json()) as { ETag?: string }).ETag ?? contentRes.headers.get('ETag') ?? '';
    if (!etag) throw new Error('ETag der Seite konnte nicht gelesen werden.');
    const { data, body } = parseFrontmatter(text);
    return { path, serverRelativeUrl: url, frontmatter: data, body, etag };
  }

  /** Legt Ordner (rekursiv) an, falls sie fehlen. */
  public async ensureFolder(path: string): Promise<void> {
    if (!path || this._folders.has(path)) return;
    await this.ensureFolder(dirname(path));
    const url = this.toServerUrl(path);
    const res = await this._http.get(
      `${this._webUrl}/_api/web/GetFolderByServerRelativePath(decodedurl='${q(url)}')?$select=Exists`,
      SPHttpClient.configurations.v1,
      { headers: { Accept: NOMETA } }
    );
    const exists = res.ok && ((await res.json()) as { Exists: boolean }).Exists;
    if (!exists) {
      await this._check(
        await this._post(`${this._webUrl}/_api/web/folders/AddUsingPath(decodedurl='${q(url)}',overwrite=false)`, undefined)
      );
    }
    this._folders.add(path);
  }

  public async fileExists(path: string): Promise<boolean> {
    const res = await this._http.get(
      `${this._webUrl}/_api/web/GetFileByServerRelativePath(decodedurl='${q(this.toServerUrl(path))}')?$select=Exists`,
      SPHttpClient.configurations.v1,
      { headers: { Accept: NOMETA } }
    );
    if (!res.ok) return false;
    return ((await res.json()) as { Exists: boolean }).Exists;
  }

  /** Lädt eine Datei hoch (neu oder überschreiben). */
  public async upload(path: string, content: string | ArrayBuffer, overwrite: boolean): Promise<void> {
    await this.ensureFolder(dirname(path));
    const folder = this.toServerUrl(dirname(path));
    await this._check(
      await this._post(
        `${this._webUrl}/_api/web/GetFolderByServerRelativePath(decodedurl='${q(folder)}')/Files/AddUsingPath(decodedurl='${q(basename(path))}',overwrite=${overwrite})`,
        content,
        { 'Content-Type': 'application/octet-stream' }
      )
    );
  }

  /**
   * Setzt Titel und Änderungsnotiz auf der gerade entstandenen Version.
   * bNewDocumentUpdate: true schreibt ohne zusätzliche Version.
   */
  private async _setFields(path: string, title: string | undefined, note: string | undefined): Promise<void> {
    const formValues: { FieldName: string; FieldValue: string }[] = [];
    if (title) formValues.push({ FieldName: 'Title', FieldValue: title });
    if (note !== undefined && (await this.ensureNoteField())) {
      formValues.push({ FieldName: NOTE_FIELD, FieldValue: note });
    }
    if (formValues.length === 0) return;
    const res = await this._check(
      await this._post(
        `${this._webUrl}/_api/web/GetFileByServerRelativePath(decodedurl='${q(this.toServerUrl(path))}')/ListItemAllFields/ValidateUpdateListItem`,
        JSON.stringify({ formValues, bNewDocumentUpdate: true })
      )
    );
    const json = (await res.json()) as { value?: { FieldName: string; HasException: boolean; ErrorMessage?: string }[] };
    const failed = (json.value ?? []).filter((v) => v.HasException);
    if (failed.length) throw new Error(failed.map((f) => `${f.FieldName}: ${f.ErrorMessage ?? ''}`).join('; '));
  }

  /**
   * Stellt sicher, dass die Spalte für Änderungsnotizen existiert.
   * Fehlt sie und darf der Benutzer keine Spalten anlegen, wird ohne Notiz gespeichert.
   */
  public ensureNoteField(): Promise<boolean> {
    if (!this._noteField) {
      this._noteField = (async () => {
        const list = `${this._webUrl}/_api/web/lists(guid'${this._listId}')`;
        const res = await this._http.get(
          `${list}/fields/getbyinternalnameortitle('${NOTE_FIELD}')?$select=InternalName`,
          SPHttpClient.configurations.v1,
          { headers: { Accept: NOMETA } }
        );
        if (res.ok) return true;
        const schema =
          `<Field Type="Note" Name="${NOTE_FIELD}" StaticName="${NOTE_FIELD}" DisplayName="Änderungsnotiz" ` +
          `NumLines="3" RichText="FALSE" UnlimitedLengthInDocumentLibrary="FALSE" />`;
        const created = await this._post(
          `${list}/fields/CreateFieldAsXml`,
          JSON.stringify({ parameters: { SchemaXml: schema, Options: 8 } })
        );
        return created.ok;
      })().catch(() => false);
    }
    return this._noteField;
  }

  /** Alle Versionen einer Seite, neueste zuerst. */
  public async getVersions(path: string): Promise<IKbVersion[]> {
    const res = await this._check(
      await this._http.get(
        `${this._webUrl}/_api/web/GetFileByServerRelativePath(decodedurl='${q(this.toServerUrl(path))}')/ListItemAllFields/versions`,
        SPHttpClient.configurations.v1,
        { headers: { Accept: NOMETA } }
      )
    );
    const json = (await res.json()) as {
      value: (Record<string, unknown> & {
        VersionId: number;
        VersionLabel: string;
        IsCurrentVersion: boolean;
        Created: string;
        Editor?: { LookupValue?: string };
      })[];
    };
    return json.value
      .map((v) => ({
        id: v.VersionId,
        label: v.VersionLabel,
        created: v.Created,
        author: v.Editor?.LookupValue ?? '',
        note: typeof v[NOTE_FIELD] === 'string' ? (v[NOTE_FIELD] as string) : undefined,
        isCurrent: v.IsCurrentVersion
      }))
      .sort((a, b) => b.id - a.id);
  }

  /** Rohinhalt (inkl. Frontmatter) einer Version. */
  public async readVersionText(path: string, version: IKbVersion): Promise<string> {
    const file = `${this._webUrl}/_api/web/GetFileByServerRelativePath(decodedurl='${q(this.toServerUrl(path))}')`;
    const url = version.isCurrent ? `${file}/$value` : `${file}/versions(${version.id})/$value`;
    const res = await this._check(
      await this._http.get(url, SPHttpClient.configurations.v1, { headers: { Accept: 'text/plain' } })
    );
    return res.text();
  }

  /** Stellt eine ältere Version wieder her (erzeugt eine neue Version mit diesem Inhalt). */
  public async restoreVersion(path: string, label: string, note: string): Promise<void> {
    await this._check(
      await this._post(
        `${this._webUrl}/_api/web/GetFileByServerRelativePath(decodedurl='${q(this.toServerUrl(path))}')/versions/restoreByLabel(versionlabel='${q(label)}')`,
        undefined
      )
    );
    try {
      await this._setFields(path, undefined, note);
    } catch {
      // Notiz ist optional
    }
  }

  /**
   * Speichert eine Seite. Mit etag: Aktualisierung mit Konfliktprüfung (412 → ConflictError).
   * Ohne etag: neue Datei; existiert sie bereits → ExistsError.
   */
  public async savePage(path: string, frontmatter: IFrontmatter, body: string, etag?: string, note?: string): Promise<void> {
    const content = serializeFrontmatter(frontmatter, body);
    if (etag) {
      await this._check(
        await this._post(
          `${this._webUrl}/_api/web/GetFileByServerRelativePath(decodedurl='${q(this.toServerUrl(path))}')/$value`,
          content,
          { 'X-HTTP-Method': 'PUT', 'IF-MATCH': etag, 'Content-Type': 'text/plain' }
        )
      );
    } else {
      if (await this.fileExists(path)) throw new ExistsError(path);
      await this.upload(path, content, false);
    }
    await this._setFields(path, frontmatter.title, note ?? '');
  }

  /** Importiert eine Markdown-Seite (z. B. aus Confluence). Gibt false zurück, wenn übersprungen. */
  public async importPage(path: string, content: string, title: string, overwrite: boolean, note = 'Import aus Confluence'): Promise<boolean> {
    if (!overwrite && (await this.fileExists(path))) return false;
    await this.upload(path, content, true);
    await this._setFields(path, title, note);
    return true;
  }

  /** Volltextsuche über die SharePoint-Suche, eingeschränkt auf die Bibliothek und .md-Dateien. */
  public async search(query: string): Promise<ISearchHit[]> {
    const text = `${query} path:"${this.absoluteLibraryUrl}" fileextension:md`;
    const url =
      `${this._webUrl}/_api/search/query?querytext='${q(text)}'` +
      `&selectproperties='Title,Path,HitHighlightedSummary,LastModifiedTime,FileName'&rowlimit=50&trimduplicates=false`;
    const res = await this._check(
      await this._http.get(url, SPHttpClient.configurations.v1, { headers: { Accept: NOMETA } })
    );
    const json = (await res.json()) as {
      PrimaryQueryResult?: { RelevantResults?: { Table?: { Rows?: { Cells: { Key: string; Value: string | null }[] }[] } } };
    };
    const rows = json.PrimaryQueryResult?.RelevantResults?.Table?.Rows ?? [];
    const prefix = `${this.absoluteLibraryUrl}/`;
    const hits: ISearchHit[] = [];
    for (const row of rows) {
      const cell = (k: string): string => row.Cells.find((c) => c.Key === k)?.Value ?? '';
      const full = decodeURI(cell('Path'));
      if (!full.startsWith(prefix)) continue;
      const path = full.slice(prefix.length);
      const summary = cell('HitHighlightedSummary')
        .replace(/<c0>/g, '<mark>')
        .replace(/<\/c0>/g, '</mark>')
        .replace(/<ddd\/>/g, ' … ');
      hits.push({
        path,
        title: cell('Title') || humanize(basename(path)),
        summaryHtml: DOMPurify.sanitize(summary, { ALLOWED_TAGS: ['mark'] }),
        modified: cell('LastModifiedTime') || undefined
      });
    }
    return hits;
  }
}

export function pagePathForNew(parentDir: string, slug: string): string {
  return joinPath(parentDir, `${slug}.md`);
}
