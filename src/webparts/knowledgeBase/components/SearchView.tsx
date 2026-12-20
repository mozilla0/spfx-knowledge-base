import * as React from 'react';
import * as strings from 'KnowledgeBaseWebPartStrings';
import { Spinner, MessageBar, MessageBarType } from '@fluentui/react';
import styles from './KnowledgeBase.module.scss';
import type { ISearchHit } from '../../../shared/types';
import type { KbService } from '../services/KbService';
import { crumbs, fmt, formatDate, navigate, routeHash, type IKbIndex } from './util';

export interface ISearchViewProps {
  service: KbService;
  index: IKbIndex;
  query: string;
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function localSearch(index: IKbIndex, query: string): ISearchHit[] {
  const terms = query.toLowerCase().split(/\s+/).filter((t) => !!t);
  return index.pages
    .map((n) => {
      const path = (n.isFolder ? n.pagePath : n.path) ?? n.path;
      const hay = `${n.title} ${path}`.toLowerCase();
      return { n, path, score: terms.filter((t) => hay.includes(t)).length };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 50)
    .map(({ n, path }) => ({ path, title: n.title, summaryHtml: escapeHtml(path), modified: n.modified }));
}

export const SearchView: React.FC<ISearchViewProps> = ({ service, index, query }) => {
  const [input, setInput] = React.useState(query);
  const [hits, setHits] = React.useState<ISearchHit[] | undefined>();
  const [fallback, setFallback] = React.useState(false);
  const [error, setError] = React.useState<string | undefined>();

  React.useEffect(() => {
    setInput(query);
    if (!query.trim()) {
      setHits([]);
      return;
    }
    let cancelled = false;
    setHits(undefined);
    setError(undefined);
    service.search(query).then(
      (res) => {
        if (cancelled) return;
        if (res.length === 0) {
          setFallback(true);
          setHits(localSearch(index, query));
        } else {
          setFallback(false);
          setHits(res);
        }
      },
      (e: Error) => {
        if (cancelled) return;
        setError(e.message);
        setFallback(true);
        setHits(localSearch(index, query));
      }
    );
    return () => {
      cancelled = true;
    };
  }, [service, query]);

  const submit = (e: React.FormEvent): void => {
    e.preventDefault();
    navigate({ kind: 'search', query: input.trim() });
  };

  return (
    <div className={styles.search}>
      <form onSubmit={submit} className={styles.searchForm} role="search">
        <label htmlFor="kb-search" className={styles.fieldLabel}>{strings.SearchPlaceholder}</label>
        <div className={styles.searchRow}>
          <input id="kb-search" className={`${styles.input} ${styles.searchInput}`} value={input} onChange={(e) => setInput(e.target.value)} autoFocus />
          <button type="submit" className={styles.primaryButton}>{strings.Search}</button>
        </div>
        <p className={styles.metaSmall}>{hits ? fmt(strings.SearchResults, hits.length) + ' · ' : ''}{strings.SearchHint}</p>
      </form>
      {error && <MessageBar messageBarType={MessageBarType.warning}>{strings.ErrorPrefix}{error}</MessageBar>}
      {fallback && hits && hits.length > 0 && <MessageBar>{strings.SearchFallback}</MessageBar>}
      {!hits && <Spinner label={strings.Loading} className={styles.spinner} />}
      {hits && query && hits.length === 0 && <p>{strings.SearchNoResults}</p>}
      {hits && (
        <div className={styles.results}>
          {hits.map((h) => (
            <article key={h.path} className={styles.result}>
              <div className={styles.metaSmall}>{crumbs(index, h.path).map((c) => c.title).join(' › ') || strings.Home}</div>
              <h2 className={styles.resultTitle}>
                <a href={routeHash({ kind: 'page', path: h.path })}>{h.title}</a>
              </h2>
              <p className={styles.resultSummary} dangerouslySetInnerHTML={{ __html: h.summaryHtml }} />
              {h.modified && <div className={styles.metaSmall}>{fmt(strings.ChangedOn, formatDate(h.modified))}</div>}
            </article>
          ))}
        </div>
      )}
    </div>
  );
};
