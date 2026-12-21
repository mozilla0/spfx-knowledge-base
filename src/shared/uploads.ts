import { safeFileName } from './paths';

/** Hilfsfunktionen für Bilder und Dateien, die im Editor hochgeladen werden (wie bei GitHub). */

export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

const IMAGE_EXT = /\.(png|jpe?g|gif|webp|svg|bmp|avif)$/i;

export function isImageFile(name: string, mimeType?: string): boolean {
  return (mimeType ?? '').startsWith('image/') || IMAGE_EXT.test(name);
}

/** Zielpfad relativ zur Bibliothek, z. B. "_assets/uploads/2026/12/lq3k9a-screenshot.png". */
export function uploadTargetPath(fileName: string, now: Date = new Date(), id: string = uniqueId()): string {
  const yyyy = String(now.getFullYear());
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  return `_assets/uploads/${yyyy}/${mm}/${id}-${safeFileName(fileName || 'datei')}`;
}

export function uniqueId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

/** Serverrelativer URL, Pfadsegmente sauber kodiert. */
export function encodeUrlPath(url: string): string {
  return url
    .split('/')
    .map((s) => encodeURIComponent(s))
    .join('/');
}

function label(name: string): string {
  return name
    .replace(/\.[^.]+$/, '')
    .replace(/[[\]]/g, '')
    .trim();
}

/** Markdown für eine hochgeladene Datei: Bild eingebettet, andere Dateien als Link. */
export function markdownForUpload(fileName: string, url: string, image: boolean): string {
  const text = label(fileName) || 'Datei';
  return image ? `![${text}](${url})` : `[${fileName.replace(/[[\]]/g, '')}](${url})`;
}

/** Platzhalter während des Hochladens – eindeutig, damit er später ersetzt werden kann. */
export function uploadPlaceholder(fileName: string, id: string, image: boolean): string {
  const text = `Wird hochgeladen: ${fileName.replace(/[[\]]/g, '')} …`;
  return image ? `![${text}](#upload-${id})` : `[${text}](#upload-${id})`;
}
