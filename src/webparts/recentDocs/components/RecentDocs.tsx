import * as React from 'react';
import * as strings from 'KnowledgeBaseWebPartStrings';
import { Spinner, MessageBar, MessageBarType, PrimaryButton } from '@fluentui/react';
import styles from './RecentDocs.module.scss';
import type { KbService } from '../../knowledgeBase/services/KbService';
import type { IRecentDoc } from '../../../shared/types';
import { dirname, humanize } from '../../../shared/paths';

export interface IRecentDocsProps {
  service?: KbService;
  error?: string;
  title: string;
  count: number;
  kbPageUrl: string;
  showFollowed: boolean;
  isDarkTheme: boolean;
  onConfigure: () => void;
}

type Tab = 'all' | 'followed';

const LOCAL_KEY = 'wissenswerk:followed';

function fmt(t: string, ...a: (string | number)[]): string {
  return t.replace(/\{(\d+)\}/g, (_m, i: string) => String(a[Number(i)] ?? ''));
}

/** «vor 5 Min.», «vor 3 Std.», «gestern», sonst Datum. */
function relativeTime(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  const min = Math.round((Date.now() - d.getTime()) / 60000);
  if (min < 1) return strings.TimeJustNow;
  if (min < 60) return fmt(strings.TimeMinutes, min);
  const h = Math.round(min / 60);
  if (h < 24) return fmt(strings.TimeHours, h);
  if (h < 48) return strings.TimeYesterday;
  const days = Math.round(h / 24);
  if (days < 7) return fmt(strings.TimeDays, days);
  return d.toLocaleDateString('de-CH', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function initials(name: string): string {
  const parts = name.replace(/\(.*?\)/g, '').trim().split(/\s+/);
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase() || '?';
}

function readLocal(): string[] {
  try {
    return JSON.parse(window.localStorage.getItem(LOCAL_KEY) ?? '[]') as string[];
  } catch {
    return [];
  }
}

function writeLocal(list: string[]): void {
  try {
    window.localStorage.setItem(LOCAL_KEY, JSON.stringify(list));
  } catch {
    // Speicher nicht verfügbar
  }
}

export default function RecentDocs(props: IRecentDocsProps): React.ReactElement {
  const { service, error, count, kbPageUrl, showFollowed, isDarkTheme, onConfigure } = props;
  const [tab, setTab] = React.useState<Tab>('all');
  const [docs, setDocs] = React.useState<IRecentDoc[] | undefined>();
  const [followed, setFollowed] = React.useState<string[]>([]);
  /** true, wenn das Folgen über SharePoint nicht verfügbar ist und lokal gespeichert wird. */
  const [localOnly, setLocalOnly] = React.useState(false);
  const [loadError, setLoadError] = React.useState<string | undefined>();
  const [busy, setBusy] = React.useState<string | undefined>();

  React.useEffect(() => {
    if (!service) return;
    let cancelled = false;
    setDocs(undefined);
    // Für «Gefolgt» mehr Einträge laden, damit nach dem Filtern genug übrig bleiben
    service.getRecent(showFollowed ? Math.max(count * 5, 50) : count).then(
      (d) => !cancelled && setDocs(d),
      (e: Error) => !cancelled && setLoadError(e.message)
    );
    if (showFollowed) {
      service.getFollowedPeople().then(
        (f) => !cancelled && setFollowed(f),
        () => {
          if (cancelled) return;
          setLocalOnly(true);
          setFollowed(readLocal());
        }
      );
    }
    return () => {
      cancelled = true;
    };
  }, [service, count, showFollowed]);

  const toggleFollow = async (email: string): Promise<void> => {
    if (!service || !email) return;
    const isFollowing = followed.indexOf(email) >= 0;
    const next = isFollowing ? followed.filter((e) => e !== email) : followed.concat(email);
    setBusy(email);
    try {
      if (localOnly) writeLocal(next);
      else await service.setFollowing(email, !isFollowing);
      setFollowed(next);
    } catch {
      // Fallback auf lokale Speicherung, falls die Social-API blockiert ist
      setLocalOnly(true);
      writeLocal(next);
      setFollowed(next);
    } finally {
      setBusy(undefined);
    }
  };

  const rootClass = `${styles.recent} ${isDarkTheme ? styles.dark : ''}`;
  const pageUrl = (kbPageUrl || window.location.href.split('#')[0]).split('#')[0];
  const hrefFor = (path: string): string => `${pageUrl}#/kb/${path.split('/').map(encodeURIComponent).join('/')}`;

  if (!service) {
    return (
      <section className={rootClass}>
        <div className={styles.empty}>
          <p>{error ? `${strings.ErrorPrefix}${error}` : strings.NotConfigured}</p>
          <PrimaryButton text={strings.Configure} onClick={onConfigure} />
        </div>
      </section>
    );
  }

  const followedSet = new Set(followed);
  const list = (docs ?? []).filter((d) => tab === 'all' || followedSet.has(d.editorEmail)).slice(0, count);
  const followedCount = (docs ?? []).filter((d) => followedSet.has(d.editorEmail)).length;

  return (
    <section className={rootClass} aria-labelledby="kb-recent-title">
      <header className={styles.header}>
        <h2 id="kb-recent-title" className={styles.title}>{props.title || strings.RecentDefaultTitle}</h2>
        {showFollowed && (
          <div role="tablist" aria-label={props.title || strings.RecentDefaultTitle} className={styles.tabs}>
            <button role="tab" type="button" aria-selected={tab === 'all'} className={tab === 'all' ? styles.tabActive : styles.tab} onClick={() => setTab('all')}>
              {strings.RecentTabAll}
            </button>
            <button role="tab" type="button" aria-selected={tab === 'followed'} className={tab === 'followed' ? styles.tabActive : styles.tab} onClick={() => setTab('followed')}>
              {strings.RecentTabFollowed}
              {followed.length > 0 && <span className={styles.count}>{followedCount}</span>}
            </button>
          </div>
        )}
      </header>

      {loadError && <MessageBar messageBarType={MessageBarType.error}>{strings.ErrorPrefix}{loadError}</MessageBar>}
      {!docs && !loadError && <Spinner className={styles.spinner} label={strings.Loading} />}

      {docs && list.length === 0 && (
        <p className={styles.emptyText}>{tab === 'followed' ? (followed.length ? strings.RecentFollowedEmpty : strings.RecentFollowNobody) : strings.RecentEmpty}</p>
      )}

      {docs && list.length > 0 && (
        <ul className={styles.list}>
          {list.map((d) => {
            const isFollowing = followedSet.has(d.editorEmail);
            const crumbs = dirname(d.path).split('/').filter((p) => !!p).map(humanize).join(' › ');
            return (
              <li key={d.path} className={styles.item}>
                <svg className={styles.icon} width="20" height="20" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round">
                  <path d="M3.5 1.5h6l3 3v10h-9Z" />
                  <path d="M9.5 1.5v3h3M5.5 8h5M5.5 10.5h5M5.5 13h3" />
                </svg>
                <div className={styles.body}>
                  <div className={styles.titleRow}>
                    <a className={styles.docLink} href={hrefFor(d.path)}>{d.title}</a>
                    {d.label && (
                      <span className={styles.label} title={strings.SensitivityLabelHint}>{d.label}</span>
                    )}
                  </div>
                  {crumbs && <div className={styles.crumbs}>{crumbs}</div>}
                  <div className={styles.meta}>
                    <span className={styles.avatar} aria-hidden="true">{initials(d.editorName)}</span>
                    <span>{d.editorName}</span>
                    <span aria-hidden="true">·</span>
                    <time dateTime={d.modified} title={new Date(d.modified).toLocaleString('de-CH')}>{relativeTime(d.modified)}</time>
                    {showFollowed && d.editorEmail && (
                      <button
                        type="button"
                        className={isFollowing ? styles.followActive : styles.follow}
                        aria-pressed={isFollowing}
                        disabled={busy === d.editorEmail}
                        onClick={() => toggleFollow(d.editorEmail)}
                        title={isFollowing ? fmt(strings.RecentUnfollow, d.editorName) : fmt(strings.RecentFollow, d.editorName)}
                      >
                        {isFollowing ? strings.RecentFollowing : strings.RecentFollowShort}
                      </button>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {localOnly && showFollowed && <p className={styles.note}>{strings.RecentLocalFollowNote}</p>}
    </section>
  );
}
