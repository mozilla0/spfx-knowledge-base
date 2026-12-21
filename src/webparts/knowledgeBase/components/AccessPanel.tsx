import * as React from 'react';
import * as strings from 'KnowledgeBaseWebPartStrings';
import { Panel, PanelType, PrimaryButton, DefaultButton, MessageBar, MessageBarType, Spinner, SpinnerSize } from '@fluentui/react';
import styles from './KnowledgeBase.module.scss';
import type { KbService } from '../services/KbService';
import type { AccessRole, IAccessEntry, IAccessInfo, IPeopleResult } from '../../../shared/types';
import { dirname, isIndexFile, basename } from '../../../shared/paths';
import { fmt } from './util';

export interface IAccessPanelProps {
  service: KbService;
  /** Pfad der angezeigten Seite. */
  pagePath: string;
  /** Titel des Bereichs, in dem die Seite liegt (für «ganzer Bereich»). */
  folderTitle?: string;
  access: IAccessInfo;
  onDismiss: () => void;
  onChanged: () => void;
}

type Scope = 'page' | 'folder';
type Entry = IAccessEntry & { spGroupId?: number };

/**
 * Lesekreis einer Seite oder eines ganzen Bereichs festlegen.
 * Öffentlich = Berechtigungen der Bibliothek erben; eingeschränkt = eigene Berechtigungen.
 */
