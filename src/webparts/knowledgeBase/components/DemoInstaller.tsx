import * as React from 'react';
import * as strings from 'KnowledgeBaseWebPartStrings';
import { PrimaryButton, ProgressIndicator, MessageBar, MessageBarType } from '@fluentui/react';
import styles from './KnowledgeBase.module.scss';
import type { KbService } from '../services/KbService';
import { DEMO_FILES, demoContent, demoUpdateContent } from '../../../shared/demoContent';
import { parseFrontmatter } from '../../../shared/frontmatter';
import { basename } from '../../../shared/paths';
import { fmt } from './util';
import { encodeUrlPath } from '../../../shared/uploads';

export interface IDemoInstallerProps {
  service: KbService;
  canEdit: boolean;
  onInstalled: () => void;
}

/** Leerzustand: legt auf Wunsch Beispielinhalte in der Bibliothek an. */
export const DemoInstaller: React.FC<IDemoInstallerProps> = ({ service, canEdit, onInstalled }) => {
  const [done, setDone] = React.useState<number | undefined>();
  const [errors, setErrors] = React.useState<string[]>([]);
  const total = DEMO_FILES.length;

  const install = async (): Promise<void> => {
    // Kodiert, damit Bibliotheksnamen mit Leerzeichen (z. B. «Freigegebene Dokumente») funktionieren
    const assets = encodeUrlPath(`${service.libraryUrl}/_assets/demo`);
    const errs: string[] = [];
    let count = 0;
    setDone(0);
    // Bilder zuerst, damit die Seiten sie sofort anzeigen
    const files = DEMO_FILES.slice().sort((a, b) => Number(!!b.binary) - Number(!!a.binary));
    for (const file of files) {
      try {
        const content = demoContent(file, assets);
        if (file.binary) {
          await service.upload(file.path, content, true);
        } else {
          const title = parseFrontmatter(content).data.title ?? basename(file.path);
          await service.importPage(file.path, content, title, false, strings.DemoNote);
          const update = demoUpdateContent(file, assets);
          if (update && file.update) {
            const page = await service.readPage(file.path);
            const next = parseFrontmatter(update);
            await service.savePage(file.path, next.data, next.body, page.etag, file.update.note);
          }
        }
      } catch (e) {
        errs.push(`${file.path}: ${(e as Error).message}`);
      }
      setDone(++count);
    }
    setErrors(errs);
    onInstalled();
  };

  return (
    <div className={styles.empty}>
      <p>{strings.EmptyKb}</p>
      {canEdit && done === undefined && (
        <>
          <p className={styles.metaSmall}>{strings.DemoHint}</p>
          <PrimaryButton text={strings.DemoInstall} onClick={() => install()} />
        </>
      )}
      {done !== undefined && (
        <ProgressIndicator label={fmt(strings.DemoProgress, done, total)} percentComplete={done / total} />
      )}
      {errors.length > 0 && (
        <MessageBar messageBarType={MessageBarType.warning}>
          {fmt(strings.ImportErrors, errors.length)}
          <ul>{errors.map((e) => <li key={e}>{e}</li>)}</ul>
        </MessageBar>
      )}
    </div>
  );
};
