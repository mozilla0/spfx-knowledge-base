import { test } from 'node:test';
import assert from 'node:assert/strict';
import { slugify, relativePath, resolveRelative, humanize } from '../../src/shared/paths';
import { parseFrontmatter, serializeFrontmatter } from '../../src/shared/frontmatter';
import { confluenceHtmlToMarkdown } from '../../src/shared/confluence/convert';
import { assignPaths, convertAll, flattenPages, type IImportPage } from '../../src/shared/confluence/plan';

test('slugify mit Umlauten', () => {
  assert.equal(slugify('Prüfung & Übergabe – Zürich'), 'pruefung-uebergabe-zuerich');
  assert.equal(slugify('!!!'), 'seite');
  assert.equal(humanize('dynamische-verteilerlisten.md'), 'Dynamische verteilerlisten');
});

test('relative Pfade', () => {
  assert.equal(resolveRelative('a/b', '../c/d.md'), 'a/c/d.md');
  assert.equal(relativePath('a/b', 'a/c/d.md'), '../c/d.md');
  assert.equal(relativePath('a', 'a/x.md'), './x.md');
  assert.equal(relativePath('', '_assets/1/x.png'), './_assets/1/x.png');
});

test('Frontmatter lesen und schreiben', () => {
  const src = '---\ntitle: Test\ntags: [a, b]\nreviewBy: 2027-06-30\n---\n\n# Hallo\n';
  const { data, body } = parseFrontmatter(src);
  assert.equal(data.title, 'Test');
  assert.deepEqual(data.tags, ['a', 'b']);
  assert.equal(data.reviewBy, '2027-06-30');
  assert.equal(body, '\n# Hallo\n');
  const out = serializeFrontmatter(data, body);
  assert.match(out, /^---\ntitle: Test\ntags: \[a, b\]\nreviewBy: 2027-06-30\n---\n\n# Hallo\n$/);
  assert.equal(serializeFrontmatter({}, 'x'), 'x');
});

test('Confluence-Makros werden umgewandelt', () => {
  const warnings: string[] = [];
  const html = `
    <h2>Einrichtung</h2>
    <div class="confluence-information-macro confluence-information-macro-note"><div class="confluence-information-macro-body"><p>Vorsicht hier</p></div></div>
    <pre class="syntaxhighlighter-pre" data-syntaxhighlighter-params="brush: powershell; gutter: false">Get-Mailbox</pre>
    <p><a href="Netzwerk_123.html">Netzwerk</a> und <img class="confluence-embedded-image" src="attachments/1/bild.png" alt="Bild"></p>
    <div class="conf-macro" data-macro-name="roadmap"><p>Q1</p></div>
    <div class="conf-macro" data-macro-name="toc"></div>`;
  const md = confluenceHtmlToMarkdown(html, {
    warn: (m) => warnings.push(m),
    resolvePageLink: (href) => (href.startsWith('Netzwerk') ? './netzwerk/index.md' : undefined),
    resolveAttachment: (src) => (src.startsWith('attachments/') ? '/sites/it/KB/_assets/1/bild.png' : undefined)
  });
  assert.match(md, /## Einrichtung/);
  assert.match(md, /> \[!WARNING\]\n> Vorsicht hier/);
  assert.match(md, /```powershell\nGet-Mailbox\n```/);
  assert.match(md, /\[Netzwerk\]\(\.\/netzwerk\/index\.md\)/);
  assert.match(md, /!\[Bild\]\(\/sites\/it\/KB\/_assets\/1\/bild\.png\)/);
  assert.match(md, /Confluence-Makro «roadmap»/);
  assert.deepEqual(warnings, ['Makro «roadmap» unbekannt']);
});

test('Seitenbaum → verschachtelte Pfade und Links', () => {
  const page = (id: string, title: string, html: string, children: IImportPage[] = []): IImportPage => ({
    id, title, html, children, targetPath: '', warnings: []
  });
  const roots = [
    page('1', 'IT-Betrieb', '<p><a href="/wiki/spaces/X/pages/3/FW">FW</a></p>', [
      page('2', 'Netzwerk', '<p>Netz</p>', [page('3', 'Firewall-Regeln', '<p>Regeln</p>')]),
      page('4', 'Netzwerk', '<p>Doppelt</p>')
    ])
  ];
  assignPaths(roots, 'kb');
  const all = flattenPages(roots);
  assert.deepEqual(all.map((p) => p.targetPath), [
    'kb/it-betrieb/index.md',
    'kb/it-betrieb/netzwerk/index.md',
    'kb/it-betrieb/netzwerk/firewall-regeln.md',
    'kb/it-betrieb/netzwerk-2.md'
  ]);
  convertAll(roots, {
    includeAttachments: true,
    pageIdFromHref: (h) => /\/pages\/(\d+)/.exec(h)?.[1],
    attachmentSource: () => undefined
  });
  assert.match(all[0].markdown ?? '', /^---\ntitle: IT-Betrieb\nconfluenceId: '1'\nsource: confluence\n---/);
  assert.match(all[0].markdown ?? '', /\[FW\]\(\.\/netzwerk\/firewall-regeln\.md\)/);
});

test('Versionsvergleich: Zeilen, Gegenüberstellung, Blöcke, Eigenschaften', async () => {
  const { unifiedRows, sideBySideRows, blockChanges, frontmatterChanges, diffStats, splitBlocks } = await import('../../src/shared/versionDiff');
  const a = ['# Titel', '', 'Absatz eins', '', 'z1', 'z2', 'z3', 'z4', 'z5', 'z6', 'z7', 'z8', '', 'Ende alt', ''].join('\n');
  const b = ['# Titel', '', 'Absatz eins geändert', '', 'z1', 'z2', 'z3', 'z4', 'z5', 'z6', 'z7', 'z8', '', 'Ende neu', 'Zusatz', ''].join('\n');

  const u = unifiedRows(a, b, 2);
  assert.ok(u.some((r) => r.kind === 'del' && r.text === 'Absatz eins'));
  assert.ok(u.some((r) => r.kind === 'add' && r.text === 'Absatz eins geändert'));
  assert.ok(u.some((r) => r.kind === 'skip' && (r.skipped ?? 0) > 0));

  const s = sideBySideRows(a, b, 2);
  const pair = s.find((r) => r.left?.kind === 'del' && r.left.text === 'Ende alt');
  assert.equal(pair?.right?.text, 'Ende neu');
  assert.ok(s.some((r) => !r.left && r.right?.text === 'Zusatz'));

  assert.deepEqual(diffStats(a, b), { added: 3, removed: 2 });

  const blocks = blockChanges(a, b);
  assert.deepEqual(blocks.filter((x) => x.kind !== 'same').map((x) => `${x.kind}:${x.markdown.split('\n')[0]}`), [
    'del:Absatz eins', 'add:Absatz eins geändert', 'del:Ende alt', 'add:Ende neu'
  ]);
  assert.equal(splitBlocks('a\n\n```\nx\n\ny\n```\n\nb').length, 3);

  assert.deepEqual(frontmatterChanges({ title: 'A', tags: ['x'] }, { title: 'A', tags: ['x', 'y'], owner: 'T' }), [
    { key: 'tags', from: 'x', to: 'x, y' },
    { key: 'owner', from: undefined, to: 'T' }
  ]);
});

test('Beispielinhalte: gültige Pfade, Frontmatter und aufgelöste Wiki-Links', async () => {
  const { DEMO_FILES } = await import('../../src/shared/demoContent');
  const pages = DEMO_FILES.filter((f) => !f.binary);
  const titles = new Map<string, string>();
  for (const f of pages) {
    assert.match(f.path, /^[a-z0-9-/_]+\.md$/);
    const { data } = parseFrontmatter(f.content);
    assert.ok(data.title, `Titel fehlt: ${f.path}`);
    titles.set(String(data.title).toLowerCase(), f.path);
  }
  for (const f of pages) {
    for (const m of (f.update?.content ?? f.content).matchAll(/\[\[([^\]|]+)/g)) {
      assert.ok(titles.has(m[1].trim().toLowerCase()), `Wiki-Link «${m[1]}» in ${f.path} zeigt ins Leere`);
    }
    for (const m of f.content.matchAll(/\]\(([^)#:]+\.md)\)/g)) {
      const target = resolveRelative(f.path.split('/').slice(0, -1).join('/'), m[1]);
      assert.ok(pages.some((p) => p.path === target), `Link ${m[1]} in ${f.path} zeigt ins Leere`);
    }
  }
});

test('Uploads: Zielpfad, Markdown und Platzhalter', async () => {
  const u = await import('../../src/shared/uploads');
  const { safeFileName } = await import('../../src/shared/paths');
  assert.equal(safeFileName('Bildschirmfoto 2026-12-21 um 08.55.12.PNG'), 'bildschirmfoto-2026-12-21-um-08-55-12.png');
  assert.equal(u.uploadTargetPath('Übersicht Netz.png', new Date(2026, 11, 21), 'abc'), '_assets/uploads/2026/12/abc-uebersicht-netz.png');
  assert.ok(u.isImageFile('x.JPG'));
  assert.ok(u.isImageFile('image', 'image/png'));
  assert.ok(!u.isImageFile('handbuch.pdf', 'application/pdf'));
  assert.equal(u.encodeUrlPath('/sites/it/KB Inhalte/_assets/a b.png'), '/sites/it/KB%20Inhalte/_assets/a%20b.png');
  assert.equal(u.markdownForUpload('Netz [neu].png', '/x/n.png', true), '![Netz neu](/x/n.png)');
  assert.equal(u.markdownForUpload('handbuch.pdf', '/x/h.pdf', false), '[handbuch.pdf](/x/h.pdf)');
  const ph = u.uploadPlaceholder('a.png', 'id1', true);
  assert.equal(ph, '![Wird hochgeladen: a.png …](#upload-id1)');
  assert.notEqual(ph, u.uploadPlaceholder('a.png', 'id2', true));
});

import { relinkMarkdown, pathMapper } from '../../src/shared/relink';

const LIB = '/sites/kb/Freigegebene Dokumente';

test('Links auf verschobene Seite anpassen', () => {
  const md = '# A\n\nSiehe [Exchange](../m365/exchange.md#setup) und ![Bild](./bild.png).\n\n```\n[nicht](../m365/exchange.md)\n```\n\nInline `[x](../m365/exchange.md)`.\n';
  const r = relinkMarkdown(md, {
    oldPagePath: 'runbooks/a.md',
    newPagePath: 'runbooks/a.md',
    libraryUrl: LIB,
    mapPath: pathMapper('m365/exchange.md', 'm365/exchange-online/index.md')
  });
  assert.equal(r.changed, 1);
  assert.match(r.text, /\[Exchange\]\(\.\.\/m365\/exchange-online\/index\.md#setup\)/);
  assert.match(r.text, /```\n\[nicht\]\(\.\.\/m365\/exchange\.md\)\n```/);
  assert.match(r.text, /`\[x\]\(\.\.\/m365\/exchange\.md\)`/);
});

test('eigene Links einer verschobenen Seite neu berechnen', () => {
  const md = '[Start](../index.md)\n![x](../_assets/uploads/x.png "Titel")\n[ext](https://example.com)\n[anker](#abschnitt)\n';
  const r = relinkMarkdown(md, {
    oldPagePath: 'a/seite.md',
    newPagePath: 'b/c/seite.md',
    libraryUrl: LIB,
    mapPath: pathMapper('a/seite.md', 'b/c/seite.md')
  });
  assert.equal(r.changed, 2);
  assert.match(r.text, /\[Start\]\(\.\.\/\.\.\/index\.md\)/);
  assert.match(r.text, /!\[x\]\(\.\.\/\.\.\/_assets\/uploads\/x\.png "Titel"\)/);
  assert.match(r.text, /https:\/\/example\.com/);
  assert.match(r.text, /\(#abschnitt\)/);
});

test('Bereich verschieben, serverrelative Links, Referenzen, HTML und Wiki-Links', () => {
  const md =
    `[abs](${LIB.replace(/ /g, '%20')}/alt/x.md)\n[ref]: alt/y.md\n<img src="alt/bild.png">\n[[alt/x.md|X]] [[Alter Titel]] [[Anderes]]\n[ordner](alt/)\n`;
  const r = relinkMarkdown(md, {
    oldPagePath: 'start.md',
    newPagePath: 'start.md',
    libraryUrl: LIB,
    mapPath: pathMapper('alt', 'neu/bereich'),
    mapWiki: (t) => (t === 'alt/x.md' ? 'neu/bereich/x.md' : t === 'Alter Titel' ? 'Neuer Titel' : undefined)
  });
  assert.equal(r.changed, 6);
  assert.match(r.text, /\(\/sites\/kb\/Freigegebene%20Dokumente\/neu\/bereich\/x\.md\)/);
  assert.match(r.text, /\[ref\]: neu\/bereich\/y\.md/);
  assert.match(r.text, /<img src="neu\/bereich\/bild\.png">/);
  assert.match(r.text, /\[\[neu\/bereich\/x\.md\|X\]\] \[\[Neuer Titel\]\] \[\[Anderes\]\]/);
  assert.match(r.text, /\[ordner\]\(neu\/bereich\/\)/);
});
