import { SPHttpClient, type SPHttpClientResponse, type ISPHttpClientOptions } from '@microsoft/sp-http';
import type { IKbNode, IKbPage, IFrontmatter, ISearchHit, IRecentDoc, IAccessInfo, IAccessEntry, IPeopleResult, AccessRole } from '../../../shared/types';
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
  Editor?: { title: string; email?: string; id?: string }[];
  _DisplayName?: string;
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
      "<FieldRef Name='Title'/><FieldRef Name='Modified'/><FieldRef Name='Editor'/><FieldRef Name='_DisplayName'/></ViewFields>" +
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
      const label = r._DisplayName?.trim() || undefined;
      if (isIndexFile(r.FileLeafRef)) {
        // index.md bzw. README.md gehört zum Ordner
        if (!parent.pagePath || r.FileLeafRef.toLowerCase() === 'index.md') {
          parent.pagePath = rel;
          if (r.Title?.trim()) parent.title = r.Title.trim();
          parent.modified = modified;
          parent.editor = editor;
          parent.label = label;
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
        label,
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

  // ---------------------------------------------------------------------------
  // Umbenennen, Verschieben, Löschen
  // ---------------------------------------------------------------------------

  private _abs(path: string): string {
    return `${new URL(this._webUrl).origin}${this.toServerUrl(path)}`;
  }

  public async folderExists(path: string): Promise<boolean> {
    const res = await this._http.get(
      `${this._webUrl}/_api/web/GetFolderByServerRelativePath(decodedurl='${q(this.toServerUrl(path))}')?$select=Exists`,
      SPHttpClient.configurations.v1,
      { headers: { Accept: NOMETA } }
    );
    if (!res.ok) return false;
    return ((await res.json()) as { Exists: boolean }).Exists;
  }

  /** Verschiebt bzw. benennt eine Datei um (innerhalb der Website, Versionsverlauf bleibt erhalten). */
  public async moveFile(from: string, to: string): Promise<void> {
    if (from === to) return;
    if (await this.fileExists(to)) throw new ExistsError(to);
    await this.ensureFolder(dirname(to));
    await this._move('MoveFileByPath', from, to);
  }

  /** Verschiebt bzw. benennt einen Ordner samt Inhalt um. */
  public async moveFolder(from: string, to: string): Promise<void> {
    if (from === to) return;
    if (!(await this.folderExists(from))) throw new Error(`Ordner «${from}» nicht gefunden.`);
    if (await this.folderExists(to)) throw new ExistsError(to);
    await this.ensureFolder(dirname(to));
    await this._move('MoveFolderByPath', from, to);
    this._folders.clear();
  }

  private async _move(method: 'MoveFileByPath' | 'MoveFolderByPath', from: string, to: string): Promise<void> {
    await this._check(
      await this._post(
        `${this._webUrl}/_api/SP.MoveCopyUtil.${method}()`,
        JSON.stringify({
          srcPath: { DecodedUrl: this._abs(from) },
          destPath: { DecodedUrl: this._abs(to) },
          options: { KeepBoth: false, ResetAuthorAndCreatedOnCopy: false, ShouldBypassSharedLocks: true }
        })
      )
    );
  }

  /** Verschiebt eine Datei in den Papierkorb der Website. */
  public async recycleFile(path: string): Promise<void> {
    await this._check(
      await this._post(`${this._webUrl}/_api/web/GetFileByServerRelativePath(decodedurl='${q(this.toServerUrl(path))}')/recycle()`, undefined)
    );
  }

  /** Verschiebt einen Ordner samt Inhalt in den Papierkorb der Website. */
  public async recycleFolder(path: string): Promise<void> {
    await this._check(
      await this._post(`${this._webUrl}/_api/web/GetFolderByServerRelativePath(decodedurl='${q(this.toServerUrl(path))}')/recycle()`, undefined)
    );
    this._folders.clear();
  }

  /** Liest den unveränderten Dateiinhalt samt ETag. */
  public async readText(path: string): Promise<{ text: string; etag: string }> {
    const file = `${this._webUrl}/_api/web/GetFileByServerRelativePath(decodedurl='${q(this.toServerUrl(path))}')`;
    const [contentRes, propsRes] = await Promise.all([
      this._http.get(`${file}/$value`, SPHttpClient.configurations.v1, { headers: { Accept: 'text/plain' } }),
      this._http.get(`${file}?$select=ETag`, SPHttpClient.configurations.v1, { headers: { Accept: NOMETA } })
    ]);
    await this._check(contentRes);
    await this._check(propsRes);
    return { text: await contentRes.text(), etag: ((await propsRes.json()) as { ETag?: string }).ETag ?? '' };
  }

  /** Schreibt den Dateiinhalt unverändert zurück (mit Konfliktprüfung) und setzt eine Änderungsnotiz. */
  public async writeText(path: string, text: string, etag: string, note: string): Promise<void> {
    await this._check(
      await this._post(
        `${this._webUrl}/_api/web/GetFileByServerRelativePath(decodedurl='${q(this.toServerUrl(path))}')/$value`,
        text,
        { 'X-HTTP-Method': 'PUT', 'IF-MATCH': etag || '*', 'Content-Type': 'text/plain' }
      )
    );
    try {
      await this._setFields(path, undefined, note);
    } catch {
      // Notiz ist optional
    }
  }

  /** Setzt die Spalte «Titel» (z. B. nach dem Umbenennen). */
  public setTitle(path: string, title: string, note: string): Promise<void> {
    return this._setFields(path, title, note);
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
    // Die Such-API antwortet auf den von SPFx gesetzten Header «OData-Version: 4.0» mit «Unbekannter Fehler», daher 3.0
    const res = await this._check(
      await this._http.get(url, SPHttpClient.configurations.v1, { headers: { Accept: NOMETA, 'odata-version': '3.0' } })
    );
    const json = (await res.json()) as {
      PrimaryQueryResult?: { RelevantResults?: { Table?: { Rows?: { Cells: { Key: string; Value: string | null }[] }[] } } };
    };
    const rows = json.PrimaryQueryResult?.RelevantResults?.Table?.Rows ?? [];
    const prefix = `${this.absoluteLibraryUrl}/`;
    const hits: ISearchHit[] = [];
    for (const row of rows) {
      const cell = (k: string): string => row.Cells.find((c) => c.Key === k)?.Value ?? '';
      let full = cell('Path');
      try {
        full = decodeURI(full);
      } catch {
        // Pfad bleibt unverändert
      }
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

  // ---------------------------------------------------------------------------
  // Zuletzt geändert
  // ---------------------------------------------------------------------------

  /** Zuletzt geänderte Markdown-Seiten, neueste zuerst (sicherheitsgefiltert durch SharePoint). */
  public async getRecent(limit: number): Promise<IRecentDoc[]> {
    const viewXml =
      "<View Scope='RecursiveAll'><Query><Where><And>" +
      "<Eq><FieldRef Name='FSObjType'/><Value Type='Integer'>0</Value></Eq>" +
      "<Eq><FieldRef Name='File_x0020_Type'/><Value Type='Text'>md</Value></Eq>" +
      "</And></Where><OrderBy><FieldRef Name='Modified' Ascending='FALSE'/></OrderBy></Query>" +
      "<ViewFields><FieldRef Name='FileRef'/><FieldRef Name='FileLeafRef'/><FieldRef Name='Title'/>" +
      "<FieldRef Name='Modified'/><FieldRef Name='Editor'/><FieldRef Name='_DisplayName'/></ViewFields>" +
      `<RowLimit>${Math.min(Math.max(limit * 2, 20), 500)}</RowLimit></View>`;
    const res = await this._check(
      await this._post(
        `${this._webUrl}/_api/web/lists(guid'${this._listId}')/RenderListDataAsStream`,
        JSON.stringify({ parameters: { RenderOptions: 2, ViewXml: viewXml, DatesInUtc: true } })
      )
    );
    const json = (await res.json()) as { Row: IListRow[] };
    const prefix = `${this.libraryUrl}/`;
    const out: IRecentDoc[] = [];
    for (const r of json.Row) {
      if (!r.FileRef.startsWith(prefix)) continue;
      const path = r.FileRef.slice(prefix.length);
      if (path.split('/').some((seg) => seg.startsWith('_') || seg.startsWith('.'))) continue;
      out.push({
        path,
        title: r.Title?.trim() || humanize(r.FileLeafRef),
        modified: r['Modified.'] ?? r.Modified ?? '',
        editorName: r.Editor?.[0]?.title ?? '',
        editorEmail: (r.Editor?.[0]?.email ?? '').toLowerCase(),
        label: r._DisplayName?.trim() || undefined
      });
      if (out.length >= limit) break;
    }
    return out;
  }

  // ---------------------------------------------------------------------------
  // Personen folgen (SharePoint Social Following, gespeichert im Benutzerprofil)
  // ---------------------------------------------------------------------------

  private static _accountName(email: string): string {
    return `i:0#.f|membership|${email.toLowerCase()}`;
  }

  /** E-Mail-Adressen der Personen, denen der aktuelle Benutzer folgt. */
  public async getFollowedPeople(): Promise<string[]> {
    const res = await this._check(
      await this._http.get(`${this._webUrl}/_api/social.following/my/followed(types=1)`, SPHttpClient.configurations.v1, {
        headers: { Accept: NOMETA }
      })
    );
    const json = (await res.json()) as { value?: { EmailAddress?: string; AccountName?: string }[] };
    return (json.value ?? [])
      .map((a) => (a.EmailAddress || (a.AccountName ?? '').split('|').pop() || '').toLowerCase())
      .filter((e) => !!e);
  }

  public async setFollowing(email: string, follow: boolean): Promise<void> {
    const action = follow ? 'follow' : 'stopfollowing';
    const verbose = 'application/json;odata=verbose';
    await this._check(
      await this._post(
        `${this._webUrl}/_api/social.following/${action}`,
        JSON.stringify({
          actor: { __metadata: { type: 'SP.Social.SocialActorInfo' }, ActorType: 0, AccountName: KbService._accountName(email) }
        }),
        { Accept: verbose, 'Content-Type': verbose }
      )
    );
  }

  // ---------------------------------------------------------------------------
  // Zugriff (eigene Berechtigungen für Seite oder Bereich)
  // ---------------------------------------------------------------------------

  private _itemUrl(path: string, isFolder: boolean): string {
    const url = q(this.toServerUrl(path));
    return isFolder
      ? `${this._webUrl}/_api/web/GetFolderByServerRelativePath(decodedurl='${url}')/ListItemAllFields`
      : `${this._webUrl}/_api/web/GetFileByServerRelativePath(decodedurl='${url}')/ListItemAllFields`;
  }

  private async _getJson<T>(url: string): Promise<T> {
    const res = await this._check(await this._http.get(url, SPHttpClient.configurations.v1, { headers: { Accept: NOMETA } }));
    return (await res.json()) as T;
  }

  /**
   * Ermittelt, ob die Seite einen eingeschränkten Lesekreis hat – auf der Seite selbst
   * oder geerbt von einem übergeordneten Bereich.
   */
  public async getAccess(pagePath: string): Promise<IAccessInfo> {
    const candidates: { kind: 'page' | 'folder'; path: string }[] = [{ kind: 'page', path: pagePath }];
    let dir = dirname(pagePath);
    while (dir) {
      candidates.push({ kind: 'folder', path: dir });
      dir = dirname(dir);
    }
    let scope: IAccessInfo['scope'];
    for (const c of candidates) {
      try {
        const item = await this._getJson<{ HasUniqueRoleAssignments?: boolean }>(
          `${this._itemUrl(c.path, c.kind === 'folder')}?$select=HasUniqueRoleAssignments`
        );
        if (item.HasUniqueRoleAssignments) {
          scope = c;
          break;
        }
      } catch {
        // Ordner ohne Listenelement oder keine Leseberechtigung: weiter nach oben
      }
    }
    let canManage = false;
    try {
      const perm = await this._getJson<{ High: string; Low: string }>(`${this._itemUrl(pagePath, false)}/EffectiveBasePermissions`);
      canManage = (Number(perm.Low) & 0x2000000) !== 0; // ManagePermissions
    } catch {
      canManage = false;
    }
    let entries: IAccessEntry[] | undefined;
    if (scope && canManage) {
      entries = await this.getAccessEntries(scope.path, scope.kind === 'folder').catch(() => undefined);
    }
    return { restricted: !!scope, scope, canManage, entries };
  }

  public async getAccessEntries(path: string, isFolder: boolean): Promise<IAccessEntry[]> {
    const json = await this._getJson<{
      value: {
        PrincipalId: number;
        Member: { Title: string; LoginName: string; PrincipalType: number };
        RoleDefinitionBindings: { RoleTypeKind: number; Name: string }[];
      }[];
    }>(
      `${this._itemUrl(path, isFolder)}/RoleAssignments?$expand=Member,RoleDefinitionBindings` +
        '&$select=PrincipalId,Member/Title,Member/LoginName,Member/PrincipalType,RoleDefinitionBindings/RoleTypeKind,RoleDefinitionBindings/Name'
    );
    return json.value
      .filter((a) => !(a.RoleDefinitionBindings.length === 1 && a.RoleDefinitionBindings[0].RoleTypeKind === 1)) // nur «Beschränkter Zugriff»
      .map((a) => ({
        principalId: a.PrincipalId,
        key: a.Member.LoginName,
        title: a.Member.Title,
        isGroup: a.Member.PrincipalType !== 1,
        role: (a.RoleDefinitionBindings.some((r) => r.RoleTypeKind >= 3) ? 'edit' : 'read') as AccessRole
      }));
  }

  /** Personen und Gruppen suchen (SharePoint-Personenauswahl). */
  public async searchPeople(query: string): Promise<IPeopleResult[]> {
    const res = await this._check(
      await this._post(
        `${this._webUrl}/_api/SP.UI.ApplicationPages.ClientPeoplePickerWebServiceInterface.clientPeoplePickerSearchUser`,
        JSON.stringify({
          queryParams: {
            QueryString: query,
            MaximumEntitySuggestions: 8,
            AllowEmailAddresses: false,
            AllowMultipleEntities: false,
            AllUrlZones: false,
            PrincipalSource: 15,
            PrincipalType: 15
          }
        })
      )
    );
    const json = (await res.json()) as { value: string };
    const list = JSON.parse(json.value) as {
      Key: string;
      DisplayText: string;
      Description?: string;
      EntityType?: string;
      EntityData?: { Email?: string; SPGroupID?: string; PrincipalType?: string };
    }[];
    return list.map((e) => ({
      key: e.Key,
      title: e.DisplayText,
      description: e.EntityData?.Email || e.Description || '',
      isGroup: e.EntityType !== 'User',
      spGroupId: e.EntityData?.SPGroupID ? Number(e.EntityData.SPGroupID) : undefined
    }));
  }

  private async _ensurePrincipal(entry: IAccessEntry, spGroupId?: number): Promise<number> {
    if (entry.principalId) return entry.principalId;
    if (spGroupId) return spGroupId;
    const res = await this._check(
      await this._post(`${this._webUrl}/_api/web/ensureuser`, JSON.stringify({ logonName: entry.key }))
    );
    return ((await res.json()) as { Id: number }).Id;
  }

  private async _roleDefId(type: number): Promise<number> {
    return (await this._getJson<{ Id: number }>(`${this._webUrl}/_api/web/RoleDefinitions/GetByType(${type})?$select=Id`)).Id;
  }

  /** Lesekreis wieder auf «alle mit Zugriff auf die Bibliothek» setzen. */
  public async resetAccess(path: string, isFolder: boolean): Promise<void> {
    await this._check(await this._post(`${this._itemUrl(path, isFolder)}/ResetRoleInheritance`, undefined));
  }

  /**
   * Eingeschränkten Lesekreis setzen. Zuerst werden die bestehenden Berechtigungen kopiert,
   * damit der aktuelle Benutzer während der Änderung Zugriff behält; danach werden alle
   * Einträge ausser Websitebesitzern, dem aktuellen Benutzer und dem neuen Lesekreis entfernt.
   */
  public async setRestrictedAccess(
    path: string,
    isFolder: boolean,
    entries: (IAccessEntry & { spGroupId?: number })[]
  ): Promise<void> {
    const item = this._itemUrl(path, isFolder);
    await this._check(await this._post(`${item}/BreakRoleInheritance(copyRoleAssignments=true,clearSubscopes=true)`, undefined));

    const [owners, me, fullId, editId, readId] = await Promise.all([
      this._getJson<{ Id: number }>(`${this._webUrl}/_api/web/AssociatedOwnerGroup?$select=Id`).catch(() => ({ Id: 0 })),
      this._getJson<{ Id: number }>(`${this._webUrl}/_api/web/currentuser?$select=Id`),
      this._roleDefId(5),
      this._roleDefId(3),
      this._roleDefId(2)
    ]);

    const keep = new Map<number, number>(); // principalId → roleDefId
    if (owners.Id) keep.set(owners.Id, fullId);
    keep.set(me.Id, editId);
    for (const e of entries) {
      const id = await this._ensurePrincipal(e, e.spGroupId);
      if (!keep.has(id)) keep.set(id, e.role === 'edit' ? editId : readId);
    }

    // Bestehende Zuweisungen lesen und alles entfernen, was nicht bleiben soll
    const current = await this._getJson<{ value: { PrincipalId: number }[] }>(`${item}/RoleAssignments?$select=PrincipalId`);
    for (const a of current.value) {
      if (!keep.has(a.PrincipalId)) {
        await this._check(await this._post(`${item}/RoleAssignments/GetByPrincipalId(${a.PrincipalId})/DeleteObject()`, undefined));
      }
    }
    // Gewünschte Rollen setzen. Besitzer und den aktuellen Benutzer nie entfernen,
    // damit niemand sich selbst aussperrt; Einträge des Lesekreises werden ersetzt.
    const protectedIds = new Set<number>([owners.Id, me.Id]);
    for (const [principalId, roleId] of Array.from(keep.entries())) {
      const existing = current.value.some((a) => a.PrincipalId === principalId);
      if (existing && protectedIds.has(principalId)) continue;
      if (existing) {
        await this._check(await this._post(`${item}/RoleAssignments/GetByPrincipalId(${principalId})/DeleteObject()`, undefined));
      }
      await this._check(
        await this._post(`${item}/RoleAssignments/AddRoleAssignment(principalid=${principalId},roledefid=${roleId})`, undefined)
      );
    }
  }
}

export function pagePathForNew(parentDir: string, slug: string): string {
  return joinPath(parentDir, `${slug}.md`);
}
