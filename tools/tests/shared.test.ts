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
