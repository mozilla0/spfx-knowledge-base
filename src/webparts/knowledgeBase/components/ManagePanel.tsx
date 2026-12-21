import * as React from 'react';
import * as strings from 'KnowledgeBaseWebPartStrings';
import { Panel, PanelType, PrimaryButton, DefaultButton, MessageBar, MessageBarType, Spinner, SpinnerSize } from '@fluentui/react';
import styles from './KnowledgeBase.module.scss';
import type { IKbNode } from '../../../shared/types';
import { dirname, slugify } from '../../../shared/paths';
import type { KbService } from '../services/KbService';
import {
  applyPageChange,
  countPages,
  currentName,
  deletePage,
  findBacklinks,
  isSection,
  planChange,
  validateChange,
  type IPageChange,
  type IPageChangeResult
} from '../services/pageOps';
import { FolderPicker } from './FolderPicker';
import { fmt, type IKbIndex } from './util';

export type ManageMode = 'rename' | 'move' | 'delete';

export interface IManagePanelProps {
  mode: ManageMode;
  service: KbService;
  index: IKbIndex;
  root: IKbNode;
  pagePath: string;
  node: IKbNode;
  onDismiss: () => void;
  /** Nach erfolgreicher Änderung: neuer Seitenpfad bzw. undefined nach dem Löschen. */
  onDone: (newPath: string | undefined) => void;
}

