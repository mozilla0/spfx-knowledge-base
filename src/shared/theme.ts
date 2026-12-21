import type { IReadonlyTheme } from '@microsoft/sp-component-base';

/** Relative Helligkeit einer Hex-Farbe (0 = schwarz, 1 = weiss). */
export function luminance(color: string): number {
  const m = /^#?([0-9a-f]{6})$/i.exec(color.trim());
  if (!m) return 1;
  const n = parseInt(m[1], 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}

/** Dunkel, wenn invertierter Abschnitt oder dunkler Seitenhintergrund (dunkles Site-Theme). */
export function isDarkTheme(theme: IReadonlyTheme): boolean {
  const bg = theme.semanticColors?.bodyBackground ?? theme.palette?.white ?? '#ffffff';
  return !!theme.isInverted || luminance(bg) < 0.4;
}
