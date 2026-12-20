import * as React from 'react';
import * as strings from 'KnowledgeBaseWebPartStrings';
import {
  Panel,
  PanelType,
  Spinner,
  MessageBar,
  MessageBarType,
  Dialog,
  DialogType,
  DialogFooter,
  PrimaryButton,
  DefaultButton
} from '@fluentui/react';
import styles from './KnowledgeBase.module.scss';
import type { KbService, IKbVersion } from '../services/KbService';
import { parseFrontmatter } from '../../../shared/frontmatter';
import { renderMarkdown } from '../../../shared/markdown';
import { blockChanges, diffStats, frontmatterChanges, sideBySideRows, unifiedRows } from '../../../shared/versionDiff';
import { calloutLabels, fmt, formatDate, resolveWiki, type IKbIndex } from './util';

export interface IVersionPanelProps {
  service: KbService;
  index: IKbIndex;
  path: string;
  canEdit: boolean;
  onDismiss: () => void;
  onRestored: (label: string) => void;
}

type View = 'unified' | 'side' | 'rendered';

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  return `${formatDate(iso)} ${d.toLocaleTimeString('de-CH', { hour: '2-digit', minute: '2-digit' })}`;
}

export const VersionPanel: React.FC<IVersionPanelProps> = ({ service, index, path, canEdit, onDismiss, onRestored }) => {
  const [versions, setVersions] = React.useState<IKbVersion[] | undefined>();
  const [error, setError] = React.useState<string | undefined>();
  const [fromId, setFromId] = React.useState<number | undefined>();
  const [toId, setToId] = React.useState<number | undefined>();
  const [texts, setTexts] = React.useState<Record<number, string>>({});
  const [view, setView] = React.useState<View>('side');
  const [restoreCandidate, setRestoreCandidate] = React.useState<IKbVersion | undefined>();
  const [restoring, setRestoring] = React.useState(false);

  React.useEffect(() => {
    let cancelled = false;
    service.getVersions(path).then(
      (list) => {
        if (cancelled) return;
        setVersions(list);
        if (list.length > 0) setToId(list[0].id);
        if (list.length > 1) setFromId(list[1].id);
      },
      (e: Error) => !cancelled && setError(e.message)
    );
    return () => {
      cancelled = true;
    };
  }, [service, path]);

  // Inhalte der gewählten Versionen laden (mit Cache)
  React.useEffect(() => {
    if (!versions) return;
    for (const id of [fromId, toId]) {
      if (id === undefined || texts[id] !== undefined) continue;
      const v = versions.find((x) => x.id === id);
      if (!v) continue;
      service.readVersionText(path, v).then(
        (t) => setTexts((prev) => ({ ...prev, [id]: t })),
        (e: Error) => setError(e.message)
      );
    }
  }, [versions, fromId, toId]);

  const byId = (id?: number): IKbVersion | undefined => versions?.find((v) => v.id === id);
  const from = byId(fromId);
  const to = byId(toId);
  const fromText = fromId !== undefined ? texts[fromId] : undefined;
  const toText = toId !== undefined ? texts[toId] : undefined;

  const comparison = React.useMemo(() => {
    if (fromText === undefined || toText === undefined) return undefined;
    const a = parseFrontmatter(fromText);
    const b = parseFrontmatter(toText);
    return {
      fields: frontmatterChanges(a.data, b.data),
      stats: diffStats(a.body, b.body),
      unified: view === 'unified' ? unifiedRows(a.body, b.body) : [],
      side: view === 'side' ? sideBySideRows(a.body, b.body) : [],
      blocks: view === 'rendered' ? blockChanges(a.body, b.body) : [],
      same: a.body === b.body
    };
  }, [fromText, toText, view]);

  const renderBlock = (md: string): string =>
    renderMarkdown(
      md,
      {
        pagePath: path,
        libraryUrl: service.libraryUrl,
        resolveWiki: (t) => resolveWiki(index, t),
        pageExists: (p) => index.byPath.has(p)
      },
      calloutLabels
    ).html;

  const doRestore = async (): Promise<void> => {
    if (!restoreCandidate) return;
    setRestoring(true);
    try {
      await service.restoreVersion(path, restoreCandidate.label, fmt(strings.RestoredNote, restoreCandidate.label));
      const label = restoreCandidate.label;
      setRestoreCandidate(undefined);
      onRestored(label);
      // Liste neu laden
      const list = await service.getVersions(path);
      setTexts({});
      setVersions(list);
      setToId(list[0]?.id);
      setFromId(list[1]?.id);
    } catch (e) {
      setError((e as Error).message);
      setRestoreCandidate(undefined);
    } finally {
      setRestoring(false);
    }
  };

  const versionOptions = (versions ?? []).map((v) => (
    <option key={v.id} value={v.id}>
      {fmt(strings.VersionLabel, v.label)} · {formatDateTime(v.created)}{v.isCurrent ? ` (${strings.CurrentVersion})` : ''}
    </option>
  ));

  return (
    <Panel
      isOpen
      type={PanelType.extraLarge}
      headerText={strings.VersionHistory}
      closeButtonAriaLabel={strings.Close}
      onDismiss={onDismiss}
      isLightDismiss
    >
      {error && <MessageBar messageBarType={MessageBarType.error} onDismiss={() => setError(undefined)}>{strings.ErrorPrefix}{error}</MessageBar>}
      {!versions && !error && <Spinner label={strings.Loading} className={styles.spinner} />}
      {versions && (
        <div className={styles.versionLayout}>
          <section className={styles.versionList} aria-label={strings.VersionHistory}>
            <p className={styles.metaSmall}>{strings.VersionsHint}</p>
            {versions.length < 2 && <p>{strings.NoVersions}</p>}
            <ol className={styles.versionItems}>
              {versions.map((v, i) => {
                const selected = v.id === fromId || v.id === toId;
                return (
                  <li key={v.id} className={`${styles.versionItem} ${selected ? styles.versionItemSelected : ''}`}>
                    <div className={styles.versionHead}>
                      <b>{fmt(strings.VersionLabel, v.label)}</b>
                      {v.isCurrent && <span className={styles.chip}>{strings.CurrentVersion}</span>}
                    </div>
                    <div className={styles.metaSmall}>{formatDateTime(v.created)}{v.author ? ` · ${v.author}` : ''}</div>
                    {v.note && <p className={styles.versionNote}>{v.note}</p>}
                    <div className={styles.versionActions}>
                      {!v.isCurrent && (
                        <button type="button" className={styles.linkButton} onClick={() => { setFromId(v.id); setToId(versions[0].id); }}>
                          {strings.CompareWithCurrent}
                        </button>
                      )}
                      {i < versions.length - 1 && (
                        <button type="button" className={styles.linkButton} onClick={() => { setFromId(versions[i + 1].id); setToId(v.id); }}>
                          {strings.ComparePrevious}
                        </button>
                      )}
                      {canEdit && !v.isCurrent && (
                        <button type="button" className={styles.linkButton} onClick={() => setRestoreCandidate(v)}>
                          {strings.Restore}
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          </section>

          {versions.length >= 2 && (
            <section className={styles.compare} aria-label={strings.Compare}>
              <div className={styles.compareBar}>
                <label className={styles.compareSelect}>
                  <span className={styles.fieldLabel}>{strings.CompareFrom}</span>
                  <select className={styles.input} value={fromId} onChange={(e) => setFromId(Number(e.target.value))}>{versionOptions}</select>
                </label>
                <label className={styles.compareSelect}>
                  <span className={styles.fieldLabel}>{strings.CompareTo}</span>
                  <select className={styles.input} value={toId} onChange={(e) => setToId(Number(e.target.value))}>{versionOptions}</select>
                </label>
                <div role="group" aria-label={strings.Compare} className={styles.segmented}>
                  {(['side', 'unified', 'rendered'] as View[]).map((m) => (
                    <button key={m} type="button" aria-pressed={view === m} className={view === m ? styles.segActive : undefined} onClick={() => setView(m)}>
                      {m === 'side' ? strings.ViewSideBySide : m === 'unified' ? strings.ViewUnified : strings.ViewRendered}
                    </button>
                  ))}
                </div>
              </div>

              {from && to && (
                <h3 className={styles.compareTitle}>
                  {fmt(strings.CompareTitle, from.label, to.label)}
                  {comparison && (
                    <span className={styles.diffStats}>
                      <span className={styles.statAdd}>+{comparison.stats.added}</span> <span className={styles.statDel}>−{comparison.stats.removed}</span>
                    </span>
                  )}
                </h3>
              )}

              {!comparison && <Spinner label={strings.Loading} className={styles.spinner} />}

              {comparison && comparison.fields.length > 0 && (
                <div className={styles.fieldChanges}>
                  <p className={styles.asideTitle}>{strings.PropertiesChanged}</p>
                  <table className={styles.table}>
                    <tbody>
                      {comparison.fields.map((f) => (
                        <tr key={f.key}>
                          <th scope="row">{f.key}</th>
                          <td><del className={styles.inlineDel}>{f.from ?? '–'}</del></td>
                          <td><ins className={styles.inlineAdd}>{f.to ?? '–'}</ins></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {comparison && comparison.same && <MessageBar>{strings.NoChanges}</MessageBar>}

              {comparison && !comparison.same && view === 'unified' && (
                <div className={styles.diffWrap}>
                  <table className={styles.diffTable}>
                    <colgroup><col className={styles.diffNoCol} /><col className={styles.diffNoCol} /><col /></colgroup>
                    <tbody>
                      {comparison.unified.map((r, i) =>
                        r.kind === 'skip' ? (
                          <tr key={i} className={styles.diffSkip}><td colSpan={3}>⋯ {fmt(strings.LinesHidden, r.skipped ?? 0)}</td></tr>
                        ) : (
                          <tr key={i} className={r.kind === 'add' ? styles.diffAdd : r.kind === 'del' ? styles.diffDel : undefined}>
                            <td className={styles.diffNo}>{r.oldNo ?? ''}</td>
                            <td className={styles.diffNo}>{r.newNo ?? ''}</td>
                            <td className={styles.diffText}><span aria-hidden="true">{r.kind === 'add' ? '+ ' : r.kind === 'del' ? '− ' : '  '}</span>{r.text}</td>
                          </tr>
                        )
                      )}
                    </tbody>
                  </table>
                </div>
              )}

              {comparison && !comparison.same && view === 'side' && (
                <div className={styles.diffWrap}>
                  <table className={styles.diffTable}>
                    <colgroup><col className={styles.diffNoCol} /><col /><col className={styles.diffNoCol} /><col /></colgroup>
                    <thead>
                      <tr>
                        <th colSpan={2}>{from ? fmt(strings.VersionLabel, from.label) : ''}</th>
                        <th colSpan={2}>{to ? fmt(strings.VersionLabel, to.label) : ''}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {comparison.side.map((r, i) =>
                        r.skipped !== undefined ? (
                          <tr key={i} className={styles.diffSkip}><td colSpan={4}>⋯ {fmt(strings.LinesHidden, r.skipped)}</td></tr>
                        ) : (
                          <tr key={i}>
                            <td className={styles.diffNo}>{r.left?.no ?? ''}</td>
                            <td className={`${styles.diffText} ${r.left?.kind === 'del' ? styles.diffDel : !r.left ? styles.diffEmpty : ''}`}>{r.left?.text ?? ''}</td>
                            <td className={styles.diffNo}>{r.right?.no ?? ''}</td>
                            <td className={`${styles.diffText} ${r.right?.kind === 'add' ? styles.diffAdd : !r.right ? styles.diffEmpty : ''}`}>{r.right?.text ?? ''}</td>
                          </tr>
                        )
                      )}
                    </tbody>
                  </table>
                </div>
              )}

              {comparison && !comparison.same && view === 'rendered' && (
                <div className={styles.renderedDiff}>
                  {comparison.blocks.map((b, i) => (
                    <div
                      key={i}
                      className={`${styles.markdown} ${b.kind === 'add' ? styles.blockAdd : b.kind === 'del' ? styles.blockDel : styles.blockSame}`}
                      dangerouslySetInnerHTML={{ __html: renderBlock(b.markdown) }}
                    />
                  ))}
                </div>
              )}
            </section>
          )}
        </div>
      )}

      <Dialog
        hidden={!restoreCandidate}
        onDismiss={() => !restoring && setRestoreCandidate(undefined)}
        dialogContentProps={{
          type: DialogType.normal,
          title: strings.Restore,
          subText: restoreCandidate ? fmt(strings.RestoreConfirm, restoreCandidate.label) : ''
        }}
      >
        <DialogFooter>
          <PrimaryButton onClick={() => doRestore()} disabled={restoring} text={restoring ? strings.Saving : strings.Restore} />
          <DefaultButton onClick={() => setRestoreCandidate(undefined)} disabled={restoring} text={strings.Cancel} />
        </DialogFooter>
      </Dialog>
    </Panel>
  );
};
