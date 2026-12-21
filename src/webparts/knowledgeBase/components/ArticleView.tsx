import * as React from 'react';
import * as strings from 'KnowledgeBaseWebPartStrings';
import { Spinner, SpinnerSize, MessageBar, MessageBarType } from '@fluentui/react';
import { VersionPanel } from './VersionPanel';
import { AccessPanel } from './AccessPanel';
import type { IAccessInfo } from '../../../shared/types';
import { dirname } from '../../../shared/paths';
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

const PropIcon: React.FC<{ d: string }> = ({ d }) => (
  <svg className={styles.propIcon} width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
    <path d={d} />
  </svg>
);

/** Beschreibt, wo der eingeschränkte Lesekreis gesetzt ist. */
function describeScope(access: IAccessInfo, pageDir: string, folderTitle: (path: string) => string): string {
  if (!access.scope || access.scope.kind === 'page') return strings.AccessScopePage;
  const title = folderTitle(access.scope.path);
  return access.scope.path === pageDir ? fmt(strings.AccessScopeFolder, title) : fmt(strings.AccessInherited, title);
}

/** Prüffrist: überfällig, bald fällig (30 Tage) oder in Ordnung. */
function reviewState(value?: string): 'overdue' | 'soon' | 'ok' | undefined {
  if (!value || !/^\d{4}-\d{2}-\d{2}/.test(value)) return undefined;
  const due = new Date(`${value.slice(0, 10)}T23:59:59`);
  const days = (due.getTime() - Date.now()) / 86400000;
  if (days < 0) return 'overdue';
  if (days <= 30) return 'soon';
  return 'ok';
}

