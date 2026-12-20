import TurndownService from 'turndown';
import { gfm } from 'turndown-plugin-gfm';

/**
 * Wandelt Confluence-HTML (HTML-Export oder REST "export_view") in Markdown um.
 * Läuft im Browser (DOMParser) und in Node (Turndown bringt einen eigenen Parser mit).
 */
export interface IConvertContext {
  /** Gibt für einen Confluence-Link den relativen .md-Pfad zurück, sonst undefined. */
  resolvePageLink: (href: string) => string | undefined;
  /** Gibt für ein Bild/einen Anhang den neuen URL zurück; '' entfernt das Element, undefined lässt es unverändert. */
  resolveAttachment: (src: string) => string | undefined;
  warn: (message: string) => void;
}

const PANEL_TYPES: Record<string, string> = {
  information: 'NOTE',
  info: 'NOTE',
  tip: 'TIP',
  success: 'TIP',
  note: 'WARNING',
  warning: 'CAUTION',
  error: 'CAUTION'
};

const KNOWN_MACROS = new Set([
  'code', 'noformat', 'info', 'note', 'tip', 'warning', 'panel', 'expand', 'toc', 'children', 'jira',
  'drawio', 'status', 'anchor', 'excerpt', 'excerpt-include', 'section', 'column', 'details', 'view-file'
]);

const REMOVED_MACROS = new Set(['toc', 'children', 'anchor', 'recently-updated', 'pagetree', 'livesearch', 'contentbylabel']);

function quote(content: string): string {
  return content
    .trim()
    .split('\n')
    .map((l) => (l ? `> ${l}` : '>'))
    .join('\n');
}

function el(node: TurndownService.Node): HTMLElement {
  return node as unknown as HTMLElement;
}

function hasClass(node: TurndownService.Node, cls: string): boolean {
  const e = el(node);
  return typeof e.getAttribute === 'function' && ` ${e.getAttribute('class') ?? ''} `.includes(` ${cls} `);
}

