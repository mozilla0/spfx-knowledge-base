import * as React from 'react';
import * as strings from 'KnowledgeBaseWebPartStrings';
import { Spinner, MessageBar, MessageBarType, PrimaryButton, DefaultButton, ContextualMenu, DirectionalHint } from '@fluentui/react';
import styles from './KnowledgeBase.module.scss';
import type { IKnowledgeBaseProps } from './IKnowledgeBaseProps';
import type { IKbNode } from '../../../shared/types';
import { TreeNav } from './TreeNav';
import { DemoInstaller } from './DemoInstaller';
import { ArticleView } from './ArticleView';
import { Editor } from './Editor';
import { SearchView } from './SearchView';
import { ManagePanel, type ManageMode } from './ManagePanel';
import { buildIndex, crumbs, folderOfPage, navigate, parseRoute, routeHash, type Route } from './util';

// Import-Assistent (JSZip, Turndown) erst bei Bedarf laden
const ImportWizard = React.lazy(() =>
  import(/* webpackChunkName: 'kb-confluence-import' */ './ImportWizard').then((m) => ({ default: m.ImportWizard }))
);

const HomeIcon: React.FC = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round">
    <path d="M2 7.2 8 2.2l6 5V14H9.8v-4H6.2v4H2Z" />
  </svg>
);

