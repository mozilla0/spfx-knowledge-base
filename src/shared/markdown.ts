import { Marked, type Tokens } from 'marked';
import DOMPurify from 'dompurify';
import hljs from 'highlight.js/lib/core';
import powershell from 'highlight.js/lib/languages/powershell';
import bash from 'highlight.js/lib/languages/bash';
import json from 'highlight.js/lib/languages/json';
import yamlLang from 'highlight.js/lib/languages/yaml';
import typescript from 'highlight.js/lib/languages/typescript';
import javascript from 'highlight.js/lib/languages/javascript';
import xml from 'highlight.js/lib/languages/xml';
import sql from 'highlight.js/lib/languages/sql';
import csharp from 'highlight.js/lib/languages/csharp';
import { dirname, resolveRelative, slugify } from './paths';
import type { IHeading } from './types';

hljs.registerLanguage('powershell', powershell);
hljs.registerLanguage('bash', bash);
hljs.registerLanguage('json', json);
hljs.registerLanguage('yaml', yamlLang);
hljs.registerLanguage('typescript', typescript);
hljs.registerLanguage('javascript', javascript);
hljs.registerLanguage('xml', xml);
hljs.registerLanguage('sql', sql);
hljs.registerLanguage('csharp', csharp);
hljs.registerAliases(['ps', 'ps1', 'pwsh'], { languageName: 'powershell' });
hljs.registerAliases(['sh', 'shell'], { languageName: 'bash' });
hljs.registerAliases(['ts'], { languageName: 'typescript' });
hljs.registerAliases(['js'], { languageName: 'javascript' });
hljs.registerAliases(['html'], { languageName: 'xml' });
hljs.registerAliases(['cs'], { languageName: 'csharp' });

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

const marked = new Marked({
  gfm: true,
  breaks: false,
  renderer: {
    code({ text, lang }: Tokens.Code): string {
      const language = (lang ?? '').trim().split(/\s+/)[0].toLowerCase();
      if (language && hljs.getLanguage(language)) {
        const out = hljs.highlight(text, { language }).value;
        return `<pre class="kb-code"><code class="hljs language-${escapeHtml(language)}">${out}</code></pre>`;
      }
      return `<pre class="kb-code"><code>${escapeHtml(text)}</code></pre>`;
    }
  }
});

export interface IRenderContext {
  /** Pfad der angezeigten Seite, relativ zur Bibliothek. */
  pagePath: string;
  /** Serverrelativer URL des Bibliothek-Stammordners, z. B. "/sites/it/KB". */
  libraryUrl: string;
  /** Löst einen [[Wiki-Link]] (Titel oder Dateiname) in einen Seitenpfad auf. */
  resolveWiki: (target: string) => string | undefined;
  /** Prüft, ob ein Seitenpfad existiert. */
  pageExists: (path: string) => boolean;
}

export interface IRenderResult {
  html: string;
  headings: IHeading[];
}

const CALLOUTS: Record<string, string> = {
  NOTE: 'Hinweis',
  TIP: 'Tipp',
  IMPORTANT: 'Wichtig',
  WARNING: 'Achtung',
  CAUTION: 'Vorsicht'
};

/** [[Ziel]] und [[Ziel|Text]] → Markdown-Link mit Platzhalter-Fragment, ausserhalb von Code. */
function preprocessWikiLinks(md: string): string {
  const parts = md.split(/(```[\s\S]*?```|`[^`\n]*`)/g);
  return parts
    .map((part, i) => {
      if (i % 2 === 1) return part;
      return part.replace(/\[\[([^\]|\n]+)(?:\|([^\]\n]+))?\]\]/g, (_m, target: string, label?: string) => {
        const t = target.trim();
        return `[${(label ?? t).trim()}](#kbwiki=${encodeURIComponent(t)})`;
      });
    })
    .join('');
}

export function hashForPage(path: string): string {
  return `#/kb/${path.split('/').map(encodeURIComponent).join('/')}`;
}

function encodeServerPath(url: string): string {
  return url.split('/').map((s) => encodeURIComponent(decodeURIComponent(s))).join('/');
}

