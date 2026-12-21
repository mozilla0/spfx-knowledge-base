import * as React from 'react';
import * as strings from 'KnowledgeBaseWebPartStrings';
import { Spinner, MessageBar, MessageBarType } from '@fluentui/react';
import { VersionPanel } from './VersionPanel';
import styles from './KnowledgeBase.module.scss';
import type { IKbPage, IKbNode } from '../../../shared/types';
import { renderMarkdown, countWords } from '../../../shared/markdown';
import type { KbService } from '../services/KbService';
import { calloutLabels, fmt, formatDate, resolveWiki, routeHash, type IKbIndex } from './util';

export interface IArticleViewProps {
  service: KbService;
  path: string;
  node?: IKbNode;
  index: IKbIndex;
  /** Unterseiten (bei index.md eines Ordners). */
  subpages: IKbNode[];
  canEdit: boolean;
  /** Wird nach einer Wiederherstellung aufgerufen (Baum neu laden). */
  onChanged: () => void;
}

export const ArticleView: React.FC<IArticleViewProps> = ({ service, path, node, index, subpages, canEdit, onChanged }) => {
  const [page, setPage] = React.useState<IKbPage | undefined>();
  const [error, setError] = React.useState<string | undefined>();
  const [showSource, setShowSource] = React.useState(false);
  const [showVersions, setShowVersions] = React.useState(false);
  const [reloadToken, setReloadToken] = React.useState(0);
  const [restored, setRestored] = React.useState<string | undefined>();

  React.useEffect(() => {
    let cancelled = false;
    setPage(undefined);
    setError(undefined);
    setShowSource(false);
    service.readPage(path).then(
      (p) => !cancelled && setPage(p),
      (e: Error) => !cancelled && setError(e.message)
    );
    return () => {
      cancelled = true;
    };
  }, [service, path, reloadToken]);

  React.useEffect(() => {
    setShowVersions(false);
    setRestored(undefined);
  }, [path]);

  const rendered = React.useMemo(() => {
    if (!page) return undefined;
    return renderMarkdown(
      page.body,
      {
        pagePath: path,
        libraryUrl: service.libraryUrl,
        resolveWiki: (t) => resolveWiki(index, t),
        pageExists: (p) => index.byPath.has(p)
      },
      calloutLabels
    );
  }, [page, index, path, service]);

  // Sprungmarken innerhalb der Seite ohne den Hash-Router zu stören
  const onContentClick = (e: React.MouseEvent<HTMLDivElement>): void => {
    const copy = (e.target as HTMLElement).closest('button.kb-copy') as HTMLButtonElement | null;
    if (copy) {
      const code = copy.closest('.kb-codeblock')?.querySelector('code')?.textContent ?? '';
      navigator.clipboard?.writeText(code).then(
        () => {
          copy.textContent = strings.Copied;
          window.setTimeout(() => (copy.textContent = strings.Copy), 1500);
        },
        () => undefined
      );
      return;
    }
    const a = (e.target as HTMLElement).closest('a');
    const anchor = a?.getAttribute('data-anchor');
    if (anchor) {
      e.preventDefault();
      document.getElementById(`kb-${anchor}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const scrollTo = (id: string): void => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  if (error) {
    return <MessageBar messageBarType={MessageBarType.error}>{strings.ErrorPrefix}{error}</MessageBar>;
  }
  if (!page || !rendered) {
    return <Spinner label={strings.Loading} className={styles.spinner} />;
  }

  const fm = page.frontmatter;
  const title = fm.title ?? node?.title ?? path;
  const tags = fm.tags ?? [];
  const minutes = Math.max(1, Math.round(countWords(page.body) / 200));
  const headings = rendered.headings.filter((h) => h.level === 2 || h.level === 3);
  const folderUrl = page.serverRelativeUrl.slice(0, page.serverRelativeUrl.lastIndexOf('/'));

  return (
    <div className={styles.articleLayout}>
      <article className={styles.article}>
        {tags.length > 0 && (
          <div className={styles.chips}>
            {tags.map((t) => (
              <a key={t} className={styles.chip} href={routeHash({ kind: 'search', query: `${t}` })}>{t}</a>
            ))}
          </div>
        )}
        {restored && (
          <MessageBar messageBarType={MessageBarType.success} onDismiss={() => setRestored(undefined)}>
            {fmt(strings.Restored, restored)}
          </MessageBar>
        )}
        <h1 className={styles.title}>{title}</h1>
        <p className={styles.meta}>
          {node?.modified && fmt(strings.ChangedOn, formatDate(node.modified))}
          {node?.editor && fmt(strings.ChangedBy, node.editor)}
          {node?.modified && ' · '}
          {fmt(strings.ReadingTime, minutes)}
          {' · '}
          <button type="button" className={styles.linkButton} onClick={() => setShowVersions(true)}>
            {strings.VersionHistory}
          </button>
        </p>
        {showSource ? (
          <pre className={styles.source}>{page.body}</pre>
        ) : (
          <div
            className={styles.markdown}
            onClick={onContentClick}
            dangerouslySetInnerHTML={{ __html: rendered.html }}
          />
        )}
        {subpages.length > 0 && (
          <section>
            <h2 className={styles.sectionTitle}>{strings.Subpages}</h2>
            <div className={styles.cards}>
              {subpages.map((s) => (
                <a key={s.path} className={styles.card} href={routeHash({ kind: 'page', path: (s.isFolder ? s.pagePath : s.path) ?? s.path })}>
                  <b>{s.title}</b>
                </a>
              ))}
            </div>
          </section>
        )}
        <footer className={styles.articleFooter}>
          <span className={styles.mono}>{path}</span>
          <button type="button" className={styles.linkButton} onClick={() => setShowSource(!showSource)}>
            {showSource ? strings.ShowRendered : strings.ShowMarkdown}
          </button>
          <button type="button" className={styles.linkButton} onClick={() => setShowVersions(true)}>
            {strings.VersionHistory}
          </button>
          <a href={folderUrl} target="_blank" rel="noopener noreferrer">{strings.OpenInLibrary}</a>
        </footer>
        {showVersions && (
          <VersionPanel
            service={service}
            index={index}
            path={path}
            canEdit={canEdit}
            onDismiss={() => setShowVersions(false)}
            onRestored={(label) => {
              setRestored(label);
              setReloadToken((t) => t + 1);
              onChanged();
            }}
          />
        )}
      </article>
      <aside className={styles.aside}>
        {headings.length > 0 && (
          <>
            <p className={styles.asideTitle}>{strings.OnThisPage}</p>
            <nav className={styles.toc} aria-label={strings.OnThisPage}>
              {headings.map((h) => (
                <button
                  key={h.id}
                  type="button"
                  className={`${styles.linkButton} ${h.level === 3 ? styles.tocSub : ''}`}
                  onClick={() => scrollTo(h.id)}
                >
                  {h.text}
                </button>
              ))}
            </nav>
          </>
        )}
        {(fm.owner || tags.length > 0 || fm.reviewBy) && (
          <>
            <p className={styles.asideTitle}>{strings.Properties}</p>
            <dl className={styles.props}>
              {fm.owner && (<><dt>{strings.Owner}</dt><dd>{fm.owner}</dd></>)}
              {tags.length > 0 && (<><dt>{strings.Tags}</dt><dd>{tags.join(', ')}</dd></>)}
              {fm.reviewBy && (<><dt>{strings.ReviewBy}</dt><dd>{formatDate(String(fm.reviewBy))}</dd></>)}
            </dl>
          </>
        )}
      </aside>
    </div>
  );
};