const CrumbSep: React.FC = () => (
  <svg className={styles.crumbSep} width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
    <path d="M4.5 2.5 8 6l-3.5 3.5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

function useRoute(): Route {
  const [route, setRoute] = React.useState<Route>(() => parseRoute(window.location.hash));
  React.useEffect(() => {
    const onHash = (): void => setRoute(parseRoute(window.location.hash));
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  return route;
}

function firstPage(root: IKbNode): string | undefined {
  if (root.pagePath) return root.pagePath;
  for (const c of root.children) {
    const p = c.isFolder ? firstPage(c) : c.path;
    if (p) return p;
  }
  return undefined;
}

export default function KnowledgeBase(props: IKnowledgeBaseProps): React.ReactElement {
  const { service, initError, title, libraryTitle, showTree, onConfigure, isDarkTheme } = props;
  const rootClass = `${styles.knowledgeBase} ${isDarkTheme ? styles.dark : ''}`;
  const route = useRoute();
  const [tree, setTree] = React.useState<IKbNode | undefined>();
  const [error, setError] = React.useState<string | undefined>(initError);
  const [canEdit, setCanEdit] = React.useState(false);
  const [reload, setReload] = React.useState(0);
  const [query, setQuery] = React.useState('');
  const [searchOpen, setSearchOpen] = React.useState(false);
  const rootRef = React.useRef<HTMLElement>(null);
  const moreRef = React.useRef<HTMLButtonElement>(null);
  const [menuOpen, setMenuOpen] = React.useState(false);
  const [manage, setManage] = React.useState<{ mode: ManageMode; path: string } | undefined>();
  const routeKey = window.location.hash;

  // Beim Wechsel der Seite zum Anfang des Webparts springen, falls man weiter unten war
  React.useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    if (el.getBoundingClientRect().top < 0) el.scrollIntoView({ block: 'start' });
  }, [routeKey]);
  const searchRef = React.useRef<HTMLInputElement>(null);

  // Suchfeld fokussieren, sobald es aufgeklappt ist
  React.useEffect(() => {
    if (searchOpen) searchRef.current?.focus();
  }, [searchOpen]);

  React.useEffect(() => {
    if (!service) return;
    let cancelled = false;
    setError(undefined);
    service.loadTree().then(
      (t) => !cancelled && setTree(t),
      (e: Error) => !cancelled && setError(e.message)
    );
    service.canEdit().then((v) => !cancelled && setCanEdit(v), () => undefined);
    return () => {
      cancelled = true;
    };
  }, [service, reload]);

  const index = React.useMemo(() => (tree ? buildIndex(tree) : undefined), [tree]);

  if (!service) {
    return (
      <section className={rootClass}>
        <div className={styles.placeholder}>
          <p>{initError ? `${strings.ErrorPrefix}${initError}` : strings.NotConfigured}</p>
          <PrimaryButton text={strings.Configure} onClick={onConfigure} />
        </div>
      </section>
    );
  }

  if (error) {
    return (
      <section className={rootClass}>
        <MessageBar messageBarType={MessageBarType.error} actions={<DefaultButton text={strings.Retry} onClick={() => setReload(reload + 1)} />}>
          {strings.ErrorPrefix}{error}
        </MessageBar>
      </section>
    );
  }

  if (!tree || !index) {
    return (
      <section className={rootClass}>
        <Spinner label={strings.Loading} className={styles.spinner} />
      </section>
    );
  }

  const currentPath =
    route.kind === 'page' || route.kind === 'edit' ? route.path : route.kind === 'home' ? firstPage(tree) : undefined;
  const node = currentPath ? index.byPath.get(currentPath) : undefined;
  const subpages = node?.isFolder ? node.children : [];
  const refresh = (): void => setReload(reload + 1);
  const newParent = currentPath ? folderOfPage(currentPath) : '';

  const homePath = firstPage(tree);
  const atHome = route.kind === 'home' || (route.kind === 'page' && currentPath === homePath);
  const extraCrumb =
    route.kind === 'edit'
      ? `${strings.Edit}: ${node?.title ?? ''}`
      : route.kind === 'new'
        ? strings.NewPage
        : route.kind === 'search'
          ? strings.Search
          : route.kind === 'import'
            ? strings.ConfluenceImport
            : undefined;

  const submitSearch = (e: React.FormEvent): void => {
    e.preventDefault();
    if (query.trim()) navigate({ kind: 'search', query: query.trim() });
  };

  let main: React.ReactNode;
  if (route.kind === 'edit' || route.kind === 'new') {
    main = (
      <Editor
        key={route.kind === 'edit' ? route.path : `new:${route.parent}`}
        service={service}
        index={index}
        libraryTitle={libraryTitle}
        path={route.kind === 'edit' ? route.path : undefined}
        parent={route.kind === 'new' ? route.parent : undefined}
        onSaved={(p) => {
          refresh();
          navigate({ kind: 'page', path: p });
        }}
      />
    );
  } else if (route.kind === 'search') {
    main = <SearchView service={service} index={index} query={route.query} />;
  } else if (route.kind === 'import') {
    main = (
      <React.Suspense fallback={<Spinner label={strings.Loading} className={styles.spinner} />}>
        <ImportWizard service={service} onImported={refresh} />
      </React.Suspense>
    );
  } else if (currentPath && (node || route.kind === 'page')) {
    main = node ? (
      <ArticleView service={service} path={currentPath} node={node} index={index} subpages={subpages} canEdit={canEdit} onChanged={refresh} />
    ) : (
      <MessageBar messageBarType={MessageBarType.warning}>{strings.PageNotFound}</MessageBar>
    );
  } else {
    main = <DemoInstaller service={service} canEdit={canEdit} onInstalled={refresh} />;
  }

  const isEditing = route.kind === 'edit' || route.kind === 'new';
  const showSide = showTree && !isEditing && route.kind !== 'import';

  return (
    <section ref={rootRef} className={rootClass}>
      <div className={styles.commandBar}>
        <nav aria-label={strings.Breadcrumb} className={styles.breadcrumb}>
          <ol>
            <li>
              <a
                href={routeHash({ kind: 'home' })}
                className={`${styles.crumbHome} ${atHome ? styles.crumbHomeActive : ''}`}
                aria-current={atHome ? 'page' : undefined}
                title={strings.BackToStart}
              >
                <HomeIcon />
                <span>{title || strings.Home}</span>
              </a>
            </li>
            {currentPath && !atHome && (route.kind === 'page' || route.kind === 'edit') &&
              crumbs(index, currentPath).map((c, i) => (
                <li key={i}>
                  <CrumbSep />
                  {c.path ? <a href={routeHash({ kind: 'page', path: c.path })}>{c.title}</a> : <span>{c.title}</span>}
                </li>
              ))}
            {node && !atHome && route.kind === 'page' && (
              <li>
                <CrumbSep />
                <span className={styles.crumbCurrent} aria-current="page">{node.title}</span>
              </li>
            )}
            {extraCrumb && (
              <li>
                <CrumbSep />
                <span className={styles.crumbCurrent} aria-current="page">{extraCrumb}</span>
              </li>
            )}
          </ol>
        </nav>
        <form
          className={`${styles.quickSearch} ${searchOpen ? styles.quickSearchOpen : ''}`}
          role="search"
          onSubmit={submitSearch}
        >
          <button
            type={searchOpen ? 'submit' : 'button'}
            className={styles.searchToggle}
            aria-label={strings.Search}
            title={strings.Search}
            aria-expanded={searchOpen}
            onClick={(e) => {
              if (!searchOpen) {
                e.preventDefault();
                setSearchOpen(true);
              }
            }}
          >
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
              <circle cx="6.8" cy="6.8" r="4.8" />
              <path d="M10.4 10.4 14.5 14.5" />
            </svg>
          </button>
          <input
            ref={searchRef}
            aria-label={strings.SearchPlaceholder}
            placeholder={strings.SearchPlaceholder}
            className={styles.searchField}
            value={query}
            tabIndex={searchOpen ? 0 : -1}
            aria-hidden={!searchOpen}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setQuery('');
                setSearchOpen(false);
              }
            }}
            onBlur={() => {
              if (!query.trim()) setSearchOpen(false);
            }}
          />
        </form>
        {canEdit && !isEditing && (
          <>
            {currentPath && node && route.kind !== 'search' && route.kind !== 'import' && (
              <>
                <a className={styles.primaryButton} href={routeHash({ kind: 'edit', path: currentPath })}>{strings.Edit}</a>
                <button
                  ref={moreRef}
                  type="button"
                  className={`${styles.secondaryButton} ${styles.moreButton}`}
                  aria-label={strings.ManageMore}
                  title={strings.ManageMore}
                  aria-haspopup="menu"
                  aria-expanded={menuOpen}
                  onClick={() => setMenuOpen(!menuOpen)}
                >
                  <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" fill="currentColor">
                    <circle cx="3.5" cy="8" r="1.3" />
                    <circle cx="8" cy="8" r="1.3" />
                    <circle cx="12.5" cy="8" r="1.3" />
                  </svg>
                </button>
                {menuOpen && (
                  <ContextualMenu
                    target={moreRef}
                    directionalHint={DirectionalHint.bottomRightEdge}
                    onDismiss={() => setMenuOpen(false)}
                    items={[
                      { key: 'rename', text: strings.Rename, onClick: () => setManage({ mode: 'rename', path: currentPath }) },
                      {
                        key: 'move',
                        text: strings.Move,
                        disabled: !!node.isFolder && !node.path,
                        onClick: () => setManage({ mode: 'move', path: currentPath })
                      },
                      {
                        key: 'delete',
                        text: strings.Delete,
                        disabled: !!node.isFolder && !node.path,
                        onClick: () => setManage({ mode: 'delete', path: currentPath })
                      }
                    ]}
                  />
                )}
              </>
            )}
            <a className={styles.secondaryButton} href={routeHash({ kind: 'new', parent: newParent })}>+ {strings.NewPage}</a>
            <a className={styles.secondaryButton} href={routeHash({ kind: 'import' })}>{strings.ConfluenceImport}</a>
          </>
        )}
      </div>
      <div className={styles.body}>
        {showSide && <TreeNav root={tree} currentPath={currentPath} homePath={homePath} homeTitle={title || strings.Home} pageCount={index.pages.length} libraryTitle={libraryTitle} />}
        <main className={styles.main}>{main}</main>
      </div>
      {manage && index.byPath.get(manage.path) && (
        <ManagePanel
          mode={manage.mode}
          service={service}
          index={index}
          root={tree}
          pagePath={manage.path}
          node={index.byPath.get(manage.path) as IKbNode}
          onDismiss={() => setManage(undefined)}
          onDone={(p) => {
            setManage(undefined);
            refresh();
            navigate(p ? { kind: 'page', path: p } : { kind: 'home' });
          }}
        />
      )}
    </section>
  );
}
