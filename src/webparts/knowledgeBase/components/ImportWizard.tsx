import * as React from 'react';
import * as strings from 'KnowledgeBaseWebPartStrings';
import { PrimaryButton, DefaultButton, Spinner, MessageBar, MessageBarType, Checkbox, ProgressIndicator } from '@fluentui/react';
import styles from './KnowledgeBase.module.scss';
import { analyzeConfluenceZip, type IZipImportPlan } from '../../../shared/confluence/exportZip';
import { flattenPages, type IImportPage } from '../../../shared/confluence/plan';
import { joinPath, slugify } from '../../../shared/paths';
import type { KbService } from '../services/KbService';
import { fmt, routeHash } from './util';

export interface IImportWizardProps {
  service: KbService;
  onImported: () => void;
}

type Step = 1 | 2 | 3;

interface IRunState {
  done: number;
  total: number;
  imported: number;
  skipped: number;
  attachments: number;
  errors: string[];
  finished: boolean;
}

function depth(path: string): number {
  return path.split('/').length - (path.endsWith('/index.md') ? 2 : 1);
}

export const ImportWizard: React.FC<IImportWizardProps> = ({ service, onImported }) => {
  const [step, setStep] = React.useState<Step>(1);
  const [file, setFile] = React.useState<File | undefined>();
  const [target, setTarget] = React.useState('');
  const [withAttachments, setWithAttachments] = React.useState(true);
  const [overwrite, setOverwrite] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | undefined>();
  const [plan, setPlan] = React.useState<IZipImportPlan | undefined>();
  const [run, setRun] = React.useState<IRunState | undefined>();

  const analyze = async (): Promise<void> => {
    if (!file) return;
    setBusy(true);
    setError(undefined);
    try {
      const dir = target.trim().replace(/^\/+|\/+$/g, '').split('/').map((s) => slugify(s)).filter((s) => !!s).join('/');
      const p = await analyzeConfluenceZip(file, dir, service.libraryUrl, withAttachments);
      setPlan(p);
      setStep(2);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const start = async (): Promise<void> => {
    if (!plan) return;
    const pages = flattenPages(plan.pages);
    const total = pages.length + plan.attachments.length;
    const state: IRunState = { done: 0, total, imported: 0, skipped: 0, attachments: 0, errors: [], finished: false };
    setRun({ ...state });
    setStep(3);
    for (const page of pages) {
      try {
        const ok = await service.importPage(page.targetPath, page.markdown ?? '', page.title, overwrite);
        if (ok) state.imported++;
        else state.skipped++;
      } catch (e) {
        state.errors.push(`${page.title}: ${(e as Error).message}`);
      }
      state.done++;
      setRun({ ...state });
    }
    for (const att of plan.attachments) {
      try {
        const data = await plan.zip.file(att.source)?.async('arraybuffer');
        if (data) {
          await service.upload(att.target, data, true);
          state.attachments++;
        }
      } catch (e) {
        state.errors.push(`${att.source}: ${(e as Error).message}`);
      }
      state.done++;
      setRun({ ...state });
    }
    state.finished = true;
    setRun({ ...state });
    onImported();
  };

  const pages: IImportPage[] = plan ? flattenPages(plan.pages) : [];
  const warnings = pages.reduce((n, p) => n + p.warnings.length, 0);
  const firstPage = pages[0]?.targetPath;

  const stepClass = (s: Step): string =>
    s < step ? styles.stepDone : s === step ? styles.stepActive : styles.step;

  return (
    <div className={styles.import}>
      <h1 className={styles.title}>{strings.ImportTitle}</h1>
      <p className={styles.meta}>{strings.ImportIntro}</p>
      <ol className={styles.steps}>
        <li className={stepClass(1)}>{step > 1 ? '✓ ' : ''}1 {strings.ImportStepSource}</li>
        <li className={stepClass(2)}>{step > 2 ? '✓ ' : ''}2 {strings.ImportStepPreview}</li>
        <li className={stepClass(3)}>3 {strings.ImportStepRun}</li>
      </ol>

      {error && <MessageBar messageBarType={MessageBarType.error}>{strings.ErrorPrefix}{error}</MessageBar>}

      {step === 1 && (
        <section className={styles.panel}>
          <label className={styles.field}>
            <span className={styles.fieldLabel}>{strings.ImportZipLabel}</span>
            <input type="file" accept=".zip,application/zip" onChange={(e) => setFile(e.target.files?.[0])} />
          </label>
          <p className={styles.metaSmall}>{strings.ImportZipHelp}</p>
          <label className={styles.field}>
            <span className={styles.fieldLabel}>{strings.ImportTargetLabel}</span>
            <input className={styles.input} value={target} placeholder="it-betrieb" onChange={(e) => setTarget(e.target.value)} />
          </label>
          <Checkbox label={strings.ImportAttachments} checked={withAttachments} onChange={(_e, v) => setWithAttachments(!!v)} />
          <div className={styles.actions}>
            <PrimaryButton disabled={!file || busy} onClick={() => analyze()}>
              {busy ? <Spinner label={strings.ImportAnalyzing} labelPosition="right" /> : strings.ImportAnalyze}
            </PrimaryButton>
          </div>
        </section>
      )}

      {step === 2 && plan && (
        <div className={styles.importLayout}>
          <div className={styles.importSide}>
            <section className={styles.panel}>
              <div className={styles.metaSmall}>{strings.ImportTargetLabel}</div>
              <div className={styles.mono}>{joinPath(service.libraryUrl, target) || service.libraryUrl}</div>
              <Checkbox className={styles.checkbox} label={strings.ImportOverwrite} checked={overwrite} onChange={(_e, v) => setOverwrite(!!v)} />
            </section>
            <div className={styles.tiles}>
              <div className={styles.tile}><b>{pages.length}</b><span>{strings.ImportPages}</span></div>
              <div className={styles.tile}><b>{plan.attachments.length}</b><span>{strings.ImportAttachmentsCount}</span></div>
              <div className={`${styles.tile} ${warnings ? styles.tileWarn : ''}`}><b>{warnings}</b><span>{strings.ImportWarnings}</span></div>
            </div>
          </div>
          <section className={`${styles.panel} ${styles.importTable}`}>
            <div className={styles.panelHeader}>
              <h2 className={styles.sectionTitle}>{strings.ImportStepPreview}</h2>
              <span className={styles.metaSmall}>{strings.ImportStructureHint}</span>
            </div>
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr><th>{strings.ImportColPage}</th><th>{strings.ImportColPath}</th><th>{strings.ImportColStatus}</th></tr>
                </thead>
                <tbody>
                  {pages.map((p) => (
                    <tr key={p.id + p.targetPath}>
                      <td style={{ paddingLeft: 16 + depth(p.targetPath) * 16 }}>{p.title}</td>
                      <td className={styles.mono}>{p.targetPath}</td>
                      <td className={p.warnings.length ? styles.warnText : styles.okText}>
                        {p.warnings.length ? `⚠ ${p.warnings.join(', ')}` : `✓ ${strings.ImportOk}`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className={styles.panelFooter}>{strings.ImportUnknownMacroHint}</p>
          </section>
          <div className={styles.actionsWide}>
            <DefaultButton text={strings.Back} onClick={() => setStep(1)} />
            <PrimaryButton text={fmt(strings.ImportStart, pages.length)} onClick={() => start()} disabled={pages.length === 0} />
          </div>
        </div>
      )}

      {step === 3 && run && (
        <section className={styles.panel}>
          <ProgressIndicator
            label={run.finished ? fmt(strings.ImportDone, run.imported, run.skipped, run.attachments) : fmt(strings.ImportProgress, run.done, run.total)}
            percentComplete={run.total ? run.done / run.total : 1}
          />
          {run.errors.length > 0 && (
            <MessageBar messageBarType={MessageBarType.warning}>
              {fmt(strings.ImportErrors, run.errors.length)}
              <ul>{run.errors.slice(0, 20).map((e) => <li key={e}>{e}</li>)}</ul>
            </MessageBar>
          )}
          {run.finished && firstPage && (
            <div className={styles.actions}>
              <a className={styles.primaryButton} href={routeHash({ kind: 'page', path: firstPage })}>{strings.ImportOpen}</a>
            </div>
          )}
        </section>
      )}
    </div>
  );
};