/** Rendert Markdown sicher (DOMPurify) und schreibt Links, Bilder und Hinweisboxen um. */
export function renderMarkdown(md: string, ctx: IRenderContext, labels: Record<string, string> = CALLOUTS): IRenderResult {
  const raw = marked.parse(preprocessWikiLinks(md), { async: false }) as string;
  const clean = DOMPurify.sanitize(raw, { USE_PROFILES: { html: true } });

  const doc = new DOMParser().parseFromString(`<div id="kb-root">${clean}</div>`, 'text/html');
  const root = doc.getElementById('kb-root') as HTMLElement;
  const baseDir = dirname(ctx.pagePath);

  // Links
  root.querySelectorAll('a[href]').forEach((a) => {
    const href = a.getAttribute('href') ?? '';
    if (href.startsWith('#kbwiki=')) {
      const target = decodeURIComponent(href.slice('#kbwiki='.length));
      const path = ctx.resolveWiki(target);
      if (path) {
        a.setAttribute('href', hashForPage(path));
      } else {
        a.setAttribute('href', '#');
        a.classList.add('kb-broken');
        a.setAttribute('title', `Seite «${target}» nicht gefunden`);
      }
      return;
    }
    if (href.startsWith('#') && !href.startsWith('#/')) {
      a.setAttribute('data-anchor', slugify(decodeURIComponent(href.slice(1))));
      return;
    }
    if (/^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith('//')) {
      if (/^https?:/i.test(href) || href.startsWith('//')) {
        a.setAttribute('target', '_blank');
        a.setAttribute('rel', 'noopener noreferrer');
      }
      return;
    }
    const [pathPart, anchor] = href.split('#');
    let decoded = pathPart;
    try {
      decoded = decodeURIComponent(pathPart);
    } catch {
      // unverändert lassen
    }
    if (decoded.startsWith('/')) return; // serverrelativer Link
    if (/\.md$/i.test(decoded) || decoded.endsWith('/')) {
      let target = resolveRelative(baseDir, decoded);
      if (decoded.endsWith('/')) target = `${target}/index.md`.replace(/^\//, '');
      a.setAttribute('href', hashForPage(target));
      if (anchor) a.setAttribute('data-scroll', slugify(anchor));
      if (!ctx.pageExists(target)) a.classList.add('kb-broken');
    } else if (decoded) {
      // Anhang innerhalb der Bibliothek
      a.setAttribute('href', encodeServerPath(`${ctx.libraryUrl}/${resolveRelative(baseDir, decoded)}`));
    }
  });

  // Bilder: relative Pfade auf die Bibliothek abbilden
  root.querySelectorAll('img[src]').forEach((img) => {
    const src = img.getAttribute('src') ?? '';
    img.setAttribute('loading', 'lazy');
    if (src.startsWith('#')) {
      // Platzhalter während des Hochladens
      img.removeAttribute('src');
      img.classList.add('kb-uploading');
      return;
    }
    if (!src || /^[a-z][a-z0-9+.-]*:/i.test(src) || src.startsWith('/')) return;
    img.setAttribute('src', encodeServerPath(`${ctx.libraryUrl}/${resolveRelative(baseDir, decodeURIComponent(src))}`));
  });

  // GitHub-Hinweisboxen: > [!NOTE]
  root.querySelectorAll('blockquote').forEach((bq) => {
    const first = bq.firstElementChild;
    if (!first || first.tagName !== 'P') return;
    const m = /^\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*/i.exec(first.innerHTML);
    if (!m) return;
    const type = m[1].toUpperCase();
    first.innerHTML = first.innerHTML.slice(m[0].length).replace(/^<br>\s*/, '');
    if (!first.textContent?.trim() && !first.querySelector('img')) first.remove();
    const box = doc.createElement('div');
    box.className = `kb-callout kb-callout-${type.toLowerCase()}`;
    box.setAttribute('role', 'note');
    const title = doc.createElement('div');
    title.className = 'kb-callout-title';
    title.textContent = labels[type] ?? CALLOUTS[type];
    box.appendChild(title);
    while (bq.firstChild) box.appendChild(bq.firstChild);
    bq.replaceWith(box);
  });

  // Tabellen scrollbar machen
  root.querySelectorAll('table').forEach((table) => {
    const wrap = doc.createElement('div');
    wrap.className = 'kb-table';
    table.replaceWith(wrap);
    wrap.appendChild(table);
  });

  // Überschriften mit IDs für das Inhaltsverzeichnis
  const headings: IHeading[] = [];
  const used = new Set<string>();
  root.querySelectorAll('h1, h2, h3, h4').forEach((h) => {
    const text = h.textContent ?? '';
    let id = slugify(text);
    let n = 2;
    while (used.has(id)) id = `${slugify(text)}-${n++}`;
    used.add(id);
    h.id = `kb-${id}`;
    headings.push({ id: h.id, text, level: Number(h.tagName.slice(1)) });
  });

  return { html: root.innerHTML, headings };
}

/** Zählt Wörter ohne Frontmatter und Code. */
export function countWords(md: string): number {
  const text = md.replace(/```[\s\S]*?```/g, ' ').replace(/[#>*_`[\]()|-]/g, ' ');
  const words = text.split(/\s+/).filter((w) => /[A-Za-z0-9\u00C0-\u024F]/.test(w));
  return words.length;
}
