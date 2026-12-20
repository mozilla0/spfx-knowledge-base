/**
 * Schreibt die Beispielinhalte als Ordner (Standard: ./demo-content), z. B. zum manuellen
 * Hochladen in eine Bibliothek oder für den Markdown-Ordner-Import von Microsoft.
 *
 *   npm run demo:export -- [--out ./demo-content] [--asset-base-url /sites/it/KB-Inhalte]
 *
 * Ohne --asset-base-url werden Bilder relativ verlinkt; mit der Option absolut
 * (empfohlen für den Microsoft-Import, der relative Bilder nicht übernimmt).
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { DEMO_FILES } from '../../src/shared/demoContent';
import { dirname as kbDirname, relativePath } from '../../src/shared/paths';

const argv = process.argv.slice(2);
const get = (name: string): string | undefined => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : undefined;
};
const out = resolve(get('out') ?? './demo-content');
const base = get('asset-base-url')?.replace(/\/$/, '');

async function main(): Promise<void> {
  for (const file of DEMO_FILES) {
    const assets = base
      ? `${base}/_assets/demo`
      : relativePath(kbDirname(file.path), '_assets/demo/x').replace(/\/x$/, '');
    const text = (file.update?.content ?? file.content).replace(/\{\{ASSETS\}\}/g, assets);
    const target = join(out, file.path);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, text, 'utf8');
  }
  console.log(`${DEMO_FILES.length} Dateien → ${out}`);
}

main().catch((e: Error) => {
  console.error(e.message);
  process.exit(1);
});