export const ArticleView: React.FC<IArticleViewProps> = ({ service, path, node, index, subpages, canEdit, onChanged }) => {
  const [page, setPage] = React.useState<IKbPage | undefined>();
  const [error, setError] = React.useState<string | undefined>();
  const [showSource, setShowSource] = React.useState(false);
  const [showVersions, setShowVersions] = React.useState(false);
  const [reloadToken, setReloadToken] = React.useState(0);
  const [restored, setRestored] = React.useState<string | undefined>();
  const [access, setAccess] = React.useState<IAccessInfo | undefined>();
  const [showAccess, setShowAccess] = React.useState(false);
  const [accessToken, setAccessToken] = React.useState(0);

  // Lesekreis der Seite ermitteln (eigene Berechtigungen auf Seite oder Bereich)
  React.useEffect(() => {
    let cancelled = false;
    setAccess(undefined);
    service.getAccess(path).then(
      (a) => !cancelled && setAccess(a),
      () => !cancelled && setAccess({ restricted: false, canManage: false })
    );
    return () => {
      cancelled = true;
    };
  }, [service, path, accessToken]);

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

  // Aktiven Abschnitt im Inhaltsverzeichnis markieren (Scroll-Spy)
  const [activeId, setActiveId] = React.useState<string | undefined>();
  React.useEffect(() => {
    if (!rendered || typeof IntersectionObserver === 'undefined') return;
    const ids = rendered.headings.filter((h) => h.level <= 3).map((h) => h.id);
    const els = ids.map((id) => document.getElementById(id)).filter((e): e is HTMLElement => !!e);
    if (els.length === 0) return;
    setActiveId(els[0].id);
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible.length > 0) setActiveId(visible[0].target.id);
      },
      { rootMargin: '0px 0px -70% 0px' }
    );
    els.forEach((e) => observer.observe(e));
    return () => observer.disconnect();
  }, [rendered, showSource]);

  const scrollTo = (id: string): void => {
    setActiveId(id);
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  if (error) {
    return <MessageBar messageBarType={MessageBarType.error}>{strings.ErrorPrefix}{error}</MessageBar>;
  }
  if (!page || !rendered) {
    return <Spinner label={strings.Loading} className={styles.spinner} />;
  }

  const fm = page.frontmatter;
  const review = reviewState(fm.reviewBy ? String(fm.reviewBy) : undefined);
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
        {showAccess && access && (
          <AccessPanel
            service={service}
            pagePath={path}
            folderTitle={index.folders.get(dirname(path))?.title}
            access={access}
            onDismiss={() => setShowAccess(false)}
            onChanged={() => {
              setAccessToken((t) => t + 1);
              onChanged();
            }}
          />
        )}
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
          <section className={styles.asideCard} aria-labelledby="kb-toc-title">
            <h2 id="kb-toc-title" className={styles.asideTitle}>{strings.OnThisPage}</h2>
            <nav aria-labelledby="kb-toc-title">
              <ul className={styles.toc}>
                {headings.map((h) => (
                  <li key={h.id}>
                    <button
                      type="button"
                      className={`${styles.tocItem} ${h.level === 3 ? styles.tocSub : ''} ${activeId === h.id ? styles.tocActive : ''}`}
                      aria-current={activeId === h.id ? 'location' : undefined}
                      onClick={() => scrollTo(h.id)}
                    >
                      {h.text}
                    </button>
                  </li>
                ))}
              </ul>
            </nav>
          </section>
        )}
        <section className={styles.asideCard} aria-labelledby="kb-access-title">
          <h2 id="kb-access-title" className={styles.asideTitle}>{strings.AccessTitle}</h2>
          {!access ? (
            <Spinner size={SpinnerSize.small} />
          ) : (
            <>
              <div className={styles.accessState}>
                <PropIcon d={access.restricted ? 'M4 7V5a4 4 0 0 1 8 0v2M3 7h10v7H3ZM8 10v1.5' : 'M8 14.5a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13ZM1.5 8h13M8 1.5c-2 2.2-2 10.8 0 13M8 1.5c2 2.2 2 10.8 0 13'} />
                <div>
                  <div className={styles.accessStateTitle}>{access.restricted ? strings.AccessRestricted : strings.AccessPublic}</div>
                  <div className={styles.propSub}>
                    {access.restricted
                      ? describeScope(access, dirname(path), (p) => index.folders.get(p)?.title ?? p)
                      : strings.AccessPublicHint}
                  </div>
                  {access.restricted && access.entries && access.entries.length > 0 && (
                    <div className={styles.propSub}>
                      {access.entries.slice(0, 3).map((e) => e.title).join(', ')}
                      {access.entries.length > 3 ? ` +${access.entries.length - 3}` : ''}
                    </div>
                  )}
                </div>
              </div>
              {node?.label && (
                <div className={styles.labelRow}>
                  <span className={styles.metaSmall}>{strings.SensitivityLabel}</span>
                  <span className={styles.labelBadge} title={strings.SensitivityLabelHint}>
                    <svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round">
                      <path d="M8 1.5 13.5 4v4c0 3.2-2.4 5.6-5.5 6.5C4.9 13.6 2.5 11.2 2.5 8V4Z" />
                    </svg>
                    {node.label}
                  </span>
                </div>
              )}
              {access.canManage && (
                <button type="button" className={`${styles.secondaryButton} ${styles.accessButton}`} onClick={() => setShowAccess(true)}>
                  {strings.AccessManage}
                </button>
              )}
            </>
          )}
        </section>
        <section className={styles.asideCard} aria-labelledby="kb-props-title">
          <h2 id="kb-props-title" className={styles.asideTitle}>{strings.Properties}</h2>
          <dl className={styles.props}>
            {fm.owner && (
              <div className={styles.prop}>
                <PropIcon d="M8 8.2a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM2.5 14c.4-2.8 2.7-4.3 5.5-4.3s5.1 1.5 5.5 4.3" />
                <dt>{strings.Owner}</dt>
                <dd>{fm.owner}</dd>
              </div>
            )}
            {tags.length > 0 && (
              <div className={styles.prop}>
                <PropIcon d="M2 2.5h5.3l6.2 6.2-4.8 4.8L2.5 7.3ZM5 5.2v.1" />
                <dt>{strings.Tags}</dt>
                <dd className={styles.tagList}>
                  {tags.map((t) => (
                    <a key={t} className={styles.tagBadge} href={routeHash({ kind: 'search', query: t })}>{t}</a>
                  ))}
                </dd>
              </div>
            )}
            {fm.reviewBy && (
              <div className={styles.prop}>
                <PropIcon d="M2.5 3.5h11v10h-11ZM2.5 6.5h11M5.5 2v3M10.5 2v3" />
                <dt>{strings.ReviewBy}</dt>
                <dd>
                  {formatDate(String(fm.reviewBy))}{' '}
                  {review === 'overdue' && <span className={`${styles.statusBadge} ${styles.statusDanger}`}>{strings.ReviewOverdue}</span>}
                  {review === 'soon' && <span className={`${styles.statusBadge} ${styles.statusWarning}`}>{strings.ReviewSoon}</span>}
                </dd>
              </div>
            )}
            {node?.modified && (
              <div className={styles.prop}>
                <PropIcon d="M8 14.5a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13ZM8 4.5V8l2.5 1.5" />
                <dt>{strings.LastChanged}</dt>
                <dd>
                  {formatDate(node.modified)}
                  {node.editor && <span className={styles.propSub}>{node.editor}</span>}
                </dd>
              </div>
            )}
          </dl>
        </section>
      </aside>
    </div>
  );
};
