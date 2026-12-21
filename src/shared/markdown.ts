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
        return `<pre class="kb-code" data-lang="${escapeHtml(language)}"><code class="hljs language-${escapeHtml(language)}">${out}</code></pre>`;
      }
      return `<pre class="kb-code" data-lang="${escapeHtml(language)}"><code>${escapeHtml(text)}</code></pre>`;
    }
  }
});

const LANG_LABELS: Record<string, string> = {
  powershell: 'PowerShell', ps1: 'PowerShell', pwsh: 'PowerShell', bash: 'Bash', sh: 'Shell', shell: 'Shell',
  json: 'JSON', yaml: 'YAML', yml: 'YAML', typescript: 'TypeScript', ts: 'TypeScript', javascript: 'JavaScript',
  js: 'JavaScript', xml: 'XML', html: 'HTML', sql: 'SQL', csharp: 'C#', cs: 'C#', text: 'Text'
};

/** Kleine Strich-Symbole für die Hinweisboxen (SVG-Pfade, 16×16). */
const CALLOUT_ICONS: Record<string, string> = {
  NOTE: 'M8 1.5a6.5 6.5 0 1 1 0 13a6.5 6.5 0 0 1 0-13ZM8 7v4.5M8 4.6v.4',
  TIP: 'M5.5 12h5M6.2 14.2h3.6M8 1.8a4.4 4.4 0 0 0-2.6 8c.4.3.6.8.6 1.2h4c0-.4.2-.9.6-1.2a4.4 4.4 0 0 0-2.6-8Z',
  IMPORTANT: 'M2 2.5h12v8.5H8.5L5 14v-3H2ZM8 4.8v3M8 9.4v.4',
  WARNING: 'M8 1.8 15 14H1ZM8 6v4M8 11.8v.4',
  CAUTION: 'M5.3 1.5h5.4l3.8 3.8v5.4l-3.8 3.8H5.3l-3.8-3.8V5.3ZM8 4.8v4M8 10.8v.4'
};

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

/**
 * Serverrelative Pfade mit Leerzeichen, z. B. «/sites/kb/Freigegebene Dokumente/bild.png»,
 * sind in Markdown eigentlich ungültig. Damit solche Links trotzdem funktionieren,
 * werden die Leerzeichen kodiert (nur für Ziele, die mit / beginnen und keinen Titel haben).
 */
function encodeSpacesInPaths(md: string): string {
  return md.replace(/\]\((\/[^()"\n]*? [^()"\n]*?)\)/g, (_m, url: string) => `](${url.trim().replace(/ /g, '%20')})`);
}

/** [[Ziel]] und [[Ziel|Text]] → Markdown-Link mit Platzhalter-Fragment, ausserhalb von Code. */
function preprocessWikiLinks(md: string): string {
  const parts = md.split(/(```[\s\S]*?```|`[^`\n]*`)/g);
  return parts
    .map((part, i) => {
      if (i % 2 === 1) return part;
      return encodeSpacesInPaths(part).replace(/\[\[([^\]|\n]+)(?:\|([^\]\n]+))?\]\]/g, (_m, target: string, label?: string) => {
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
    const svgNs = 'http://www.w3.org/2000/svg';
    const icon = doc.createElementNS(svgNs, 'svg');
    icon.setAttribute('viewBox', '0 0 16 16');
    icon.setAttribute('width', '16');
    icon.setAttribute('height', '16');
    icon.setAttribute('aria-hidden', 'true');
    const path = doc.createElementNS(svgNs, 'path');
    path.setAttribute('d', CALLOUT_ICONS[type]);
    icon.appendChild(path);
    title.appendChild(icon);
    title.appendChild(doc.createTextNode(labels[type] ?? CALLOUTS[type]));
    box.appendChild(title);
    while (bq.firstChild) box.appendChild(bq.firstChild);
    bq.replaceWith(box);
  });

  // Codeblöcke: Kopfzeile mit Sprache und Kopier-Knopf
  root.querySelectorAll('pre.kb-code').forEach((pre) => {
    const wrap = doc.createElement('div');
    wrap.className = 'kb-codeblock';
    const head = doc.createElement('div');
    head.className = 'kb-codehead';
    const lang = (pre.getAttribute('data-lang') ?? '').toLowerCase();
    const label = doc.createElement('span');
    label.textContent = LANG_LABELS[lang] ?? (lang ? lang.toUpperCase() : 'Code');
    const copy = doc.createElement('button');
    copy.setAttribute('type', 'button');
    copy.className = 'kb-copy';
    copy.textContent = labels.COPY ?? 'Kopieren';
    head.appendChild(label);
    head.appendChild(copy);
    pre.replaceWith(wrap);
    wrap.appendChild(head);
    wrap.appendChild(pre);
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
