import * as React from 'react';
import * as strings from 'KnowledgeBaseWebPartStrings';
import { PrimaryButton, DefaultButton, Spinner, MessageBar, MessageBarType, SpinnerSize } from '@fluentui/react';
import styles from './KnowledgeBase.module.scss';
import type { IFrontmatter, IKbPage } from '../../../shared/types';
import { renderMarkdown, countWords } from '../../../shared/markdown';
import { joinPath, slugify } from '../../../shared/paths';
import {
  MAX_UPLOAD_BYTES,
  encodeUrlPath,
  isImageFile,
  markdownForUpload,
  uniqueId,
  uploadPlaceholder,
  uploadTargetPath
} from '../../../shared/uploads';
import { isConflictError, isExistsError, type KbService } from '../services/KbService';
import { calloutLabels, fmt, resolveWiki, type IKbIndex } from './util';
import { FolderPicker } from './FolderPicker';

export interface IEditorProps {
  service: KbService;
  index: IKbIndex;
  libraryTitle: string;
  /** Bestehende Seite bearbeiten … */
  path?: string;
  /** … oder neue Seite in diesem Ordner anlegen. */
  parent?: string;
  onSaved: (path: string) => void;
}

type Mode = 'markdown' | 'split' | 'preview';

interface ISnippet {
  label: string;
  title: string;
  before: string;
  after?: string;
  placeholder?: string;
  block?: boolean;
}

const SNIPPETS: ISnippet[] = [
  { label: 'B', title: strings.TbBold, before: '**', after: '**', placeholder: 'Text' },
  { label: 'I', title: strings.TbItalic, before: '*', after: '*', placeholder: 'Text' },
  { label: 'H2', title: 'H2', before: '## ', placeholder: 'Überschrift', block: true },
  { label: 'H3', title: 'H3', before: '### ', placeholder: 'Überschrift', block: true },
  { label: '•', title: strings.TbList, before: '- ', placeholder: 'Punkt', block: true },
  { label: '1.', title: strings.TbNumbered, before: '1. ', placeholder: 'Punkt', block: true },
  { label: strings.TbLink, title: strings.TbLink, before: '[', after: '](https://)', placeholder: 'Text' },
  { label: '[[ ]]', title: strings.TbWikiLink, before: '[[', after: ']]', placeholder: 'Seitentitel' },
  { label: '</>', title: strings.TbCode, before: '```powershell\n', after: '\n```', placeholder: 'Get-Help', block: true },
  { label: strings.TbTable, title: strings.TbTable, before: '| Spalte | Spalte |\n| ------ | ------ |\n| ', after: ' |  |', placeholder: 'Wert', block: true },
  { label: strings.TbCallout, title: strings.TbCallout, before: '> [!NOTE]\n> ', placeholder: 'Hinweis', block: true }
];

