import * as React from 'react';
import * as strings from 'KnowledgeBaseWebPartStrings';
import styles from './KnowledgeBase.module.scss';
import type { IKbNode } from '../../../shared/types';
import { fmt, routeHash } from './util';

export interface ITreeNavProps {
  root: IKbNode;
  currentPath?: string;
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

const Chevron: React.FC<{ open: boolean }> = ({ open }) => (
  <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" style={{ transform: open ? 'rotate(90deg)' : undefined }}>
    <path d="M4 2.5 7.5 6 4 9.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const TreeNav: React.FC<ITreeNavProps> = ({ root, currentPath, pageCount, libraryTitle }) => {
  const [filter, setFilter] = React.useState('');
  const [toggled, setToggled] = React.useState<Record<string, boolean>>({});
  const f = filter.trim().toLowerCase();

  const isOpen = (node: IKbNode): boolean => {
    if (f) return true;
    if (toggled[node.path] !== undefined) return toggled[node.path];
    return containsPath(node, currentPath);
  };

  const renderNodes = (nodes: IKbNode[]): React.ReactNode => (
    <ul className={styles.treeList}>
      {nodes.filter((n) => matches(n, f)).map((n) => {
        const target = n.isFolder ? n.pagePath : n.path;
        const active = !!target && target === currentPath;
        const open = n.isFolder && isOpen(n);
        return (
          <li key={n.path}>
            <div className={`${styles.treeItem} ${active ? styles.treeItemActive : ''}`}>
              {n.isFolder && n.children.length > 0 ? (
                <button
                  type="button"
                  className={styles.treeToggle}
                  aria-expanded={open}
                  aria-label={`${open ? strings.Collapse : strings.Expand}: ${n.title}`}
                  onClick={() => setToggled({ ...toggled, [n.path]: !open })}
                >
                  <Chevron open={open} />
                </button>
              ) : (
                <span className={styles.treeSpacer} />
              )}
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
            {open && n.children.length > 0 && renderNodes(n.children)}
          </li>
        );
      })}
    </ul>
  );

  return (
    <nav className={styles.tree} aria-label={strings.Home}>
      <label htmlFor="kb-tree-filter" className={styles.fieldLabel}>{strings.FilterPages}</label>
      <input
        id="kb-tree-filter"
        className={styles.input}
        placeholder={strings.FilterPlaceholder}
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
      />
      {renderNodes(root.children)}
      <p className={styles.treeFooter}>{fmt(strings.PagesCount, pageCount)} · {libraryTitle}</p>
    </nav>
  );
};
