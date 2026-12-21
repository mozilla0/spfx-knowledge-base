import * as React from 'react';
import * as strings from 'KnowledgeBaseWebPartStrings';
import styles from './KnowledgeBase.module.scss';
import type { IKbNode } from '../../../shared/types';
import { fmt, routeHash } from './util';

export interface ITreeNavProps {
  root: IKbNode;
  currentPath?: string;
  /** Pfad der Startseite (oberste index.md bzw. erste Seite). */
  homePath?: string;
  homeTitle: string;
  pageCount: number;
  libraryTitle: string;
}

function matches(node: IKbNode, filter: string): boolean {
  if (!filter) return true;
  if (node.title.toLowerCase().includes(filter)) return true;
  return node.children.some((c) => matches(c, filter));
}

function containsPath(node: IKbNode, path?: string): boolean {
  if (!path) return false;
  if (node.pagePath === path || node.path === path) return true;
  return node.children.some((c) => containsPath(c, path));
}

const PageIcon: React.FC = () => (
  <svg className={styles.treeIcon} width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round">
    <path d="M3.5 1.5h6l3 3v10h-9Z" />
    <path d="M9.5 1.5v3h3" />
  </svg>
);

const FolderIcon: React.FC<{ open: boolean }> = ({ open }) => (
  <svg className={styles.treeIcon} width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round">
    {open ? (
      <path d="M1.5 12.5V4a1 1 0 0 1 1-1h3.6l1.6 1.6h5.3a1 1 0 0 1 1 1V7M1.5 12.5l2-5h11l-2 5Z" />
    ) : (
      <path d="M1.5 4a1 1 0 0 1 1-1h3.6l1.6 1.6h5.8a1 1 0 0 1 1 1v6.9a1 1 0 0 1-1 1H2.5a1 1 0 0 1-1-1Z" />
    )}
  </svg>
);

const Chevron: React.FC<{ open: boolean }> = ({ open }) => (
  <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" style={{ transform: open ? 'rotate(90deg)' : undefined }}>
    <path d="M4 2.5 7.5 6 4 9.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const TreeNav: React.FC<ITreeNavProps> = ({ root, currentPath, homePath, homeTitle, pageCount, libraryTitle }) => {
  const [filter, setFilter] = React.useState('');
  const [toggled, setToggled] = React.useState<Record<string, boolean>>({});
  const f = filter.trim().toLowerCase();
  const navRef = React.useRef<HTMLElement>(null);

  // Aktive Seite im (eigenständig scrollenden) Baum sichtbar halten
  React.useEffect(() => {
    const nav = navRef.current;
    const el = nav?.querySelector('[aria-current="page"]') as HTMLElement | null;
    if (!nav || !el) return;
    const nr = nav.getBoundingClientRect();
    const er = el.getBoundingClientRect();
    if (er.top < nr.top + 48 || er.bottom > nr.bottom) {
      nav.scrollTop += er.top - nr.top - nr.height / 3;
    }
  }, [currentPath]);

  const isOpen = (node: IKbNode): boolean => {
    if (f) return true;
    if (toggled[node.path] !== undefined) return toggled[node.path];
    return containsPath(node, currentPath);
  };

  const renderNodes = (nodes: IKbNode[], level: number): React.ReactNode => (
    <ul className={level === 1 ? styles.treeList : styles.treeGroup} role={level === 1 ? 'tree' : 'group'} aria-label={level === 1 ? strings.Home : undefined}>
      {nodes.filter((n) => matches(n, f)).map((n) => {
        const target = n.isFolder ? n.pagePath : n.path;
        const active = !!target && target === currentPath;
        const hasChildren = n.isFolder && n.children.length > 0;
        const open = hasChildren && isOpen(n);
        return (
          <li key={n.path} role="treeitem" aria-expanded={hasChildren ? open : undefined} aria-selected={active} aria-level={level}>
            <div className={`${styles.treeItem} ${active ? styles.treeItemActive : ''}`}>
              {hasChildren ? (
                <button
                  type="button"
                  className={styles.treeToggle}
                  tabIndex={-1}
                  aria-label={`${open ? strings.Collapse : strings.Expand}: ${n.title}`}
                  onClick={() => setToggled({ ...toggled, [n.path]: !open })}
                >
                  <Chevron open={open} />
                </button>
              ) : (
                <span className={styles.treeSpacer} />
              )}
              {n.isFolder ? <FolderIcon open={open} /> : <PageIcon />}
              {target ? (
                <a href={routeHash({ kind: 'page', path: target })} aria-current={active ? 'page' : undefined} className={n.isFolder ? styles.treeFolder : undefined}>
                  {n.title}
                </a>
              ) : (
                <button type="button" className={styles.treeFolderButton} onClick={() => setToggled({ ...toggled, [n.path]: !open })}>
                  {n.title}
                </button>
              )}
            </div>
            {open && renderNodes(n.children, level + 1)}
          </li>
        );
      })}
    </ul>
  );

  return (
    <nav ref={navRef} className={styles.tree} aria-label={strings.Home}>
      <div className={styles.treeFilter}>
        <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
          <circle cx="6.8" cy="6.8" r="4.8" />
          <path d="M10.4 10.4 14.5 14.5" />
        </svg>
        <input
          id="kb-tree-filter"
          aria-label={strings.FilterPages}
          placeholder={strings.FilterPages}
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
      </div>
      {!f && (
        <div className={`${styles.treeItem} ${styles.treeHome} ${currentPath === homePath ? styles.treeItemActive : ''}`}>
          <span className={styles.treeHomeIcon} aria-hidden="true">
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round">
              <path d="M2 7.2 8 2.2l6 5V14H9.8v-4H6.2v4H2Z" />
            </svg>
          </span>
          <a href={routeHash({ kind: 'home' })} aria-current={currentPath === homePath ? 'page' : undefined}>
            {homeTitle}
          </a>
        </div>
      )}
      {renderNodes(root.children.filter((n) => n.path !== homePath), 1)}
      <p className={styles.treeFooter}>{fmt(strings.PagesCount, pageCount)} · {libraryTitle}</p>
    </nav>
  );
};