export const Editor: React.FC<IEditorProps> = ({ service, index, libraryTitle, path, parent, onSaved }) => {
  const isNew = !path;
  const [page, setPage] = React.useState<IKbPage | undefined>();
  const [loading, setLoading] = React.useState(!isNew);
  const [title, setTitle] = React.useState('');
  const [tags, setTags] = React.useState('');
  const [owner, setOwner] = React.useState('');
  const [reviewBy, setReviewBy] = React.useState('');
  const [folder, setFolder] = React.useState(parent ?? '');
  const [body, setBody] = React.useState('');
  const [mode, setMode] = React.useState<Mode>('split');
  const [note, setNote] = React.useState('');
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | undefined>();
  const textRef = React.useRef<HTMLTextAreaElement>(null);
  const fileRef = React.useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = React.useState(0);
  const [dragOver, setDragOver] = React.useState(false);

  React.useEffect(() => {
    if (!path) return;
    let cancelled = false;
    service.readPage(path).then(
      (p) => {
        if (cancelled) return;
        setPage(p);
        const fm = p.frontmatter;
        setTitle(fm.title ?? index.byPath.get(path)?.title ?? '');
        setTags((fm.tags ?? []).join(', '));
        setOwner(fm.owner ?? '');
        setReviewBy(fm.reviewBy ? String(fm.reviewBy) : '');
        setBody(p.body);
        setLoading(false);
      },
      (e: Error) => {
        if (!cancelled) {
          setError(e.message);
          setLoading(false);
        }
      }
    );
    return () => {
      cancelled = true;
    };
  }, [service, path]);

  const preview = React.useMemo(
    () =>
      renderMarkdown(
        body,
        {
          pagePath: path ?? joinPath(folder, 'neu.md'),
          libraryUrl: service.libraryUrl,
          resolveWiki: (t) => resolveWiki(index, t),
          pageExists: (p) => index.byPath.has(p)
        },
        calloutLabels
      ),
    [body, index, path, folder, service]
  );

  const insert = (s: ISnippet): void => {
    const ta = textRef.current;
    if (!ta) return;
    const start = ta.selectionStart;
    const end = ta.selectionEnd;
    const selected = body.slice(start, end) || s.placeholder || '';
    const needsNewline = s.block && start > 0 && body[start - 1] !== '\n';
    const before = (needsNewline ? '\n' : '') + s.before;
    const next = body.slice(0, start) + before + selected + (s.after ?? '') + body.slice(end);
    setBody(next);
    window.setTimeout(() => {
      ta.focus();
      ta.setSelectionRange(start + before.length, start + before.length + selected.length);
    }, 0);
  };

  /**
   * Dateien hochladen wie bei GitHub: Platzhalter an der Cursorposition einfügen,
   * Datei nach _assets/uploads/ hochladen und den Platzhalter durch Markdown ersetzen.
   */
  const uploadFiles = (files: File[]): void => {
    if (files.length === 0) return;
    const ta = textRef.current;
    const start = ta ? ta.selectionStart : body.length;
    const end = ta ? ta.selectionEnd : body.length;
    const errors: string[] = [];
    const jobs: { file: File; id: string; placeholder: string; image: boolean }[] = [];
    for (const file of files) {
      if (file.size > MAX_UPLOAD_BYTES) {
        errors.push(fmt(strings.UploadTooLarge, file.name));
        continue;
      }
      const image = isImageFile(file.name, file.type);
      const name = file.name || (image ? 'bild.png' : 'datei');
      const id = uniqueId();
      jobs.push({ file, id, placeholder: uploadPlaceholder(name, id, image), image });
    }
    if (errors.length) setError(errors.join(' '));
    if (jobs.length === 0) return;

    // Als eigener Absatz: Leerzeile davor und danach, damit Bilder nicht neben Text stehen
    const inserted = jobs.map((j) => j.placeholder).join('\n\n');
    setBody((prev) => {
      const before = prev.slice(0, start);
      const after = prev.slice(end);
      const lead = before === '' || before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n';
      const trail = after.startsWith('\n\n') ? '' : after.startsWith('\n') ? '\n' : after === '' ? '\n' : '\n\n';
      return before + lead + inserted + trail + after;
    });
    setUploading((n) => n + jobs.length);

    for (const job of jobs) {
      const name = job.file.name || (job.image ? 'bild.png' : 'datei');
      const target = uploadTargetPath(name, new Date(), job.id);
      job.file
        .arrayBuffer()
        .then((data) => service.upload(target, data, false))
        .then(
          () => {
            const url = encodeUrlPath(`${service.libraryUrl}/${target}`);
            setBody((prev) => prev.replace(job.placeholder, markdownForUpload(name, url, job.image)));
          },
          (e: Error) => {
            setBody((prev) => prev.replace(job.placeholder, ''));
            setError(fmt(strings.UploadFailed, `${name}: ${e.message}`));
          }
        )
        .finally(() => setUploading((n) => n - 1));
    }
  };

  const hasFiles = (e: React.DragEvent): boolean => Array.from(e.dataTransfer.types).indexOf('Files') >= 0;

  const onDragOver = (e: React.DragEvent<HTMLElement>): void => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    if (!dragOver) setDragOver(true);
  };

  const onDrop = (e: React.DragEvent<HTMLTextAreaElement>): void => {
    setDragOver(false);
    if (!hasFiles(e)) return;
    e.preventDefault();
    const ta = textRef.current;
    // Cursor an die Drop-Position setzen, wo der Browser es unterstützt
    const doc = document as Document & { caretPositionFromPoint?: (x: number, y: number) => { offset: number } | null };
    if (ta && doc.caretPositionFromPoint) {
      const pos = doc.caretPositionFromPoint(e.clientX, e.clientY);
      if (pos) ta.setSelectionRange(pos.offset, pos.offset);
    }
    uploadFiles(Array.from(e.dataTransfer.files));
  };

  const onPaste = (e: React.ClipboardEvent<HTMLTextAreaElement>): void => {
    const files = Array.from(e.clipboardData.files);
    if (files.length === 0) return;
    e.preventDefault();
    uploadFiles(files);
  };

  const save = async (): Promise<void> => {
    const t = title.trim();
    if (!t) {
      setError(strings.TitleRequired);
      return;
    }
    setSaving(true);
    setError(undefined);
    const fm: IFrontmatter = {
      ...(page?.frontmatter ?? {}),
      title: t,
      tags: tags.split(',').map((x) => x.trim()).filter((x) => !!x),
      owner: owner.trim() || undefined,
      reviewBy: reviewBy.trim() || undefined
    };
    const target = path ?? joinPath(folder, `${slugify(t)}.md`);
    try {
      await service.savePage(target, fm, body, page?.etag, note.trim());
      onSaved(target);
    } catch (e) {
      if (isConflictError(e)) setError(strings.ConflictError);
      else if (isExistsError(e)) setError(strings.ExistsError);
      else setError((e as Error).message);
      setSaving(false);
    }
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>): void => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      save().catch(() => undefined);
    }
  };

  if (loading) return <Spinner label={strings.Loading} className={styles.spinner} />;

  const rootFolder = index.folders.get('');

  return (
    <div className={styles.editor}>
      <div className={styles.editorHeader}>
        <div className={styles.editorHeading}>
          <div className={styles.metaSmall}>{isNew ? strings.NewPageTitle : `${strings.EditPageTitle} · ${path}`}</div>
          <input
            aria-label={strings.TitleLabel}
            className={styles.titleInput}
            placeholder={strings.TitleLabel}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </div>
        <input
          aria-label={strings.ChangeNoteLabel}
          className={`${styles.input} ${styles.noteInput}`}
          placeholder={strings.ChangeNotePlaceholder}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={500}
        />
        <DefaultButton text={strings.Cancel} onClick={() => window.history.back()} disabled={saving} />
        <PrimaryButton onClick={() => save()} disabled={saving || uploading > 0}>
          {saving ? <Spinner size={SpinnerSize.xSmall} label={strings.Saving} labelPosition="right" /> : strings.Save}
        </PrimaryButton>
      </div>

      {error && <MessageBar messageBarType={MessageBarType.error} onDismiss={() => setError(undefined)}>{error}</MessageBar>}

      <div className={styles.editorFields}>
        {isNew && rootFolder && (
          <div className={styles.field}>
            <label htmlFor="kb-parent" className={styles.fieldLabel}>{strings.ParentLabel}</label>
            <FolderPicker id="kb-parent" root={rootFolder} value={folder} onChange={setFolder} />
          </div>
        )}
        <label className={styles.field}>
          <span className={styles.fieldLabel}>{strings.TagsLabel}</span>
          <input className={styles.input} value={tags} onChange={(e) => setTags(e.target.value)} />
        </label>
        <label className={styles.field}>
          <span className={styles.fieldLabel}>{strings.OwnerLabel}</span>
          <input className={styles.input} value={owner} onChange={(e) => setOwner(e.target.value)} />
        </label>
        <label className={styles.field}>
          <span className={styles.fieldLabel}>{strings.ReviewByLabel}</span>
          <input
            // Datumsauswahl nur bei ISO-Format; andere Altwerte bleiben als Text erhalten und gehen nicht verloren
            type={!reviewBy || /^\d{4}-\d{2}-\d{2}$/.test(reviewBy) ? 'date' : 'text'}
            className={styles.input}
            value={reviewBy}
            onChange={(e) => setReviewBy(e.target.value)}
          />
        </label>
      </div>

      <div className={styles.toolbar} role="toolbar" aria-label="Markdown">
        {SNIPPETS.map((s) => (
          <button key={s.title} type="button" className={styles.toolButton} title={s.title} aria-label={s.title} onClick={() => insert(s)} disabled={mode === 'preview'}>
            {s.label}
          </button>
        ))}
        <button
          type="button"
          className={styles.toolButton}
          title={strings.TbImage}
          aria-label={strings.TbImage}
          onClick={() => fileRef.current?.click()}
          disabled={mode === 'preview'}
        >
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.4">
            <rect x="1.5" y="2.5" width="13" height="11" rx="1.5" />
            <circle cx="5.5" cy="6" r="1.3" />
            <path d="M2 12l3.8-3.8 2.7 2.7 2-2 3.5 3.5" strokeLinejoin="round" />
          </svg>
        </button>
        <input
          ref={fileRef}
          type="file"
          multiple
          hidden
          onChange={(e) => {
            uploadFiles(Array.from(e.target.files ?? []));
            e.target.value = '';
          }}
        />
        <span className={styles.toolbarSpacer} />
        <div role="group" aria-label="Ansicht" className={styles.segmented}>
          {(['markdown', 'split', 'preview'] as Mode[]).map((m) => (
            <button key={m} type="button" aria-pressed={mode === m} className={mode === m ? styles.segActive : undefined} onClick={() => setMode(m)}>
              {m === 'markdown' ? strings.ModeMarkdown : m === 'split' ? strings.ModeSplit : strings.ModePreview}
            </button>
          ))}
        </div>
      </div>

      <div className={styles.editorPanes}>
        {mode !== 'preview' && (
          <section className={styles.pane} aria-label={strings.SourceLabel}>
            <div className={styles.paneTitle}>{strings.SourceLabel}</div>
            <textarea
              ref={textRef}
              className={`${styles.textarea} ${dragOver ? styles.textareaDrop : ''}`}
              value={body}
              spellCheck
              onChange={(e) => setBody(e.target.value)}
              onKeyDown={onKeyDown}
              onDragOver={onDragOver}
              onDragLeave={() => setDragOver(false)}
              onDrop={onDrop}
              onPaste={onPaste}
            />
            <div className={styles.dropHint}>
              <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.4">
                <rect x="1.5" y="2.5" width="13" height="11" rx="1.5" />
                <circle cx="5.5" cy="6" r="1.3" />
                <path d="M2 12l3.8-3.8 2.7 2.7 2-2 3.5 3.5" strokeLinejoin="round" />
              </svg>
              {uploading > 0 ? (
                <span>{fmt(strings.UploadingCount, uploading)}</span>
              ) : (
                <span>
                  {strings.UploadHint}{' '}
                  <button type="button" className={styles.linkButton} onClick={() => fileRef.current?.click()}>
                    {strings.UploadSelect}
                  </button>
                </span>
              )}
            </div>
          </section>
        )}
        {mode !== 'markdown' && (
          <section className={styles.pane} aria-label={strings.PreviewLabel}>
            <div className={styles.paneTitle}>{strings.PreviewLabel}</div>
            <div className={`${styles.markdown} ${styles.previewBody}`} dangerouslySetInnerHTML={{ __html: preview.html }} />
          </section>
        )}
      </div>

      <div className={styles.statusBar}>
        <span>{page ? `ETag ${page.etag.replace(/"/g, '')}` : strings.NewPageTitle}</span>
        <span>Markdown (GFM) · {fmt(strings.WordCount, countWords(body))}</span>
        <span className={styles.statusRight}>{fmt(strings.SavesTo, libraryTitle)}</span>
      </div>
    </div>
  );
};