export function createConfluenceTurndown(ctx: IConvertContext): TurndownService {
  const td = new TurndownService({
    headingStyle: 'atx',
    codeBlockStyle: 'fenced',
    bulletListMarker: '-',
    emDelimiter: '*',
    hr: '---'
  });
  td.use(gfm);
  td.remove(['script', 'style', 'noscript']);

  // Makros, die entfernt werden (eigenes Inhaltsverzeichnis/Unterseiten im Webpart)
  td.addRule('removedMacros', {
    filter: (node) => {
      const name = el(node).getAttribute?.('data-macro-name');
      return !!name && REMOVED_MACROS.has(name);
    },
    replacement: () => ''
  });

  // Info-, Tipp-, Hinweis- und Warnungs-Makros sowie neue Panels
  td.addRule('panels', {
    filter: (node) =>
      hasClass(node, 'confluence-information-macro') || !!el(node).getAttribute?.('data-panel-type'),
    replacement: (content, node) => {
      const e = el(node);
      let kind = e.getAttribute('data-panel-type') ?? '';
      if (!kind) {
        const m = /confluence-information-macro-(information|tip|note|warning)/.exec(e.getAttribute('class') ?? '');
        kind = m ? m[1] : 'information';
      }
      const type = PANEL_TYPES[kind] ?? 'NOTE';
      return `\n\n> [!${type}]\n${quote(content)}\n\n`;
    }
  });

  // Code-Makro (HTML-Export und export_view)
  td.addRule('codeMacro', {
    filter: (node) =>
      node.nodeName === 'PRE' &&
      (hasClass(node, 'syntaxhighlighter-pre') || !!el(node).getAttribute?.('data-syntaxhighlighter-params')),
    replacement: (_content, node) => {
      const e = el(node);
      const params = e.getAttribute('data-syntaxhighlighter-params') ?? '';
      const m = /brush:\s*([\w#+-]+)/.exec(params);
      let lang = m ? m[1].toLowerCase() : '';
      if (lang === 'text' || lang === 'none') lang = '';
      const text = (e.textContent ?? '').replace(/\n$/, '');
      const fence = text.includes('```') ? '~~~~' : '```';
      return `\n\n${fence}${lang}\n${text}\n${fence}\n\n`;
    }
  });

  // Aufklappbare Bereiche
  td.addRule('expand', {
    filter: (node) => hasClass(node, 'expand-container'),
    replacement: (_content, node) => {
      const e = el(node);
      const title = e.querySelector('.expand-control-text')?.textContent?.trim() ?? 'Details';
      const body = e.querySelector('.expand-content');
      const inner = body ? td.turndown(body.innerHTML) : '';
      return `\n\n**${title}**\n\n${inner}\n\n`;
    }
  });

  // Status-Lozenges
  td.addRule('status', {
    filter: (node) => hasClass(node, 'status-macro') || el(node).getAttribute?.('data-macro-name') === 'status',
    replacement: (content) => (content.trim() ? `**${content.trim()}**` : '')
  });

  // Unbekannte Makros: Inhalt behalten, Warnung ausgeben
  td.addRule('unknownMacro', {
    filter: (node) => {
      const name = el(node).getAttribute?.('data-macro-name');
      return !!name && !KNOWN_MACROS.has(name) && !REMOVED_MACROS.has(name);
    },
    replacement: (content, node) => {
      const name = el(node).getAttribute('data-macro-name') ?? '?';
      ctx.warn(`Makro «${name}» unbekannt`);
      return `\n\n> [!NOTE]\n> Confluence-Makro «${name}» (nicht umgewandelt)\n${content.trim() ? `>\n${quote(content)}` : ''}\n\n`;
    }
  });

  // Bilder
  td.addRule('images', {
    filter: 'img',
    replacement: (_content, node) => {
      const e = el(node);
      const src = e.getAttribute('data-image-src') ?? e.getAttribute('src') ?? '';
      if (hasClass(node, 'emoticon')) {
        return e.getAttribute('alt') ?? '';
      }
      const resolved = ctx.resolveAttachment(src);
      if (resolved === '') return '';
      const alt = (e.getAttribute('alt') ?? e.getAttribute('data-linked-resource-default-alias') ?? '').replace(/[[\]]/g, '');
      const url = (resolved ?? src).replace(/ /g, '%20').replace(/\)/g, '%29');
      return url ? `![${alt}](${url})` : '';
    }
  });

  // Links
  td.addRule('links', {
    filter: (node) => node.nodeName === 'A' && !!el(node).getAttribute('href'),
    replacement: (content, node) => {
      const e = el(node);
      const href = e.getAttribute('href') ?? '';
      const text = content.trim() || e.getAttribute('title') || href;
      if (!content.trim() && !e.querySelector('img')) {
        // Anker ohne Text (z. B. Confluence-Anker) weglassen
        if (!href || href.startsWith('#')) return '';
      }
      if (/^mailto:/i.test(href)) return `[${text}](${href})`;
      const page = ctx.resolvePageLink(href);
      if (page) return `[${text}](${page.replace(/ /g, '%20')})`;
      const attachment = /\/(download\/attachments|attachments)\//.test(href) ? ctx.resolveAttachment(href) : undefined;
      if (attachment) return `[${text}](${attachment.replace(/ /g, '%20')})`;
      if (href.startsWith('#')) return text;
      return `[${text}](${href.replace(/ /g, '%20')})`;
    }
  });

  return td;
}

export function confluenceHtmlToMarkdown(html: string, ctx: IConvertContext): string {
  const td = createConfluenceTurndown(ctx);
  return td
    .turndown(html)
    .replace(/\n{3,}/g, '\n\n')
    .trim() + '\n';
}

/** Seiten-ID aus einem Dateinamen des HTML-Exports ("Titel_12345.html" oder "12345.html"). */
export function pageIdFromFileName(file: string): string | undefined {
  const m = /(?:_|^)(\d+)\.html$/.exec(file.split('/').pop() ?? '');
  return m ? m[1] : undefined;
}
