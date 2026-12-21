import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { IKbNode } from '../../src/shared/types';
import { buildIndex } from '../../src/shared/kbIndex';
import { applyPageChange, deletePage, findBacklinks, type IPageOpsService } from '../../src/webparts/knowledgeBase/services/pageOps';
import { basename, dirname, humanize, isIndexFile } from '../../src/shared/paths';

/** SharePoint-Bibliothek im Speicher: Pfad → Inhalt. */
class FakeLibrary implements IPageOpsService {
  public readonly libraryUrl = '/sites/kb/Freigegebene Dokumente';
  public files = new Map<string, string>();
  public titles = new Map<string, string>();
  public recycled: string[] = [];
  public constructor(files: Record<string, string>) {
    for (const [k, v] of Object.entries(files)) this.files.set(k, v);
  }
  public async moveFile(from: string, to: string): Promise<void> {
    const t = this.files.get(from);
    if (t === undefined) throw new Error(`fehlt: ${from}`);
    this.files.delete(from);
    this.files.set(to, t);
  }
  public async moveFolder(from: string, to: string): Promise<void> {
    for (const [k, v] of [...this.files]) {
      if (k.startsWith(`${from}/`)) {
        this.files.delete(k);
        this.files.set(to + k.slice(from.length), v);
      }
    }
  }
  public async readText(path: string): Promise<{ text: string; etag: string }> {
    const t = this.files.get(path);
    if (t === undefined) throw new Error(`fehlt: ${path}`);
    return { text: t, etag: '"1"' };
  }
  public async writeText(path: string, text: string): Promise<void> {
    this.files.set(path, text);
  }
  public async setTitle(path: string, title: string): Promise<void> {
    this.titles.set(path, title);
  }
  public async recycleFile(path: string): Promise<void> {
    this.files.delete(path);
    this.recycled.push(path);
  }
  public async recycleFolder(path: string): Promise<void> {
    for (const k of [...this.files.keys()]) if (k.startsWith(`${path}/`)) this.files.delete(k);
    this.recycled.push(path);
  }
  /** Baum wie loadTree() ihn liefert (vereinfacht). */
  public tree(): IKbNode {
    const root: IKbNode = { path: '', name: '', title: '', isFolder: true, serverRelativeUrl: '', children: [] };
    const folders = new Map<string, IKbNode>([['', root]]);
    const ensure = (p: string): IKbNode => {
      const f = folders.get(p);
      if (f) return f;
      const parent = ensure(dirname(p));
      const n: IKbNode = { path: p, name: basename(p), title: humanize(basename(p)), isFolder: true, serverRelativeUrl: '', children: [] };
      parent.children.push(n);
      folders.set(p, n);
      return n;
    };
    for (const [p, text] of this.files) {
      if (!p.endsWith('.md')) continue;
      const parent = ensure(dirname(p));
      const title = /^title: (.+)$/m.exec(text)?.[1] ?? humanize(basename(p));
      if (isIndexFile(basename(p))) {
        parent.pagePath = p;
        parent.title = title;
      } else {
        parent.children.push({ path: p, name: basename(p), title, isFolder: false, serverRelativeUrl: '', children: [] });
      }
    }
    return root;
  }
}

const sample = (): FakeLibrary =>
  new FakeLibrary({
    'index.md': '---\ntitle: Start\n---\n\n- [Exchange](m365/exchange/index.md)\n- [[Postfachberechtigungen]]\n- [Teams](m365/teams.md)\n',
    'm365/index.md': '---\ntitle: M365\n---\n\nSiehe [Teams](teams.md) und [Exchange](./exchange/).\n',
    'm365/teams.md': '---\ntitle: Teams-Richtlinien\n---\n\nZurück zu [M365](index.md). ![Logo](../_assets/uploads/logo.png)\n',
    'm365/exchange/index.md': '---\ntitle: Exchange Online\n---\n\n[Postfach](postfach.md)\n',
    'm365/exchange/postfach.md': '---\ntitle: Postfachberechtigungen\n---\n\nVgl. [[Teams-Richtlinien]] und [Start](../../index.md).\n',
    'runbooks/stoerung.md': '---\ntitle: Störung\n---\n\n[Teams](../m365/teams.md#abschnitt) · [[m365/teams.md|Teams]]\n'
  });

