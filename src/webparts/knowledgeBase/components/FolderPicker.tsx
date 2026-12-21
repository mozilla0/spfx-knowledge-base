import * as React from 'react';
import * as strings from 'KnowledgeBaseWebPartStrings';
import styles from './KnowledgeBase.module.scss';
import type { IKbNode } from '../../../shared/types';
import { humanize, joinPath, slugify } from '../../../shared/paths';

export interface IFolderPickerProps {
  /** Stammknoten des Seitenbaums. */
  root: IKbNode;
  /** Gewählter Ordnerpfad ('' = oberste Ebene). */
  value: string;
  onChange: (path: string) => void;
  id?: string;
}

const Chevron: React.FC<{ open: boolean }> = ({ open }) => (
  <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" style={{ transform: open ? 'rotate(90deg)' : undefined }}>
    <path d="M4 2.5 7.5 6 4 9.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const FolderIcon: React.FC = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round">
    <path d="M1.5 4a1 1 0 0 1 1-1h3.6l1.6 1.6h5.8a1 1 0 0 1 1 1v6.9a1 1 0 0 1-1 1H2.5a1 1 0 0 1-1-1Z" />
  </svg>
);

function folders(node: IKbNode): IKbNode[] {
  return node.children.filter((c) => c.isFolder);
}

function matches(node: IKbNode, f: string): boolean {
  return node.title.toLowerCase().includes(f) || node.path.toLowerCase().includes(f) || folders(node).some((c) => matches(c, f));
}

/** Titelpfad eines Ordners, z. B. «M365 › Exchange Online». */
function titlePath(root: IKbNode, path: string): string {
  if (!path) return strings.RootFolder;
  const out: string[] = [];
  let node: IKbNode | undefined = root;
  let acc = '';
  for (const part of path.split('/')) {
    acc = acc ? `${acc}/${part}` : part;
    node = node ? folders(node).find((c) => c.path === acc) : undefined;
    out.push(node?.title ?? humanize(part));
  }
  return out.join(' › ');
}

/**
 * Ordnerauswahl als aufklappbarer Baum – mit Suche und der Möglichkeit,
 * einen neuen Unterbereich anzulegen (entsteht beim Speichern).
 */
export const FolderPicker: React.FC<IFolderPickerProps> = ({ root, value, onChange, id }) => {
  const [open, setOpen] = React.useState(false);
  const [filter, setFilter] = React.useState('');
  const [toggled, setToggled] = React.useState<Record<string, boolean>>({});
  const [newName, setNewName] = React.useState('');
  const boxRef = React.useRef<HTMLDivElement>(null);
  const searchRef = React.useRef<HTMLInputElement>(null);
  const f = filter.trim().toLowerCase();

  // Schliessen bei Klick ausserhalb
  React.useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent): void => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    window.setTimeout(() => searchRef.current?.focus(), 0);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  const isOpen = (n: IKbNode): boolean => {
    if (f) return true;
    if (toggled[n.path] !== undefined) return toggled[n.path];
    return !!value && (value === n.path || value.startsWith(`${n.path}/`));
  };

  const pick = (path: string): void => {
    onChange(path);
    setOpen(false);
    setFilter('');
  };

  const addSubfolder = (): void => {
    const slug = slugify(newName);
    if (!newName.trim()) return;
    pick(joinPath(value, slug));
    setNewName('');
  };

  const renderNodes = (nodes: IKbNode[], depth: number): React.ReactNode =>
    nodes
      .filter((n) => matches(n, f))
      .map((n) => {
        const children = folders(n);
        const expanded = children.length > 0 && isOpen(n);
        const selected = n.path === value;
        return (
          <li key={n.path} role="none">
            <div className={`${styles.pickerRow} ${selected ? styles.pickerRowSelected : ''}`} style={{ paddingLeft: 4 + depth * 18 }}>
              {children.length > 0 ? (
                <button
                  type="button"
                  className={styles.treeToggle}
                  aria-label={`${expanded ? strings.Collapse : strings.Expand}: ${n.title}`}
                  aria-expanded={expanded}
                  onClick={() => setToggled({ ...toggled, [n.path]: !expanded })}
                >
                  <Chevron open={expanded} />
                </button>
              ) : (
                <span className={styles.treeSpacer} />
              )}
              <button type="button" role="treeitem" aria-selected={selected} className={styles.pickerItem} onClick={() => pick(n.path)}>
                <FolderIcon />
                <span>{n.title}</span>
                {n.title.toLowerCase() !== n.name.toLowerCase() && <span className={styles.pickerPath}>{n.name}</span>}
              </button>
            </div>
            {expanded && <ul role="group">{renderNodes(children, depth + 1)}</ul>}
          </li>
        );
      });

  const exists = (path: string): boolean => {
    let node: IKbNode | undefined = root;
    let acc = '';
    for (const part of path.split('/').filter((p) => !!p)) {
      acc = acc ? `${acc}/${part}` : part;
      node = node ? folders(node).find((c) => c.path === acc) : undefined;
      if (!node) return false;
    }
    return true;
  };

  return (
    <div className={styles.picker} ref={boxRef}>
      <button
        id={id}
        type="button"
        className={`${styles.input} ${styles.pickerButton}`}
        aria-haspopup="tree"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <FolderIcon />
        <span className={styles.pickerValue}>{titlePath(root, value)}</span>
        {value && !exists(value) && <span className={styles.chip}>{strings.NewFolderBadge}</span>}
        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>
      </button>
      {open && (
        <div
          className={styles.pickerPopup}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation();
              setOpen(false);
            }
          }}
        >
          <input
            ref={searchRef}
            className={styles.input}
            placeholder={strings.FolderSearchPlaceholder}
            aria-label={strings.FolderSearchPlaceholder}
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
          <ul className={styles.pickerTree} role="tree" aria-label={strings.ParentLabel}>
            {!f && (
              <li role="none">
                <div className={`${styles.pickerRow} ${value === '' ? styles.pickerRowSelected : ''}`} style={{ paddingLeft: 4 }}>
                  <span className={styles.treeSpacer} />
                  <button type="button" role="treeitem" aria-selected={value === ''} className={styles.pickerItem} onClick={() => pick('')}>
                    <FolderIcon />
                    <span>{strings.RootFolder}</span>
                  </button>
                </div>
              </li>
            )}
            {renderNodes(folders(root), f ? 0 : 1)}
          </ul>
          <div className={styles.pickerNew}>
            <span className={styles.fieldLabel}>{`${strings.NewSubfolderIn} ${titlePath(root, value)}`}</span>
            <div className={styles.pickerNewRow}>
              <input
                className={styles.input}
                placeholder={strings.NewSubfolderPlaceholder}
                aria-label={strings.NewSubfolderPlaceholder}
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addSubfolder();
                  }
                }}
              />
              <button type="button" className={styles.secondaryButton} onClick={addSubfolder} disabled={!newName.trim()}>
                {strings.NewSubfolderAdd}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