/** Umbenennen, Verschieben und Löschen einer Seite oder eines ganzen Bereichs. */
export const ManagePanel: React.FC<IManagePanelProps> = ({ mode, service, index, root, pagePath, node, onDismiss, onDone }) => {
  const section = isSection(node);
  const isRoot = section && !node.path;
  const base = { pagePath, node };
  const pageCount = section ? countPages(node) : 1;

  const [title, setTitle] = React.useState(node.title);
  const [name, setName] = React.useState(currentName(base));
  const [nameTouched, setNameTouched] = React.useState(false);
  const [parent, setParent] = React.useState(dirname(section ? node.path : pagePath));
  const [busy, setBusy] = React.useState(false);
  const [progress, setProgress] = React.useState<[number, number] | undefined>();
  const [error, setError] = React.useState<string | undefined>();
  const [result, setResult] = React.useState<IPageChangeResult | undefined>();
  const [backlinks, setBacklinks] = React.useState<string[] | undefined>();
  const [scan, setScan] = React.useState<[number, number]>([0, 0]);

  // Name aus dem Titel vorschlagen, solange er nicht von Hand geändert wurde
  React.useEffect(() => {
    if (mode === 'rename' && !nameTouched && !isRoot) setName(slugify(title));
  }, [title, nameTouched, mode, isRoot]);

  // Vor dem Löschen: Seiten suchen, die hierher verlinken
  React.useEffect(() => {
    if (mode !== 'delete' || isRoot) return;
    let cancelled = false;
    findBacklinks(service, index, base, (d, t) => !cancelled && setScan([d, t])).then(
      (hits) => !cancelled && setBacklinks(hits),
      () => !cancelled && setBacklinks([])
    );
    return () => {
      cancelled = true;
    };
  }, [mode, service, index, pagePath]);

  const change: IPageChange =
    mode === 'rename'
      ? { ...base, title: title.trim(), name: isRoot ? undefined : slugify(name) }
      : { ...base, parent };
  const plan = planChange(change);
  const invalid = mode === 'delete' ? undefined : validateChange(change, index);
  const unchanged =
    mode === 'rename' ? plan.from === plan.to && title.trim() === node.title : plan.from === plan.to;

  const titleOf = (p: string): string => index.byPath.get(p)?.title ?? p;
  const heading =
    mode === 'rename'
      ? section ? strings.RenameSection : strings.RenamePage
      : mode === 'move'
        ? section ? strings.MoveSection : strings.MovePage
        : section ? strings.DeleteSection : strings.DeletePage;

  const run = async (): Promise<void> => {
    setBusy(true);
    setError(undefined);
    try {
      if (mode === 'delete') {
        await deletePage(service, base);
        onDone(undefined);
        return;
      }
      const note =
        mode === 'rename'
          ? fmt(strings.NoteRenamed, plan.from === plan.to ? node.title : plan.from, plan.from === plan.to ? title.trim() : plan.to)
          : fmt(strings.NoteMoved, plan.from, plan.to);
      const res = await applyPageChange(service, index, change, note, (d, t) => setProgress([d, t]));
      setResult(res);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
      setProgress(undefined);
    }
  };

  const footer = (): JSX.Element => {
    if (result) {
      return (
        <div className={styles.actions}>
          <PrimaryButton text={strings.GoToPage} onClick={() => onDone(result.newPagePath)} />
        </div>
      );
    }
    const disabled = busy || !!invalid || (mode !== 'delete' && unchanged) || (mode === 'delete' && (isRoot || !backlinks)) || (mode === 'rename' && !title.trim());
    return (
      <div className={styles.actions}>
        <PrimaryButton
          className={mode === 'delete' ? styles.dangerButton : undefined}
          onClick={() => run()}
          disabled={disabled}
        >
          {busy ? (
            <Spinner size={SpinnerSize.xSmall} label={strings.Working} labelPosition="right" />
          ) : mode === 'delete' ? (
            strings.DeleteButton
          ) : mode === 'move' ? (
            strings.Move
          ) : (
            strings.Rename
          )}
        </PrimaryButton>
        <DefaultButton text={strings.Cancel} onClick={onDismiss} disabled={busy} />
      </div>
    );
  };

  return (
    <Panel
      isOpen
      type={PanelType.medium}
      headerText={heading}
      closeButtonAriaLabel={strings.Close}
      onDismiss={() => (result ? onDone(result.newPagePath) : !busy && onDismiss())}
      onRenderFooterContent={footer}
      isFooterAtBottom
    >
      <div className={styles.accessPanel}>
        {error && <MessageBar messageBarType={MessageBarType.error} onDismiss={() => setError(undefined)}>{strings.ErrorPrefix}{error}</MessageBar>}

        {result ? (
          <>
            <MessageBar messageBarType={MessageBarType.success}>
              {result.updated.length ? fmt(strings.ChangeDone, result.updated.length) : strings.ChangeDoneNone}
            </MessageBar>
            {result.updated.length > 0 && (
              <ul className={styles.manageList}>
                {result.updated.map((p) => <li key={p} className={styles.mono}>{p}</li>)}
              </ul>
            )}
            {result.failed.length > 0 && (
              <MessageBar messageBarType={MessageBarType.warning}>
                {strings.ChangeFailed}
                <ul className={styles.manageList}>
                  {result.failed.map((f) => <li key={f.path}><span className={styles.mono}>{f.path}</span> – {f.message}</li>)}
                </ul>
              </MessageBar>
            )}
          </>
        ) : mode === 'delete' ? (
          isRoot ? (
            <MessageBar messageBarType={MessageBarType.warning}>{strings.DeleteRootLocked}</MessageBar>
          ) : (
            <>
              <p>{section ? fmt(strings.DeleteSectionConfirm, node.title, pageCount) : fmt(strings.DeleteConfirm, node.title)}</p>
              {!backlinks ? (
                <Spinner size={SpinnerSize.small} label={fmt(strings.BacklinksSearching, scan[0], scan[1])} labelPosition="right" />
              ) : backlinks.length === 0 ? (
                <p className={styles.metaSmall}>{strings.BacklinksNone}</p>
              ) : (
                <MessageBar messageBarType={MessageBarType.warning}>
                  {fmt(strings.BacklinksFound, backlinks.length)}
                  <ul className={styles.manageList}>
                    {backlinks.slice(0, 15).map((p) => <li key={p}>{titleOf(p)} <span className={styles.mono}>{p}</span></li>)}
                    {backlinks.length > 15 && <li>…</li>}
                  </ul>
                </MessageBar>
              )}
            </>
          )
        ) : (
          <>
            {mode === 'rename' && (
              <>
                <div>
                  <label htmlFor="kb-manage-title" className={styles.fieldLabel}>{strings.ManageTitleLabel}</label>
                  <input id="kb-manage-title" className={styles.input} value={title} disabled={busy} onChange={(e) => setTitle(e.target.value)} autoFocus />
                </div>
                {isRoot ? (
                  <p className={styles.metaSmall}>{strings.RootLocked}</p>
                ) : (
                  <div>
                    <label htmlFor="kb-manage-name" className={styles.fieldLabel}>{strings.FileNameLabel}</label>
                    <input
                      id="kb-manage-name"
                      className={`${styles.input} ${styles.mono}`}
                      value={name}
                      disabled={busy}
                      onChange={(e) => {
                        setNameTouched(true);
                        setName(e.target.value);
                      }}
                      onBlur={() => setName(slugify(name))}
                    />
                    <p className={styles.metaSmall}>{strings.FileNameHint}</p>
                  </div>
                )}
              </>
            )}
            {mode === 'move' && (
              <div>
                <label htmlFor="kb-manage-target" className={styles.fieldLabel}>{strings.MoveTarget}</label>
                <FolderPicker id="kb-manage-target" root={root} value={parent} onChange={setParent} />
              </div>
            )}
            {!isRoot && plan.from !== plan.to && (
              <p className={styles.metaSmall}>
                {fmt(strings.NewAddress, '')}
                <span className={styles.mono}>{plan.newPagePath}</span>
              </p>
            )}
            {section && !isRoot && <p className={styles.metaSmall}>{fmt(strings.SectionMoveHint, pageCount)}</p>}
            {invalid && <MessageBar messageBarType={MessageBarType.warning}>{invalid}</MessageBar>}
            {progress && <Spinner size={SpinnerSize.small} label={fmt(strings.Adjusting, progress[0], progress[1])} labelPosition="right" />}
            <MessageBar>{strings.LinksAdjustedHint}</MessageBar>
          </>
        )}
      </div>
    </Panel>
  );
};