export const AccessPanel: React.FC<IAccessPanelProps> = ({ service, pagePath, folderTitle, access, onDismiss, onChanged }) => {
  // Bei index.md ist die Seite der Bereich selbst
  const pageIsSection = isIndexFile(basename(pagePath));
  const folderPath = dirname(pagePath);
  const [scope, setScope] = React.useState<Scope>(access.scope?.kind ?? (pageIsSection && folderPath ? 'folder' : 'page'));
  const [restricted, setRestricted] = React.useState(access.restricted);
  const [entries, setEntries] = React.useState<Entry[]>(access.entries ?? []);
  const [query, setQuery] = React.useState('');
  const [results, setResults] = React.useState<IPeopleResult[]>([]);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | undefined>();

  // Personensuche mit kurzer Verzögerung
  React.useEffect(() => {
    if (query.trim().length < 2) {
      setResults([]);
      return;
    }
    const t = window.setTimeout(() => {
      service.searchPeople(query.trim()).then(setResults, () => setResults([]));
    }, 250);
    return () => window.clearTimeout(t);
  }, [query, service]);

  const add = (p: IPeopleResult): void => {
    if (!entries.some((e) => e.key === p.key)) {
      setEntries([...entries, { principalId: 0, key: p.key, title: p.title, isGroup: p.isGroup, role: 'read', spGroupId: p.spGroupId }]);
    }
    setQuery('');
    setResults([]);
  };

  const setRole = (key: string, role: AccessRole): void => setEntries(entries.map((e) => (e.key === key ? { ...e, role } : e)));
  const remove = (key: string): void => setEntries(entries.filter((e) => e.key !== key));

  const save = async (): Promise<void> => {
    setSaving(true);
    setError(undefined);
    const isFolder = scope === 'folder';
    const target = isFolder ? folderPath : pagePath;
    try {
      // Wechsel des Umfangs: alten Lesekreis zuerst aufheben
      if (access.scope && (access.scope.path !== target || access.scope.kind !== scope)) {
        await service.resetAccess(access.scope.path, access.scope.kind === 'folder');
      }
      if (restricted) {
        await service.setRestrictedAccess(target, isFolder, entries);
      } else if (access.scope) {
        await service.resetAccess(target, isFolder);
      }
      onChanged();
      onDismiss();
    } catch (e) {
      setError((e as Error).message);
      setSaving(false);
    }
  };

  const scopeLabel = scope === 'folder' ? fmt(strings.AccessScopeFolder, folderTitle ?? folderPath) : strings.AccessScopePage;

  return (
    <Panel isOpen type={PanelType.medium} headerText={strings.AccessManage} closeButtonAriaLabel={strings.Close} onDismiss={onDismiss}
      onRenderFooterContent={() => (
        <div className={styles.actions}>
          <PrimaryButton onClick={() => save()} disabled={saving}>
            {saving ? <Spinner size={SpinnerSize.xSmall} label={strings.Saving} labelPosition="right" /> : strings.Save}
          </PrimaryButton>
          <DefaultButton text={strings.Cancel} onClick={onDismiss} disabled={saving} />
        </div>
      )}
      isFooterAtBottom
    >
      <div className={styles.accessPanel}>
        {error && <MessageBar messageBarType={MessageBarType.error} onDismiss={() => setError(undefined)}>{strings.ErrorPrefix}{error}</MessageBar>}

        {folderPath && (
          <fieldset className={styles.accessFieldset}>
            <legend className={styles.asideTitle}>{strings.AccessScope}</legend>
            {!pageIsSection && (
              <label className={styles.radioRow}>
                <input type="radio" name="kb-scope" checked={scope === 'page'} onChange={() => setScope('page')} />
                <span>{strings.AccessScopePage}</span>
              </label>
            )}
            <label className={styles.radioRow}>
              <input type="radio" name="kb-scope" checked={scope === 'folder'} onChange={() => setScope('folder')} />
              <span>{fmt(strings.AccessScopeFolder, folderTitle ?? folderPath)}</span>
            </label>
          </fieldset>
        )}

        <fieldset className={styles.accessFieldset}>
          <legend className={styles.asideTitle}>{strings.AccessWho}</legend>
          <label className={`${styles.choiceCard} ${!restricted ? styles.choiceCardActive : ''}`}>
            <input type="radio" name="kb-access" checked={!restricted} onChange={() => setRestricted(false)} />
            <span>
              <b>{strings.AccessPublic}</b>
              <span className={styles.metaSmall}>{strings.AccessPublicHint}</span>
            </span>
          </label>
          <label className={`${styles.choiceCard} ${restricted ? styles.choiceCardActive : ''}`}>
            <input type="radio" name="kb-access" checked={restricted} onChange={() => setRestricted(true)} />
            <span>
              <b>{strings.AccessRestricted}</b>
              <span className={styles.metaSmall}>{strings.AccessRestrictedHint}</span>
            </span>
          </label>
        </fieldset>

        {restricted && (
          <section>
            <label htmlFor="kb-people" className={styles.fieldLabel}>{strings.AccessAddPeople}</label>
            <div className={styles.picker}>
              <input
                id="kb-people"
                className={styles.input}
                placeholder={strings.AccessPeoplePlaceholder}
                value={query}
                autoComplete="off"
                onChange={(e) => setQuery(e.target.value)}
              />
              {results.length > 0 && (
                <ul className={`${styles.pickerPopup} ${styles.peopleResults}`} role="listbox">
                  {results.map((r) => (
                    <li key={r.key} role="option" aria-selected={false}>
                      <button type="button" className={styles.personRow} onClick={() => add(r)}>
                        <span className={styles.avatar} aria-hidden="true">{r.isGroup ? '#' : initials(r.title)}</span>
                        <span>
                          {r.title}
                          {r.description && <span className={styles.propSub}>{r.description}</span>}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <ul className={styles.accessList}>
              {entries.map((e) => (
                <li key={e.key} className={styles.accessEntry}>
                  <span className={styles.avatar} aria-hidden="true">{e.isGroup ? '#' : initials(e.title)}</span>
                  <span className={styles.accessName}>{e.title}</span>
                  <select
                    className={styles.input}
                    aria-label={fmt(strings.AccessRoleFor, e.title)}
                    value={e.role}
                    onChange={(ev) => setRole(e.key, ev.target.value as AccessRole)}
                  >
                    <option value="read">{strings.AccessRead}</option>
                    <option value="edit">{strings.AccessEdit}</option>
                  </select>
                  <button type="button" className={styles.toolButton} aria-label={fmt(strings.AccessRemove, e.title)} onClick={() => remove(e.key)}>
                    ✕
                  </button>
                </li>
              ))}
            </ul>
            {entries.length === 0 && <p className={styles.metaSmall}>{strings.AccessOnlyOwners}</p>}
          </section>
        )}

        <MessageBar>{fmt(strings.AccessInfo, scopeLabel)}</MessageBar>
      </div>
    </Panel>
  );
};

function initials(name: string): string {
  const parts = name.replace(/\(.*?\)/g, '').trim().split(/\s+/);
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase() || '?';
}