test('Seite verschieben: Links rein und raus werden angepasst', async () => {
  const lib = sample();
  const index = buildIndex(lib.tree());
  const node = index.byPath.get('m365/teams.md') as IKbNode;
  const res = await applyPageChange(lib, index, { pagePath: 'm365/teams.md', node, parent: 'runbooks' }, 'Verschoben');
  assert.equal(res.newPagePath, 'runbooks/teams.md');
  assert.deepEqual(res.failed, []);
  assert.ok(!lib.files.has('m365/teams.md'));
  assert.match(lib.files.get('runbooks/teams.md') as string, /\[M365\]\(\.\.\/m365\/index\.md\)/);
  assert.match(lib.files.get('runbooks/teams.md') as string, /!\[Logo\]\(\.\.\/_assets\/uploads\/logo\.png\)/);
  assert.match(lib.files.get('index.md') as string, /\[Teams\]\(runbooks\/teams\.md\)/);
  assert.match(lib.files.get('m365/index.md') as string, /\[Teams\]\(\.\.\/runbooks\/teams\.md\)/);
  assert.match(lib.files.get('runbooks/stoerung.md') as string, /\[Teams\]\(teams\.md#abschnitt\) · \[\[runbooks\/teams\.md\|Teams\]\]/);
  // Wiki-Link per Titel bleibt gültig
  assert.match(lib.files.get('m365/exchange/postfach.md') as string, /\[\[Teams-Richtlinien\]\]/);
});

test('Bereich umbenennen mit neuem Titel', async () => {
  const lib = sample();
  const index = buildIndex(lib.tree());
  const node = index.byPath.get('m365/exchange/index.md') as IKbNode;
  const res = await applyPageChange(lib, index, { pagePath: 'm365/exchange/index.md', node, title: 'Exchange', name: 'exo' }, 'Umbenannt');
  assert.equal(res.newPagePath, 'm365/exo/index.md');
  assert.ok(lib.files.has('m365/exo/postfach.md'));
  assert.match(lib.files.get('m365/exo/index.md') as string, /^---\ntitle: Exchange\n---/);
  assert.equal(lib.titles.get('m365/exo/index.md'), 'Exchange');
  assert.match(lib.files.get('index.md') as string, /\[Exchange\]\(m365\/exo\/index\.md\)/);
  assert.match(lib.files.get('m365/index.md') as string, /\[Exchange\]\(\.\/exo\/\)/);
  // Seiten innerhalb des verschobenen Bereichs: Links nach aussen bleiben korrekt
  assert.match(lib.files.get('m365/exo/postfach.md') as string, /\[Start\]\(\.\.\/\.\.\/index\.md\)/);
});

test('Titel ändern passt Wiki-Links per Titel an', async () => {
  const lib = sample();
  const index = buildIndex(lib.tree());
  const node = index.byPath.get('m365/teams.md') as IKbNode;
  const res = await applyPageChange(lib, index, { pagePath: 'm365/teams.md', node, title: 'Teams-Governance', name: 'teams' }, 'Umbenannt');
  assert.equal(res.newPagePath, 'm365/teams.md');
  assert.match(lib.files.get('m365/exchange/postfach.md') as string, /\[\[Teams-Governance\]\]/);
  assert.deepEqual(res.updated, ['m365/exchange/postfach.md']);
  assert.match(lib.files.get('m365/teams.md') as string, /^---\ntitle: Teams-Governance/);
});

test('Verweise vor dem Löschen finden und Bereich löschen', async () => {
  const lib = sample();
  const index = buildIndex(lib.tree());
  const node = index.byPath.get('m365/exchange/index.md') as IKbNode;
  const back = await findBacklinks(lib, index, { pagePath: 'm365/exchange/index.md', node });
  assert.deepEqual(back, ['index.md', 'm365/index.md']);
  await deletePage(lib, { pagePath: 'm365/exchange/index.md', node });
  assert.deepEqual(lib.recycled, ['m365/exchange']);
  assert.ok(!lib.files.has('m365/exchange/postfach.md'));
});

test('Startseite und Verschieben in sich selbst werden abgelehnt', async () => {
  const lib = sample();
  const index = buildIndex(lib.tree());
  const m365 = index.byPath.get('m365/index.md') as IKbNode;
  await assert.rejects(applyPageChange(lib, index, { pagePath: 'm365/index.md', node: m365, parent: 'm365/exchange' }, 'x'), /in sich selbst/);
  const root = index.byPath.get('index.md') as IKbNode;
  await assert.rejects(deletePage(lib, { pagePath: 'index.md', node: root }), /Startseite/);
});
